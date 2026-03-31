import { clampNumber, safeInvokeJson } from '../utils/json.js';
import { expandKeywords } from '../utils/keywordExpansion.js';
import { scoreClueQuality } from '../utils/clueScoring.js';

function normalizeStance(raw, fallback = 'neutral') {
  if (raw === 'support' || raw === 'neutral' || raw === 'contradict') {
    return raw;
  }

  return fallback;
}

function scoreToBand(value) {
  if (value >= 85) return 5;
  if (value >= 65) return 4;
  if (value >= 45) return 3;
  if (value >= 25) return 2;
  return 1;
}

function buildKeywordContext(clue) {
  return expandKeywords({
    seedKeywords: [clue?.keyword || ''],
    title: clue?.title || '',
    description: `${clue?.snippet || ''} ${clue?.content || ''}`,
    sourceUrl: clue?.url || ''
  });
}

function getDeterministicScoring(clue) {
  if (clue?.scoreBreakdown && typeof clue.scoreBreakdown === 'object') {
    return {
      ...clue.scoreBreakdown,
      matchedTerms: Array.isArray(clue?.matchedTerms) ? clue.matchedTerms : clue.scoreBreakdown.matchedTerms || []
    };
  }

  return scoreClueQuality(clue, buildKeywordContext(clue), { start: '', end: '' }, {});
}

function buildBaselineItem(clue, index) {
  const scoring = getDeterministicScoring(clue);
  const credibility = scoreToBand(scoring.sourceCredibility);
  const relevance = scoreToBand(scoring.keywordRelevance);
  const keep =
    scoring.finalScore >= 58 ||
    (scoring.sourceCredibility >= 80 && scoring.keywordRelevance >= 55 && scoring.traceability >= 45);

  return {
    index,
    credibility,
    relevance,
    keep,
    stance: 'neutral',
    finalScore: scoring.finalScore,
    scoreBreakdown: scoring,
    matchedTerms: Array.isArray(scoring.matchedTerms) ? scoring.matchedTerms : [],
    reason: keep
      ? `统一评分保留：来源${scoring.sourceCredibility}，相关${scoring.keywordRelevance}，时效${scoring.freshness}，可追溯${scoring.traceability}。`
      : `统一评分偏低：最终${scoring.finalScore}，重复惩罚${scoring.duplicationPenalty}，暂不纳入。`
  };
}

function compareClues(a, b) {
  const relevanceDiff = (b.relevance ?? 0) - (a.relevance ?? 0);
  if (relevanceDiff !== 0) {
    return relevanceDiff;
  }

  const credibilityDiff = (b.credibility ?? 0) - (a.credibility ?? 0);
  if (credibilityDiff !== 0) {
    return credibilityDiff;
  }

  return (b.score ?? 0) - (a.score ?? 0);
}

function cleanupClue(clue) {
  const { _rowIndex, ...rest } = clue;
  return rest;
}

export class ValidatorAgent {
  constructor(llm) {
    this.llm = llm;
  }

  async verify(clues, options = {}) {
    const includeRejected = Boolean(options?.includeRejected);

    if (!Array.isArray(clues) || clues.length === 0) {
      if (includeRejected) {
        return { selected: [], kept: [] };
      }

      return [];
    }

    const selected = [...clues]
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, 30);
    const fallback = selected.map((clue, index) => buildBaselineItem(clue, index));

    const prompt = `你是事实核查专家。请评估每条线索是否保留，并输出JSON数组，不要输出解释性文本。

线索列表:
${selected
  .map((clue, index) => {
    const base = fallback[index];
    return `${index}. 内容: ${clue.content}\n来源: ${clue.source ?? 'unknown'}\n链接: ${clue.url ?? '无'}\n来源类型: ${clue.sourceType ?? 'unknown'}\n关键词: ${clue.keyword ?? ''}\n意图: ${clue.queryIntent ?? ''}\n当前分数: ${clue.score ?? 0}\n统一评分: ${base.finalScore}\n维度: 来源${base.scoreBreakdown.sourceCredibility}/相关${base.scoreBreakdown.keywordRelevance}/时效${base.scoreBreakdown.freshness}/可追溯${base.scoreBreakdown.traceability}/重复惩罚${base.scoreBreakdown.duplicationPenalty}\n命中关键词: ${(base.matchedTerms || []).join(', ') || '无'}\n时间: ${clue.publishedAt ?? '未知'}`;
  })
  .join('\n\n')}

输出格式:
[
  {
    "index": 0,
    "credibility": 1-5,
    "relevance": 1-5,
    "keep": true,
    "stance": "support|neutral|contradict",
    "reason": "理由"
  }
]`;

    const validations = await safeInvokeJson(this.llm, prompt, fallback, (value) => {
      if (!Array.isArray(value)) {
        return fallback;
      }

      return fallback.map((fallbackItem, index) => {
        const candidate = value.find((item) => Number(item?.index) === index) || value[index] || {};
        let keep = typeof candidate?.keep === 'boolean' ? candidate.keep : fallbackItem.keep;

        if (fallbackItem.finalScore >= 72) {
          keep = true;
        } else if (fallbackItem.finalScore <= 24) {
          keep = false;
        }

        return {
          index,
          credibility: clampNumber(candidate?.credibility, 1, 5, fallbackItem.credibility),
          relevance: clampNumber(candidate?.relevance, 1, 5, fallbackItem.relevance),
          keep,
          stance: normalizeStance(candidate?.stance, fallbackItem.stance),
          finalScore: fallbackItem.finalScore,
          scoreBreakdown: fallbackItem.scoreBreakdown,
          matchedTerms: fallbackItem.matchedTerms,
          reason:
            typeof candidate?.reason === 'string' && candidate.reason.trim()
              ? candidate.reason.trim()
              : fallbackItem.reason
        };
      });
    });

    let enriched = selected.map((clue, index) => ({
      ...clue,
      _rowIndex: index,
      credibility: validations[index]?.credibility ?? fallback[index].credibility,
      relevance: validations[index]?.relevance ?? fallback[index].relevance,
      keep: validations[index]?.keep ?? fallback[index].keep,
      stance: validations[index]?.stance ?? 'neutral',
      validationReason: validations[index]?.reason ?? fallback[index].reason,
      scoreBreakdown: fallback[index].scoreBreakdown,
      matchedTerms: fallback[index].matchedTerms,
      qualitySnapshot: {
        finalScore: fallback[index].finalScore,
        sourceCredibility: fallback[index].scoreBreakdown.sourceCredibility,
        keywordRelevance: fallback[index].scoreBreakdown.keywordRelevance,
        freshness: fallback[index].scoreBreakdown.freshness,
        traceability: fallback[index].scoreBreakdown.traceability,
        duplicationPenalty: fallback[index].scoreBreakdown.duplicationPenalty
      }
    }));

    if (!enriched.some((clue) => clue.keep)) {
      const forced = [...enriched]
        .sort(compareClues)
        .slice(0, Math.min(5, enriched.length));
      const forcedIndexes = new Set(forced.map((item) => item._rowIndex));

      enriched = enriched.map((clue) => {
        if (!forcedIndexes.has(clue._rowIndex)) {
          return clue;
        }

        return {
          ...clue,
          keep: true,
          validationReason: `${clue.validationReason}（已触发兜底保留）`
        };
      });
    }

    const kept = enriched.filter((clue) => clue.keep).sort(compareClues).map(cleanupClue);

    if (includeRejected) {
      return {
        selected: enriched.sort(compareClues).map(cleanupClue),
        kept
      };
    }

    return kept;
  }
}
