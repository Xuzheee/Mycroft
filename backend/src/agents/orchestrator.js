import { ChatOpenAI } from '@langchain/openai';
import { getReportTemplate } from '../config/templateRegistry.js';
import { getDatabase } from '../db/database.js';
import { ChiefAgent } from './chief.js';
import { CollectorAgent } from './collector.js';
import { AnalystAgent } from './analyst.js';
import { ValidatorAgent } from './validator.js';
import { ReasoningAgent } from './reasoning.js';

function emitProgress(callback, payload) {
  if (typeof callback !== 'function') {
    return;
  }

  callback(payload);
}

function getOpenAIBaseUrl() {
  const candidate =
    process.env.OPENAI_BASE_URL ||
    process.env.OPENAI_API_BASE ||
    process.env.OPENAI_API_BASE_URL ||
    '';

  const normalized = String(candidate).trim();
  return normalized || null;
}

function resolveTemplate(templateType = 'default') {
  return getReportTemplate(templateType);
}

function normalizeUrl(rawUrl) {
  const fallback = String(rawUrl || '').trim();
  if (!fallback) {
    return '';
  }

  try {
    const url = new URL(fallback);
    url.hash = '';
    return url.toString();
  } catch {
    return fallback;
  }
}

function clueMergeKey(clue) {
  const url = normalizeUrl(clue?.url || '');
  const title = String(clue?.title || '').trim().toLowerCase();
  const snippet = String(clue?.snippet || clue?.content || '').trim().toLowerCase().slice(0, 160);

  if (url) {
    return `${url}::${title || snippet}`;
  }

  return `${String(clue?.domain || '').toLowerCase()}::${title}::${snippet}`;
}

function compareClues(a, b) {
  const scoreDiff = (b?.score ?? 0) - (a?.score ?? 0);
  if (scoreDiff !== 0) {
    return scoreDiff;
  }

  return String(b?.content || '').length - String(a?.content || '').length;
}

function dedupeAndRankClues(clues) {
  const keyToClue = new Map();

  for (const clue of clues || []) {
    const key = clueMergeKey(clue);
    const existing = keyToClue.get(key);

    if (!existing || (clue?.score ?? 0) > (existing?.score ?? 0)) {
      keyToClue.set(key, clue);
    }
  }

  return [...keyToClue.values()].sort(compareClues);
}

function buildSourceTypeStats(clues) {
  const stats = {};

  for (const clue of clues || []) {
    const sourceType = String(clue?.sourceType || 'unknown');
    stats[sourceType] = (stats[sourceType] || 0) + 1;
  }

  return stats;
}

function toBoolInt(value) {
  return value ? 1 : 0;
}

export class AgentOrchestrator {
  constructor(apiKey, options = {}) {
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';
    const baseURL = getOpenAIBaseUrl();

    if (apiKey) {
      const llmConfig = {
        model,
        temperature: 0.2,
        apiKey
      };

      if (baseURL) {
        llmConfig.configuration = { baseURL };
      }

      this.llm = new ChatOpenAI(llmConfig);
    } else {
      this.llm = null;
    }

    const defaultTemplate = resolveTemplate(options.templateType || 'default');
    this.defaultTemplateType = defaultTemplate.id;

    this.chief = new ChiefAgent(this.llm);
    this.collectors = [
      new CollectorAgent(this.llm, 'official-collector', { role: 'official' }),
      new CollectorAgent(this.llm, 'public-collector', { role: 'public' })
    ];
    this.analyst = new AnalystAgent(this.llm);
    this.validator = new ValidatorAgent(this.llm);
    this.reasoning = new ReasoningAgent(this.llm, resolveTemplate(this.defaultTemplateType));
  }

  async investigate(caseId, caseData, progressCallback = () => {}, options = {}) {
    const db = getDatabase();
    const selectedTemplate = resolveTemplate(options.templateType || this.defaultTemplateType);
    const templateType = selectedTemplate.id;

    try {
      await db.run('UPDATE cases SET status = ? WHERE id = ?', ['investigating', caseId]);

      await this.logActivity(caseId, 'system', 'template_selected', `template=${templateType}`);

      emitProgress(progressCallback, {
        stage: 'planning',
        progress: 10,
        message: '侦探长正在制定调查计划...'
      });

      const plan = await this.chief.createPlan(caseData);
      await this.logActivity(caseId, 'chief', 'plan_created', JSON.stringify(plan));

      emitProgress(progressCallback, {
        stage: 'collecting',
        progress: 35,
        message: '情报员正在并行收集线索...'
      });

      const cluesArrays = await Promise.all(
        this.collectors.map(async (collector) => {
          const clues = await collector.collect(plan.keywords, plan.timeRange);
          return clues.map((clue) => ({
            ...clue,
            collector: clue.collector || collector.name
          }));
        })
      );
      const rawCollectedClues = cluesArrays.flat();
      const allClues = dedupeAndRankClues(rawCollectedClues);

      const clueIdByKey = new Map();

      for (const clue of allClues) {
        const scoreBreakdown = clue.scoreBreakdown || {};
        const insertResult = await db.run(
          `INSERT INTO clues (
            case_id,
            title,
            content,
            snippet,
            source,
            url,
            domain,
            source_type,
            query_intent,
            published_at,
            score,
            source_score,
            relevance_score,
            freshness_score,
            traceability_score,
            duplicate_penalty,
            matched_keywords,
            type,
            credibility,
            collector
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            caseId,
            clue.title || '',
            clue.content,
            clue.snippet || '',
            clue.source || 'unknown',
            clue.url || '',
            clue.domain || '',
            clue.sourceType || 'unknown',
            clue.queryIntent || 'unknown',
            clue.publishedAt || null,
            Number.isFinite(Number(clue.score)) ? Number(clue.score) : null,
            Number.isFinite(Number(scoreBreakdown.sourceCredibility)) ? Number(scoreBreakdown.sourceCredibility) : null,
            Number.isFinite(Number(scoreBreakdown.keywordRelevance)) ? Number(scoreBreakdown.keywordRelevance) : null,
            Number.isFinite(Number(scoreBreakdown.freshness)) ? Number(scoreBreakdown.freshness) : null,
            Number.isFinite(Number(scoreBreakdown.traceability)) ? Number(scoreBreakdown.traceability) : null,
            Number.isFinite(Number(scoreBreakdown.duplicationPenalty)) ? Number(scoreBreakdown.duplicationPenalty) : null,
            Array.isArray(clue.matchedTerms) ? JSON.stringify(clue.matchedTerms) : null,
            'support',
            Number.isFinite(Number(clue.credibility)) ? Number(clue.credibility) : 3,
            clue.collector || clue.source || 'collector'
          ]
        );

        clueIdByKey.set(clueMergeKey(clue), insertResult.lastID);
      }

      await this.logActivity(
        caseId,
        'collector',
        'collection_complete',
        JSON.stringify({
          collected: rawCollectedClues.length,
          merged: allClues.length,
          bySourceType: buildSourceTypeStats(allClues)
        })
      );

      emitProgress(progressCallback, {
        stage: 'validating',
        progress: 55,
        message: '真相验证员正在核查线索...'
      });

      const verification = await this.validator.verify(allClues, { includeRejected: true });
      const validatedCluesRaw = Array.isArray(verification?.selected)
        ? verification.selected
        : Array.isArray(verification)
          ? verification
          : [];
      const verifiedClues = Array.isArray(verification?.kept)
        ? verification.kept
        : Array.isArray(verification)
          ? verification
          : [];

      const validatedClues = validatedCluesRaw.length > 0
        ? validatedCluesRaw
        : verifiedClues.map((clue) => ({
          ...clue,
          keep: true,
          relevance: clue.relevance ?? 3,
          credibility: clue.credibility ?? 3,
          stance: clue.stance ?? 'neutral',
          validationReason: clue.validationReason || '缺少显式验证结果，按保留线索处理。'
        }));

      const validatedAt = new Date().toISOString();

      for (const clue of validatedClues) {
        const clueId = clueIdByKey.get(clueMergeKey(clue));
        if (!clueId) {
          continue;
        }

        const qualitySnapshot = clue.qualitySnapshot || {};
        await db.run(
          `UPDATE clues
           SET credibility = ?, relevance = ?, keep_flag = ?, stance = ?, validation_reason = ?, validated_at = ?, score = ?, source_score = ?, relevance_score = ?, freshness_score = ?, traceability_score = ?, duplicate_penalty = ?, matched_keywords = ?
           WHERE id = ?`,
          [
            Number.isFinite(Number(clue.credibility)) ? Number(clue.credibility) : 3,
            Number.isFinite(Number(clue.relevance)) ? Number(clue.relevance) : 3,
            toBoolInt(clue.keep),
            clue.stance || 'neutral',
            clue.validationReason || '',
            validatedAt,
            Number.isFinite(Number(qualitySnapshot.finalScore)) ? Number(qualitySnapshot.finalScore) : Number.isFinite(Number(clue.score)) ? Number(clue.score) : null,
            Number.isFinite(Number(qualitySnapshot.sourceCredibility)) ? Number(qualitySnapshot.sourceCredibility) : null,
            Number.isFinite(Number(qualitySnapshot.keywordRelevance)) ? Number(qualitySnapshot.keywordRelevance) : null,
            Number.isFinite(Number(qualitySnapshot.freshness)) ? Number(qualitySnapshot.freshness) : null,
            Number.isFinite(Number(qualitySnapshot.traceability)) ? Number(qualitySnapshot.traceability) : null,
            Number.isFinite(Number(qualitySnapshot.duplicationPenalty)) ? Number(qualitySnapshot.duplicationPenalty) : null,
            Array.isArray(clue.matchedTerms) ? JSON.stringify(clue.matchedTerms) : null,
            clueId
          ]
        );
      }

      await this.logActivity(
        caseId,
        'validator',
        'verification_complete',
        JSON.stringify({
          reviewed: validatedClues.length,
          kept: verifiedClues.length,
          dropped: Math.max(0, validatedClues.length - verifiedClues.length)
        })
      );

      emitProgress(progressCallback, {
        stage: 'analyzing',
        progress: 75,
        message: '分析师正在提炼关键发现...'
      });

      const analysis = await this.analyst.analyze(verifiedClues, caseData);
      await this.logActivity(caseId, 'analyst', 'analysis_complete', JSON.stringify(analysis));

      for (let index = 0; index < Math.max(analysis.keyFindings.length - 1, 0); index += 1) {
        await db.run(
          'INSERT INTO reasoning_chain (case_id, from_node, to_node, relation, certainty, evidence) VALUES (?, ?, ?, ?, ?, ?)',
          [
            caseId,
            analysis.keyFindings[index],
            analysis.keyFindings[index + 1],
            'correlation',
            75,
            '由分析阶段自动生成的推理链'
          ]
        );
      }

      emitProgress(progressCallback, {
        stage: 'reporting',
        progress: 90,
        message: '推理专家正在生成报告...'
      });

      const report = await this.reasoning.generateReport(caseData, verifiedClues, analysis, { templateType });

      await db.run('INSERT INTO reports (case_id, content) VALUES (?, ?)', [caseId, JSON.stringify(report)]);

      await db.run(
        'UPDATE cases SET status = ?, completed_at = ?, hype_score = ?, truth_level = ? WHERE id = ?',
        ['completed', new Date().toISOString(), report.hypeScore, report.truthLevel, caseId]
      );

      await this.logActivity(
        caseId,
        'reasoning',
        'report_generated',
        `Final report generated (template=${templateType})`
      );

      emitProgress(progressCallback, {
        stage: 'completed',
        progress: 100,
        message: '调查完成。'
      });

      return report;
    } catch (error) {
      await db.run('UPDATE cases SET status = ? WHERE id = ?', ['failed', caseId]);
      await this.logActivity(caseId, 'system', 'investigation_failed', String(error?.message ?? error));
      throw error;
    }
  }

  async logActivity(caseId, agentName, action, details = null) {
    const db = getDatabase();
    await db.run(
      'INSERT INTO agent_logs (case_id, agent_name, action, details) VALUES (?, ?, ?, ?)',
      [caseId, agentName, action, details]
    );
  }
}


