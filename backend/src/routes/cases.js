import express from 'express';
import { getDatabase } from '../db/database.js';
import { AgentOrchestrator } from '../agents/orchestrator.js';
import { CollectorAgent } from '../agents/collector.js';
import { getReportTemplate, REPORT_TEMPLATES } from '../config/templateRegistry.js';
import { createAutoCaseEngineFromEnv } from '../services/autoCaseEngine.js';
import { HotDiscoveryEngine } from '../services/hotDiscoveryEngine.js';
import { expandKeywords } from '../utils/keywordExpansion.js';

function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, numeric));
}

function truncateText(value, max = 180) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) {
    return '';
  }

  if (text.length <= max) {
    return text;
  }

  return `${text.slice(0, max - 1)}…`;
}

function uniqueStrings(values) {
  const seen = new Set();
  const output = [];

  for (const rawValue of values || []) {
    const value = String(rawValue || '').trim();
    if (!value) {
      continue;
    }

    const key = value.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    output.push(value);
  }

  return output;
}

function splitTerms(text, max = 12) {
  const terms = String(text || '')
    .split(/[\s,，。！？；;、|/\\:\-()（）【】\[\]"'“”‘’]+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2);

  return uniqueStrings(terms).slice(0, max);
}

function parseKeywords(rawKeywords) {
  if (Array.isArray(rawKeywords)) {
    return rawKeywords.filter(Boolean).map((value) => String(value).trim()).filter(Boolean);
  }

  if (typeof rawKeywords === 'string') {
    return splitTerms(rawKeywords, 12);
  }

  return [];
}

function parseTimeRange(rawRange) {
  const now = new Date();
  const defaultEnd = now.toISOString().slice(0, 10);
  const defaultStartDate = new Date(now);
  defaultStartDate.setDate(defaultStartDate.getDate() - 7);
  const defaultStart = defaultStartDate.toISOString().slice(0, 10);

  return {
    start: rawRange?.start || defaultStart,
    end: rawRange?.end || defaultEnd
  };
}

function createCasePayload(caseData) {
  return {
    id: caseData.id,
    title: caseData.title,
    description: caseData.description,
    level: caseData.level,
    keywords: JSON.parse(caseData.keywords || '[]'),
    timeRange: {
      start: caseData.time_range_start,
      end: caseData.time_range_end
    }
  };
}

function safeParseJsonField(value, fallback = null) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  if (typeof value === 'object') {
    return value;
  }

  try {
    return JSON.parse(String(value));
  } catch {
    return fallback;
  }
}

function normalizeDiscoverOptions(body = {}) {
  const sourceTypes = Array.isArray(body.sourceTypes) ? body.sourceTypes.map((item) => String(item || '').trim()).filter(Boolean) : [];
  const topics = Array.isArray(body.topics) ? body.topics.map((item) => String(item || '').trim()).filter(Boolean) : [];

  return {
    windowHours: clampNumber(body.windowHours ?? body.window, 6, 72, 24),
    topics,
    sourceTypes,
    minHeatScore: clampNumber(body.minHeatScore, 0, 100, 70),
    minSourceCount: clampNumber(body.minSourceCount, 1, 20, 3),
    limit: clampNumber(body.limit, 1, 20, 10)
  };
}

const MANUAL_SEARCH_EXCLUDED_TERMS = [
  '招聘', '校招', '校园', '招生', '学校', '教务', '课程', '培训', '岗位', '报名', '官网入口',
  '入口', '详细信息', '使用方法', '商用授权', '教程', '宝典', '本地宝', '公考', '国企招聘'
];

function detectStrictSourceType(url = '', source = '') {
  const text = `${url} ${source}`.toLowerCase();

  if (/openai\.com|anthropic\.com|google\.com|deepseek\.com|moonshot\.cn|kimi\.com|docs\.|developer\.|api\.|github\.com|huggingface\.co/.test(text)) {
    return 'official';
  }

  if (/techcrunch\.com|theverge\.com|reuters\.com|36kr\.com|bloomberg\.com|wsj\.com|venturebeat\.com/.test(text)) {
    return 'media';
  }

  if (/reddit\.com|x\.com|twitter\.com|news\.ycombinator\.com|weibo\.com|zhihu\.com/.test(text)) {
    return 'community';
  }

  if (/benchmark|leaderboard/.test(text)) {
    return 'benchmark';
  }

  return 'unknown';
}

function isManualSearchRelevant(clue, query, keywordExpansion) {
  const title = String(clue?.title || '').toLowerCase();
  const snippet = String(clue?.snippet || '').toLowerCase();
  const content = String(clue?.content || '').toLowerCase();
  const source = String(clue?.source || '').toLowerCase();
  const domain = String(clue?.domain || '').toLowerCase();
  const text = `${title} ${snippet} ${content} ${source} ${domain}`;
  const queryText = String(query || '').trim().toLowerCase();
  const excluded = MANUAL_SEARCH_EXCLUDED_TERMS.some((term) => text.includes(String(term).toLowerCase()));
  if (excluded) {
    return false;
  }

  const candidateTerms = uniqueStrings([
    ...(keywordExpansion?.seedKeywords || []),
    ...(keywordExpansion?.aliases || []),
    ...(keywordExpansion?.companyTerms || []),
    ...(keywordExpansion?.versionTerms || [])
  ]).map((item) => String(item || '').trim().toLowerCase()).filter(Boolean);

  const hasQueryMatch = queryText ? text.includes(queryText) : false;
  const matchedTerms = candidateTerms.filter((term) => text.includes(term));
  const keywordRelevance = Number(clue?.scoreBreakdown?.keywordRelevance || 0);
  const strictSourceType = detectStrictSourceType(clue?.url || '', clue?.source || '');

  if (!hasQueryMatch && matchedTerms.length === 0) {
    return false;
  }

  if (strictSourceType === 'unknown' && keywordRelevance < 55) {
    return false;
  }

  return keywordRelevance >= 32 || matchedTerms.length >= 2 || hasQueryMatch;
}

function normalizeManualSearchClue(clue, query, keywordExpansion) {
  return {
    ...clue,
    sourceType: detectStrictSourceType(clue?.url || '', clue?.source || ''),
    manualRelevant: isManualSearchRelevant(clue, query, keywordExpansion)
  };
}

function parseReviewAction(value) {
  const action = String(value || '').trim();
  if (['approve_and_start', 'approve_only', 'ignore'].includes(action)) {
    return action;
  }

  return '';
}

function serializeCaseRow(caseData) {
  return {
    ...caseData,
    keywords: safeParseJsonField(caseData.keywords, []),
    discovery_meta: safeParseJsonField(caseData.discovery_meta, null)
  };
}

function buildListFilters(query) {
  const archived = ['exclude', 'only', 'all'].includes(query.archived) ? query.archived : 'exclude';
  const status = typeof query.status === 'string' ? query.status.trim() : '';
  const search = typeof query.search === 'string' ? query.search.trim() : '';

  return { archived, status, search };
}

function buildListQuery(filters) {
  const where = [];
  const params = [];

  if (filters.archived === 'exclude') {
    where.push('archived_at IS NULL');
  } else if (filters.archived === 'only') {
    where.push('archived_at IS NOT NULL');
  }

  if (filters.status && filters.status !== 'all') {
    where.push('status = ?');
    params.push(filters.status);
  }

  if (filters.search) {
    where.push('(title LIKE ? OR description LIKE ?)');
    const keyword = `%${filters.search}%`;
    params.push(keyword, keyword);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  return {
    sql: `SELECT * FROM cases ${clause} ORDER BY COALESCE(archived_at, created_at) DESC, id DESC`,
    params
  };
}

function normalizeFilename(text) {
  return String(text || 'case-report').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/-+/g, '-').slice(0, 80);
}

function toTruthLabel(level) {
  if (level === 'verified') return '已证实';
  if (level === 'partial') return '部分真实';
  if (level === 'hype') return '高炒作';
  return '待验证';
}

function toStatusLabel(status) {
  if (status === 'queued') return '待调查';
  if (status === 'investigating') return '调查中';
  if (status === 'completed') return '已完成';
  if (status === 'failed') return '失败';
  return status;
}

function getReportTemplates() {
  return REPORT_TEMPLATES
    .map((template) => {
      const id = String(template?.id || '').trim();
      const title = String(template?.title || '').trim() || '未命名模板';
      const description = String(template?.description || '').trim()
        || (id === 'custom' ? '面向决策层的高密度摘要结构' : '标准调查报告结构');

      return {
        id,
        title,
        description,
        sections: Array.isArray(template?.sections) ? template.sections.length : 0,
        sectionIds: (Array.isArray(template?.sections) ? template.sections : [])
          .map((section) => String(section?.id || '').trim())
          .filter(Boolean),
        isDefault: id === 'default'
      };
    })
    .filter((template) => Boolean(template.id));
}

function reasoningItemToText(item) {
  if (typeof item === 'string') {
    return item.trim();
  }

  if (!item || typeof item !== 'object') {
    return '';
  }

  const step = String(item.step || item.text || '').trim();
  if (!step) {
    return '';
  }

  const certainty = Number(item.certainty);
  const evidence = String(item.evidence || '').trim();
  const certaintyText = Number.isFinite(certainty)
    ? `（确定性:${Math.max(0, Math.min(100, Math.round(certainty)))}%）`
    : '';
  const evidenceText = evidence ? `；证据:${evidence}` : '';

  return `${step}${certaintyText}${evidenceText}`;
}

function renderReportMarkdown(caseData, report) {
  const lines = [];

  lines.push(`# 调查报告：${caseData.title}`);
  lines.push('');
  lines.push(`- 案件ID：${caseData.id}`);
  lines.push(`- 状态：${toStatusLabel(caseData.status)}`);
  lines.push(`- 级别：${caseData.level}`);
  lines.push(`- 真相等级：${toTruthLabel(report.truthLevel)}`);
  lines.push(`- 炒作指数：${report.hypeScore}/100`);
  lines.push(`- 创建时间：${caseData.created_at || '-'}`);
  lines.push('');

  lines.push('## 执行摘要');
  lines.push(report.summary || '');
  lines.push('');

  lines.push('## 事件背景');
  lines.push(report.background || '');
  lines.push('');

  lines.push('## 技术分析');
  lines.push(report.technicalAnalysis || '');
  lines.push('');

  lines.push('## 商业分析');
  lines.push(report.businessAnalysis || '');
  lines.push('');

  lines.push('## 真相揭秘');
  lines.push(report.truthAnalysis || '');
  lines.push('');

  lines.push('## 推理链');
  for (const item of report.reasoning || []) {
    const text = reasoningItemToText(item);
    if (text) {
      lines.push(`- ${text}`);
    }
  }
  lines.push('');

  lines.push('## 影响分析');
  lines.push(report.impact || '');
  lines.push('');

  lines.push('## 结论');
  lines.push(report.conclusion || '');
  lines.push('');

  return lines.join('\n');
}

function normalizeSeedClues(rawSeedClues) {
  if (!Array.isArray(rawSeedClues)) {
    return [];
  }

  return rawSeedClues
    .map((item) => {
      const url = truncateText(item?.url || '', 500);
      let derivedDomain = '';

      if (url) {
        try {
          derivedDomain = new URL(url).hostname.toLowerCase();
        } catch {
          derivedDomain = '';
        }
      }

      const rawPublishedAt = item?.publishedAt || item?.published_at || '';
      const publishedTimestamp = Date.parse(String(rawPublishedAt));
      const publishedAt = Number.isFinite(publishedTimestamp) ? new Date(publishedTimestamp).toISOString() : null;

      const rawScore = Number(item?.score);
      const score = Number.isFinite(rawScore) ? clampNumber(rawScore, 0, 100, 0) : null;

      return {
        title: truncateText(item?.title || '', 120),
        content: truncateText(item?.content || item?.snippet || item?.title || '', 500),
        snippet: truncateText(item?.snippet || item?.content || '', 220),
        source: truncateText(item?.source || 'manual-intake', 180),
        url,
        domain: truncateText(item?.domain || derivedDomain, 180),
        sourceType: truncateText(item?.sourceType || item?.source_type || 'unknown', 40),
        queryIntent: truncateText(item?.queryIntent || item?.query_intent || 'manual', 40),
        publishedAt,
        score,
        type: ['key', 'support', 'background', 'noise'].includes(item?.type) ? item.type : 'support',
        credibility: clampNumber(item?.credibility, 1, 5, 3)
      };
    })
    .filter((item) => item.content)
    .slice(0, 30);
}

function parseOverviewWindowDays(rawWindow) {
  const normalized = String(rawWindow || '').trim().toLowerCase();

  if (normalized === '30' || normalized === '30d') {
    return 30;
  }

  if (normalized === '14' || normalized === '14d') {
    return 14;
  }

  return 7;
}

function buildOverviewRange(windowDays) {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);

  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - (windowDays - 1));

  return {
    start,
    end,
    startKey: start.toISOString().slice(0, 10),
    endKey: end.toISOString().slice(0, 10)
  };
}

function enumerateDayKeys(startDate, windowDays) {
  const keys = [];

  for (let index = 0; index < windowDays; index += 1) {
    const date = new Date(startDate);
    date.setUTCDate(date.getUTCDate() + index);
    keys.push(date.toISOString().slice(0, 10));
  }

  return keys;
}

function rowsToDayMap(rows) {
  const map = {};

  for (const row of rows || []) {
    const day = String(row?.day || '').slice(0, 10);
    if (!day) {
      continue;
    }

    map[day] = Number(row?.count || 0);
  }

  return map;
}

function rowsToDistribution(rows, keyField, seed) {
  const output = { ...(seed || {}) };

  for (const row of rows || []) {
    const key = String(row?.[keyField] || '').trim() || 'unknown';
    output[key] = Number(row?.count || 0);
  }

  return output;
}
function buildDescriptionTitle(description) {
  const normalized = String(description || '').replace(/\s+/g, ' ').trim();
  if (!normalized) {
    return '事件深度调查';
  }

  if (normalized.includes('调查')) {
    return truncateText(normalized, 36);
  }

  return truncateText(`${normalized} 深度调查`, 36);
}

function extractHtmlTag(html, regex) {
  const match = regex.exec(String(html || ''));
  if (!match) {
    return '';
  }

  return String(match[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

function classifyPageType(urlObj, titleText) {
  const host = String(urlObj?.hostname || '').toLowerCase();
  const path = String(urlObj?.pathname || '').toLowerCase();
  const title = String(titleText || '').toLowerCase();

  if (host.includes('github.com')) {
    return '代码仓库页';
  }

  if (path.includes('/docs') || path.includes('/api') || title.includes('documentation')) {
    return '文档页';
  }

  if (path.includes('/blog') || path.includes('/news') || path.includes('/press') || title.includes('announcement')) {
    return '新闻/公告页';
  }

  if (path.includes('/pricing') || title.includes('pricing')) {
    return '定价页';
  }

  return '产品/介绍页';
}

function deriveSubject(hostname) {
  const host = String(hostname || '').toLowerCase();
  const parts = host.split('.').filter(Boolean);

  if (parts.length >= 2) {
    const main = parts[parts.length - 2];
    return main.toUpperCase() === main ? main : main.charAt(0).toUpperCase() + main.slice(1);
  }

  return host || '未知主体';
}

function parseReasoningPair(text) {
  const raw = String(text || '').trim();
  if (!raw) {
    return null;
  }

  const separators = ['->', '=>', '→', '⇒'];
  for (const separator of separators) {
    if (raw.includes(separator)) {
      const [left, right] = raw.split(separator).map((item) => item.trim()).filter(Boolean);
      if (left && right) {
        return { from: left, to: right, relation: 'cause' };
      }
    }
  }

  const keywordSeparators = ['导致', '引发', '促成', '影响'];
  for (const separator of keywordSeparators) {
    if (raw.includes(separator)) {
      const [left, right] = raw.split(separator).map((item) => item.trim()).filter(Boolean);
      if (left && right) {
        return { from: left, to: right, relation: 'cause' };
      }
    }
  }

  return null;
}

function buildReasoningGraph(caseId, chainRows, reportReasoning) {
  const nodeIdByLabel = new Map();
  const nodes = [];
  const edges = [];

  function ensureNode(label, certainty = 50, nodeType = 'event') {
    const normalizedLabel = truncateText(label || '未命名节点', 80);

    if (!nodeIdByLabel.has(normalizedLabel)) {
      const id = `node-${nodeIdByLabel.size + 1}`;
      nodeIdByLabel.set(normalizedLabel, id);
      nodes.push({
        id,
        label: normalizedLabel,
        certainty: clampNumber(certainty, 0, 100, 50),
        type: nodeType
      });
    } else {
      const id = nodeIdByLabel.get(normalizedLabel);
      const target = nodes.find((node) => node.id === id);
      if (target) {
        target.certainty = Math.max(target.certainty, clampNumber(certainty, 0, 100, 50));
      }
    }

    return nodeIdByLabel.get(normalizedLabel);
  }

  for (const row of chainRows || []) {
    const certainty = clampNumber(row?.certainty, 0, 100, 60);
    const fromId = ensureNode(row?.from_node, certainty, 'event');
    const toId = ensureNode(row?.to_node, certainty, 'event');

    edges.push({
      id: `edge-${row.id}`,
      from: fromId,
      to: toId,
      relation: row?.relation || 'correlation',
      certainty,
      evidence: row?.evidence || '',
      label: row?.relation || 'correlation'
    });
  }

  if (edges.length === 0 && Array.isArray(reportReasoning) && reportReasoning.length > 0) {
    let lastNodeId = null;

    for (let index = 0; index < reportReasoning.length; index += 1) {
      const rawItem = reportReasoning[index];
      const line = reasoningItemToText(rawItem);
      if (!line) {
        continue;
      }

      const certainty = clampNumber(rawItem?.certainty, 0, 100, 55);
      const evidence = typeof rawItem === 'object' && rawItem !== null
        ? String(rawItem.evidence || line).trim()
        : line;

      const pair = parseReasoningPair(line);
      if (pair) {
        const fromId = ensureNode(pair.from, certainty, 'event');
        const toId = ensureNode(pair.to, certainty, 'event');

        edges.push({
          id: `fallback-edge-${edges.length + 1}`,
          from: fromId,
          to: toId,
          relation: pair.relation,
          certainty,
          evidence,
          label: pair.relation
        });
        lastNodeId = toId;
        continue;
      }

      const currentNodeId = ensureNode(line, certainty, 'event');

      if (lastNodeId) {
        edges.push({
          id: `fallback-edge-${edges.length + 1}`,
          from: lastNodeId,
          to: currentNodeId,
          relation: 'correlation',
          certainty,
          evidence,
          label: 'correlation'
        });
      }

      lastNodeId = currentNodeId;
    }
  }

  return {
    caseId,
    nodes,
    edges
  };
}

export function createCasesRouter({ progressHub } = {}) {
  const router = express.Router();
  const orchestrator = new AgentOrchestrator(process.env.OPENAI_API_KEY);
  const autoCaseEngine = createAutoCaseEngineFromEnv();
  const hotDiscoveryEngine = new HotDiscoveryEngine(orchestrator.llm);
  const manualCollector = new CollectorAgent(orchestrator.llm, 'manual-search', { role: 'general', perKeywordLimit: 10 });

  function publishProgress(caseId, progress) {
    if (progressHub) {
      progressHub.push(caseId, progress);
    }

    console.log(`[Case ${caseId}]`, progress.stage, progress.progress, progress.message);
  }

  function launchInvestigation(caseId, payload, options = {}) {
    publishProgress(caseId, {
      stage: 'queued',
      progress: 0,
      message: '调查任务已入队，等待执行。'
    });

    orchestrator
      .investigate(
        caseId,
        payload,
        (progress) => {
          publishProgress(caseId, progress);
        },
        options
      )
      .catch((error) => {
        publishProgress(caseId, {
          stage: 'failed',
          progress: 100,
          message: `调查失败：${String(error?.message ?? error)}`
        });
        console.error(`[Case ${caseId}] 调查失败:`, error);
      });
  }

  router.post('/manual/keyword/search', async (req, res, next) => {
    try {
      const query = String(req.body?.query || '').trim();
      if (!query) {
        return res.status(400).json({ error: 'query 不能为空' });
      }

      const timeRange = parseTimeRange(req.body?.timeRange);
      const limit = clampNumber(req.body?.limit, 1, 50, 20);
      const keywordExpansion = expandKeywords({ seedKeywords: [query], title: query, description: query });
      const searchKeywords = uniqueStrings([
        ...keywordExpansion.seedKeywords,
        ...keywordExpansion.aliases.slice(0, 3),
        ...keywordExpansion.versionTerms.slice(0, 2),
        ...keywordExpansion.companyTerms.slice(0, 2)
      ]).slice(0, 6);

      const clues = await manualCollector.collect(searchKeywords, timeRange);
      const normalizedClues = clues.map((clue) => normalizeManualSearchClue(clue, query, keywordExpansion));
      const relevantClues = normalizedClues.filter((clue) => clue.manualRelevant);
      const rankedClues = (relevantClues.length > 0 ? relevantClues : normalizedClues)
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
      const items = rankedClues.slice(0, limit).map((clue, index) => {
        const sentence = String(clue.content || '').split(/[。.!?]/).map((item) => item.trim()).find(Boolean);

        return {
          id: `kw-${index + 1}`,
          title: truncateText(clue.title || sentence || `${query} 相关线索 ${index + 1}`, 56),
          snippet: truncateText(clue.snippet || clue.content || '', 220),
          source: clue.source || 'unknown',
          url: clue.url || '',
          publishedAt: clue.publishedAt || null,
          score: clue.score ?? 0,
          sourceType: clue.sourceType || 'unknown',
          domain: clue.domain || '',
          queryIntent: clue.queryIntent || 'unknown',
          checked: index < 5
        };
      });

      const suggestedKeywords = uniqueStrings([
        ...keywordExpansion.allTerms,
        ...items.flatMap((item) => splitTerms(item.title, 2))
      ]).slice(0, 10);

      return res.json({
        query,
        timeRange,
        items,
        suggestedTitle: `${query} 相关动态深度调查`,
        suggestedKeywords,
        keywordExpansion: {
          searchKeywords,
          aliases: keywordExpansion.aliases,
          versionTerms: keywordExpansion.versionTerms,
          companyTerms: keywordExpansion.companyTerms,
          excludeTerms: keywordExpansion.excludeTerms
        }
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/manual/description/suggest', async (req, res, next) => {
    try {
      const description = String(req.body?.description || '').trim();
      if (!description) {
        return res.status(400).json({ error: 'description 不能为空' });
      }

      const timeRange = parseTimeRange(req.body?.timeRange);
      const descriptionExpansion = expandKeywords({
        seedKeywords: splitTerms(description, 8),
        title: buildDescriptionTitle(description),
        description
      });
      const plan = await orchestrator.chief.createPlan({
        title: buildDescriptionTitle(description),
        description,
        timeRange,
        keywords: descriptionExpansion.allTerms.slice(0, 10)
      });

      const suggestedKeywords = uniqueStrings([
        ...parseKeywords(plan?.keywords),
        ...descriptionExpansion.allTerms
      ]).slice(0, 10);

      const keywordText = suggestedKeywords.join(',').toLowerCase();
      const directions = [
        {
          id: 'tech',
          label: '技术架构分析',
          hint: '聚焦模型/系统实现与技术亮点',
          checked: /(模型|架构|推理|性能|benchmark|技术)/.test(description.toLowerCase() + keywordText)
        },
        {
          id: 'performance',
          label: '性能基准对比',
          hint: '关注速度、效果、稳定性和横向对比',
          checked: /(性能|benchmark|评测|速度|效果)/.test(description.toLowerCase() + keywordText)
        },
        {
          id: 'market',
          label: '市场反应追踪',
          hint: '跟踪用户反馈、传播趋势与采纳情况',
          checked: /(市场|用户|反馈|社区|传播|增长)/.test(description.toLowerCase() + keywordText)
        },
        {
          id: 'competition',
          label: '竞品影响分析',
          hint: '评估对竞品策略和行业格局的影响',
          checked: /(竞品|行业|价格|成本|商业|影响)/.test(description.toLowerCase() + keywordText)
        }
      ].map((item, index) => ({
        ...item,
        checked: item.checked || index === 0
      }));

      return res.json({
        description,
        timeRange,
        suggestedTitle: buildDescriptionTitle(description),
        suggestedKeywords,
        keywordExpansion: {
          aliases: descriptionExpansion.aliases,
          versionTerms: descriptionExpansion.versionTerms,
          companyTerms: descriptionExpansion.companyTerms,
          excludeTerms: descriptionExpansion.excludeTerms
        },
        directions
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/manual/url/analyze', async (req, res, next) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      if (!rawUrl) {
        return res.status(400).json({ error: 'url 不能为空' });
      }

      let urlObj;
      try {
        urlObj = new URL(rawUrl);
      } catch {
        return res.status(400).json({ error: 'url 格式不正确' });
      }

      const timeRange = parseTimeRange(req.body?.timeRange);
      let finalUrl = urlObj.toString();
      let pageTitle = '';
      let pageDescription = '';
      let publishedAt = '';

      if (typeof fetch === 'function') {
        try {
          const abortController = new AbortController();
          const timeout = setTimeout(() => abortController.abort(), 8000);

          const response = await fetch(finalUrl, {
            redirect: 'follow',
            signal: abortController.signal,
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; AI-Detective/1.0)'
            }
          });

          clearTimeout(timeout);

          if (response.ok) {
            finalUrl = response.url || finalUrl;
            const html = await response.text();
            pageTitle = extractHtmlTag(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
            pageDescription = extractHtmlTag(
              html,
              /<meta[^>]*name=["']description["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i
            );
            publishedAt =
              extractHtmlTag(
                html,
                /<meta[^>]*(?:property|name)=["'](?:article:published_time|publishdate|pubdate|date)["'][^>]*content=["']([\s\S]*?)["'][^>]*>/i
              ) || '';
          }
        } catch {
          // 网络解析失败时走纯URL回退
        }
      }

      const resolvedUrl = new URL(finalUrl);
      const pageType = classifyPageType(resolvedUrl, pageTitle);
      const subject = deriveSubject(resolvedUrl.hostname);
      const pathTopic = resolvedUrl.pathname.split('/').filter(Boolean).pop() || '';
      const topic = truncateText(pageTitle || pathTopic.replace(/[-_]/g, ' ') || subject, 60);

      const scopeLabels = uniqueStrings([
        '收集过去7天相关信息',
        '追踪社区反应',
        pageType.includes('文档') ? '提取关键技术细节' : '分析技术细节',
        pageType.includes('定价') ? '评估价格与商业影响' : '评估竞品影响'
      ]);

      const scopes = scopeLabels.map((label, index) => ({
        id: `scope-${index + 1}`,
        label,
        checked: true
      }));

      const suggestedKeywords = uniqueStrings([
        subject,
        ...splitTerms(topic, 4),
        ...splitTerms(pageDescription, 4)
      ]).slice(0, 10);

      return res.json({
        url: finalUrl,
        timeRange,
        pageType,
        subject,
        topic,
        publishedAt,
        pageTitle,
        pageDescription,
        suggestedTitle: truncateText(`${topic || subject} 深度调查`, 64),
        suggestedKeywords,
        scopes
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const { title, description, keywords, timeRange, level, method, seedClues, intakeMeta } = req.body ?? {};

      if (!title || typeof title !== 'string') {
        return res.status(400).json({ error: 'title 为必填字符串' });
      }

      const normalizedKeywords = parseKeywords(keywords);
      const normalizedTimeRange = parseTimeRange(timeRange);
      const normalizedLevel = ['S', 'A', 'B', 'C'].includes(level) ? level : 'A';
      const normalizedMethod = ['keyword', 'description', 'url'].includes(method) ? method : null;
      const normalizedSeedClues = normalizeSeedClues(seedClues);

      const db = getDatabase();

      const result = await db.run(
        `INSERT INTO cases (title, description, level, status, keywords, time_range_start, time_range_end)
         VALUES (?, ?, ?, 'queued', ?, ?, ?)`,
        [
          title.trim(),
          typeof description === 'string' ? description.trim() : '',
          normalizedLevel,
          JSON.stringify(normalizedKeywords),
          normalizedTimeRange.start,
          normalizedTimeRange.end
        ]
      );

      const caseId = result.lastID;

      for (const clue of normalizedSeedClues) {
        await db.run(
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
            type,
            credibility,
            keep_flag,
            collector
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            caseId,
            clue.title || '',
            clue.content,
            clue.snippet || '',
            clue.source,
            clue.url,
            clue.domain || '',
            clue.sourceType || 'unknown',
            clue.queryIntent || 'manual',
            clue.publishedAt || null,
            clue.score,
            clue.type,
            clue.credibility,
            1,
            'manual-intake'
          ]
        );
      }
      if (normalizedMethod || normalizedSeedClues.length > 0 || intakeMeta) {
        const intakeSummary = {
          method: normalizedMethod || 'manual',
          seedClues: normalizedSeedClues.length,
          hasIntakeMeta: Boolean(intakeMeta)
        };

        await db.run(
          'INSERT INTO agent_logs (case_id, agent_name, action, details) VALUES (?, ?, ?, ?)',
          [caseId, 'manual-intake', 'intake_initialized', JSON.stringify(intakeSummary)]
        );
      }

      return res.status(201).json({
        id: caseId,
        message: '案件已创建',
        status: 'queued',
        seedClues: normalizedSeedClues.length
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/', async (req, res, next) => {
    try {
      const db = getDatabase();
      const filters = buildListFilters(req.query || {});
      const query = buildListQuery(filters);
      const rows = await db.all(query.sql, query.params);
      return res.json(rows);
    } catch (error) {
      return next(error);
    }
  });

  router.get('/overview', async (req, res, next) => {
    try {
      const db = getDatabase();
      const windowDays = parseOverviewWindowDays(req.query?.window);
      const range = buildOverviewRange(windowDays);
      const dayKeys = enumerateDayKeys(range.start, windowDays);

      const [summaryRow, levelRows, truthRows, sourceRows, createdRows, completedRows, autoRows] = await Promise.all([
        db.get(`SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN archived_at IS NULL THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN archived_at IS NOT NULL THEN 1 ELSE 0 END) AS archived,
          SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) AS queued,
          SUM(CASE WHEN status = 'investigating' THEN 1 ELSE 0 END) AS investigating,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) AS failed
         FROM cases`),
        db.all(`SELECT level, COUNT(*) AS count FROM cases GROUP BY level`),
        db.all(`SELECT COALESCE(NULLIF(truth_level, ''), 'unknown') AS truth_level, COUNT(*) AS count FROM cases GROUP BY COALESCE(NULLIF(truth_level, ''), 'unknown')`),
        db.all(`SELECT COALESCE(NULLIF(source_type, ''), 'unknown') AS source_type, COUNT(*) AS count FROM clues GROUP BY COALESCE(NULLIF(source_type, ''), 'unknown')`),
        db.all(
          `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
           FROM cases
           WHERE substr(created_at, 1, 10) BETWEEN ? AND ?
           GROUP BY substr(created_at, 1, 10)
           ORDER BY day ASC`,
          [range.startKey, range.endKey]
        ),
        db.all(
          `SELECT substr(completed_at, 1, 10) AS day, COUNT(*) AS count
           FROM cases
           WHERE completed_at IS NOT NULL
             AND substr(completed_at, 1, 10) BETWEEN ? AND ?
           GROUP BY substr(completed_at, 1, 10)
           ORDER BY day ASC`,
          [range.startKey, range.endKey]
        ),
        db.all(
          `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS count
           FROM agent_logs
           WHERE action = 'auto_case_created'
             AND substr(created_at, 1, 10) BETWEEN ? AND ?
           GROUP BY substr(created_at, 1, 10)
           ORDER BY day ASC`,
          [range.startKey, range.endKey]
        )
      ]);

      const createdMap = rowsToDayMap(createdRows);
      const completedMap = rowsToDayMap(completedRows);
      const autoMap = rowsToDayMap(autoRows);

      const trend = dayKeys.map((day) => ({
        day,
        created: createdMap[day] || 0,
        completed: completedMap[day] || 0,
        autoCreated: autoMap[day] || 0
      }));

      return res.json({
        windowDays,
        range: {
          start: range.startKey,
          end: range.endKey
        },
        snapshot: {
          total: Number(summaryRow?.total || 0),
          active: Number(summaryRow?.active || 0),
          archived: Number(summaryRow?.archived || 0),
          queued: Number(summaryRow?.queued || 0),
          investigating: Number(summaryRow?.investigating || 0),
          completed: Number(summaryRow?.completed || 0),
          failed: Number(summaryRow?.failed || 0)
        },
        distribution: {
          level: rowsToDistribution(levelRows, 'level', { S: 0, A: 0, B: 0, C: 0 }),
          truth: rowsToDistribution(truthRows, 'truth_level', { verified: 0, partial: 0, hype: 0, unknown: 0 }),
          sourceType: rowsToDistribution(sourceRows, 'source_type', {
            official: 0,
            media: 0,
            community: 0,
            benchmark: 0,
            unknown: 0
          })
        },
        trend
      });
    } catch (error) {
      return next(error);
    }
  });
  router.get('/auto/rules', (req, res) => {
    return res.json(autoCaseEngine.getRules());
  });

  router.patch('/auto/rules', (req, res) => {
    const updated = autoCaseEngine.updateRules(req.body || {});
    return res.json({ message: '自动立案规则已更新', rules: updated });
  });

  router.post('/auto/discover', async (req, res, next) => {
    try {
      const db = getDatabase();
      const discoverOptions = normalizeDiscoverOptions(req.body || {});
      const discovery = await hotDiscoveryEngine.discover(discoverOptions);

      let created = 0;
      let refreshed = 0;
      let skipped = 0;
      const items = [];

      for (const hotspot of discovery.hotspots || []) {
        const existing = await db.get(
          `SELECT id, review_status FROM cases
           WHERE title = ? AND intake_source = 'auto_discovery' AND review_status != 'ignored'
           ORDER BY created_at DESC LIMIT 1`,
          [hotspot.title]
        );

        if (existing) {
          if (existing.review_status === 'pending_review') {
            await db.run(
              `UPDATE cases
               SET description = ?,
                   level = ?,
                   keywords = ?,
                   time_range_start = ?,
                   time_range_end = ?,
                   discovery_meta = ?
               WHERE id = ?`,
              [
                hotspot.description,
                hotspot.level,
                JSON.stringify(hotspot.keywords || []),
                hotspot.timeRange?.start || null,
                hotspot.timeRange?.end || null,
                JSON.stringify(hotspot.discoveryMeta || {}),
                existing.id
              ]
            );
            refreshed += 1;
          } else {
            skipped += 1;
          }

          items.push({
            caseId: existing.id,
            title: hotspot.title,
            description: hotspot.description,
            reviewStatus: existing.review_status,
            heatScore: hotspot.heatScore,
            credibilityScore: hotspot.credibilityScore,
            sourceCount: hotspot.sourceCount,
            refreshed: existing.review_status === 'pending_review',
            skipped: existing.review_status !== 'pending_review'
          });
          continue;
        }

        const result = await db.run(
          `INSERT INTO cases (
            title,
            description,
            intake_source,
            review_status,
            level,
            status,
            keywords,
            time_range_start,
            time_range_end,
            discovery_meta
          ) VALUES (?, ?, 'auto_discovery', 'pending_review', ?, 'queued', ?, ?, ?, ?)`,
          [
            hotspot.title,
            hotspot.description,
            hotspot.level,
            JSON.stringify(hotspot.keywords || []),
            hotspot.timeRange?.start || null,
            hotspot.timeRange?.end || null,
            JSON.stringify(hotspot.discoveryMeta || {})
          ]
        );

        await db.run(
          'INSERT INTO agent_logs (case_id, agent_name, action, details) VALUES (?, ?, ?, ?)',
          [result.lastID, 'system', 'auto_discovery_created', JSON.stringify(hotspot.discoveryMeta || {})]
        );

        created += 1;
        items.push({
          caseId: result.lastID,
          title: hotspot.title,
          description: hotspot.description,
          reviewStatus: 'pending_review',
          heatScore: hotspot.heatScore,
          credibilityScore: hotspot.credibilityScore,
          sourceCount: hotspot.sourceCount,
          sourceTypes: hotspot.sourceTypes
        });
      }

      return res.status(201).json({
        created,
        refreshed,
        skipped,
        items,
        filters: discovery.filters
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/pending-review', async (req, res, next) => {
    try {
      const db = getDatabase();
      const rows = await db.all(
        `SELECT * FROM cases
         WHERE review_status = 'pending_review'
         ORDER BY created_at DESC, id DESC`
      );

      return res.json(rows.map(serializeCaseRow));
    } catch (error) {
      return next(error);
    }
  });

  router.post('/auto/intake', async (req, res, next) => {
    try {
      const db = getDatabase();
      const signal = req.body ?? {};

      const result = await autoCaseEngine.createFromSignal(db, signal);

      if (!result.created) {
        return res.status(202).json(result);
      }

      await db.run(
        'INSERT INTO agent_logs (case_id, agent_name, action, details) VALUES (?, ?, ?, ?)',
        [result.caseId, 'system', 'auto_case_created', JSON.stringify(result.evaluation)]
      );

      if (result.autoStart) {
        launchInvestigation(result.caseId, result.casePayload);
      }

      return res.status(201).json({
        ...result,
        message: result.autoStart ? '自动立案成功，已启动调查。' : '自动立案成功。'
      });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/report-templates', (req, res) => {
    return res.json(getReportTemplates());
  });

  router.get('/report-templates/:templateId', (req, res) => {
    const templateId = String(req.params.templateId || '').trim();
    const templates = getReportTemplates();
    const target = templates.find((item) => item.id === templateId);

    if (!target) {
      return res.status(404).json({ error: '模板不存在' });
    }

    return res.json(target);
  });
  router.get('/:id', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const db = getDatabase();

      const caseData = await db.get('SELECT * FROM cases WHERE id = ?', [caseId]);
      if (!caseData) {
        return res.status(404).json({ error: '案件不存在' });
      }

      const clues = await db.all('SELECT * FROM clues WHERE case_id = ? ORDER BY created_at DESC', [caseId]);
      const logs = await db.all('SELECT * FROM agent_logs WHERE case_id = ? ORDER BY created_at ASC', [caseId]);

      return res.json({
        ...serializeCaseRow(caseData),
        clues,
        logs,
        progress: progressHub ? progressHub.getLast(caseId) : null
      });
    } catch (error) {
      return next(error);
    }
  });

  router.patch('/:id/archive', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const archived = Boolean(req.body?.archived);
      const db = getDatabase();

      const target = await db.get('SELECT id FROM cases WHERE id = ?', [caseId]);
      if (!target) {
        return res.status(404).json({ error: '案件不存在' });
      }

      await db.run('UPDATE cases SET archived_at = ? WHERE id = ?', [archived ? new Date().toISOString() : null, caseId]);

      return res.json({ message: archived ? '案件已归档' : '案件已取消归档' });
    } catch (error) {
      return next(error);
    }
  });
  router.delete('/:id', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const db = getDatabase();
      const target = await db.get('SELECT id, title, review_status FROM cases WHERE id = ?', [caseId]);
      if (!target) {
        return res.status(404).json({ error: '案件不存在' });
      }

      await db.run('DELETE FROM cases WHERE id = ?', [caseId]);

      return res.json({
        message: '案件已永久删除',
        deletedCaseId: caseId,
        deletedTitle: target.title,
        deletedReviewStatus: target.review_status
      });
    } catch (error) {
      return next(error);
    }
  });
  router.patch('/:id/review', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const action = parseReviewAction(req.body?.action);
      if (!action) {
        return res.status(400).json({ error: '无效的审核动作' });
      }

      const db = getDatabase();
      const caseData = await db.get('SELECT * FROM cases WHERE id = ?', [caseId]);
      if (!caseData) {
        return res.status(404).json({ error: '案件不存在' });
      }

      if (caseData.review_status !== 'pending_review') {
        return res.status(409).json({ error: '该案件不处于待确认状态' });
      }

      if (action === 'ignore') {
        await db.run('UPDATE cases SET review_status = ? WHERE id = ?', ['ignored', caseId]);
        await db.run(
          'INSERT INTO agent_logs (case_id, agent_name, action, details) VALUES (?, ?, ?, ?)',
          [caseId, 'system', 'pending_case_ignored', JSON.stringify({ action })]
        );
        return res.json({ message: '待确认案件已忽略', reviewStatus: 'ignored' });
      }

      await db.run('UPDATE cases SET review_status = ? WHERE id = ?', ['approved', caseId]);
      await db.run(
        'INSERT INTO agent_logs (case_id, agent_name, action, details) VALUES (?, ?, ?, ?)',
        [caseId, 'system', action === 'approve_and_start' ? 'pending_case_approved_and_started' : 'pending_case_approved', JSON.stringify({ action })]
      );

      if (action === 'approve_and_start') {
        launchInvestigation(caseId, createCasePayload(caseData));
      }

      return res.json({
        message: action === 'approve_and_start' ? '案件已确认并启动调查' : '案件已确认，等待后续处理',
        reviewStatus: 'approved',
        autoStarted: action === 'approve_and_start'
      });
    } catch (error) {
      return next(error);
    }
  });

  router.post('/:id/investigate', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const db = getDatabase();
      const caseData = await db.get('SELECT * FROM cases WHERE id = ?', [caseId]);

      if (!caseData) {
        return res.status(404).json({ error: '案件不存在' });
      }

      if (caseData.status === 'investigating') {
        return res.json({ message: '调查已在进行中' });
      }

      if (caseData.review_status === 'pending_review') {
        return res.status(409).json({ error: '该案件仍待确认，确认后才能启动调查' });
      }

      const templateType = getReportTemplate(req.body?.templateType || 'default').id;

      launchInvestigation(caseId, createCasePayload(caseData), { templateType });

      return res.json({ message: '调查已启动', templateType });
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id/reasoning-graph', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const db = getDatabase();
      const caseData = await db.get('SELECT id FROM cases WHERE id = ?', [caseId]);
      if (!caseData) {
        return res.status(404).json({ error: '案件不存在' });
      }

      const chainRows = await db.all(
        'SELECT id, from_node, to_node, relation, certainty, evidence, created_at FROM reasoning_chain WHERE case_id = ? ORDER BY id ASC',
        [caseId]
      );

      let reportReasoning = [];
      if (chainRows.length === 0) {
        const reportRow = await db.get(
          'SELECT content FROM reports WHERE case_id = ? ORDER BY created_at DESC LIMIT 1',
          [caseId]
        );

        if (reportRow?.content) {
          const report = JSON.parse(reportRow.content);
          if (Array.isArray(report?.reasoning)) {
            reportReasoning = report.reasoning;
          }
        }
      }

      return res.json(buildReasoningGraph(caseId, chainRows, reportReasoning));
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id/report', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const db = getDatabase();

      const report = await db.get(
        'SELECT * FROM reports WHERE case_id = ? ORDER BY created_at DESC LIMIT 1',
        [caseId]
      );

      if (!report) {
        return res.status(404).json({ error: '报告尚未生成' });
      }

      return res.json(JSON.parse(report.content));
    } catch (error) {
      return next(error);
    }
  });

  router.get('/:id/export/markdown', async (req, res, next) => {
    try {
      const caseId = Number(req.params.id);
      if (Number.isNaN(caseId)) {
        return res.status(400).json({ error: '无效的案件ID' });
      }

      const db = getDatabase();
      const caseData = await db.get('SELECT * FROM cases WHERE id = ?', [caseId]);
      if (!caseData) {
        return res.status(404).json({ error: '案件不存在' });
      }

      const reportRow = await db.get(
        'SELECT * FROM reports WHERE case_id = ? ORDER BY created_at DESC LIMIT 1',
        [caseId]
      );

      if (!reportRow) {
        return res.status(404).json({ error: '报告尚未生成' });
      }

      const report = JSON.parse(reportRow.content);
      const markdown = renderReportMarkdown(caseData, report);
      const filename = `${normalizeFilename(caseData.title || `case-${caseId}`)}.md`;

      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      return res.send(markdown);
    } catch (error) {
      return next(error);
    }
  });

  return router;
}






















