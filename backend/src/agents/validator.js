import { clampNumber, safeInvokeJson } from '../utils/json.js';

function normalizeStance(raw, fallback = 'neutral') {
  if (raw === 'support' || raw === 'neutral' || raw === 'contradict') {
    return raw;
  }

  return fallback;
}

function fallbackValidation(clues) {
  return clues.map((clue, index) => {
    const credibility = clue.url ? 4 : 3;
    const normalizedKeyword = String(clue.keyword || '').trim();
    const relevance = normalizedKeyword && String(clue.content || '').includes(normalizedKeyword) ? 4 : 3;
    const keep = (clue.score ?? 0) >= 28 || (credibility >= 4 && relevance >= 3);

    return {
      index,
      credibility,
      relevance,
      keep,
      stance: 'neutral',
      reason: keep ? '内容与关键词相关且具备基础可追溯性。' : '相关性或可信线索不足，先不纳入分析。'
    };
  });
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
    const fallback = fallbackValidation(selected);

    const prompt = `你是事实核查专家。请评估每条线索是否保留，并输出JSON数组，不要输出解释性文本。

线索列表:
${selected
  .map(
    (clue, index) =>
      `${index}. 内容: ${clue.content}\n来源: ${clue.source ?? 'unknown'}\n链接: ${clue.url ?? '无'}\n来源类型: ${clue.sourceType ?? 'unknown'}\n关键词: ${clue.keyword ?? ''}\n意图: ${clue.queryIntent ?? ''}\n分数: ${clue.score ?? 0}\n时间: ${clue.publishedAt ?? '未知'}`
  )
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

        return {
          index,
          credibility: clampNumber(candidate?.credibility, 1, 5, fallbackItem.credibility),
          relevance: clampNumber(candidate?.relevance, 1, 5, fallbackItem.relevance),
          keep: typeof candidate?.keep === 'boolean' ? candidate.keep : fallbackItem.keep,
          stance: normalizeStance(candidate?.stance, fallbackItem.stance),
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
      credibility: validations[index]?.credibility ?? 3,
      relevance: validations[index]?.relevance ?? 3,
      keep: validations[index]?.keep ?? true,
      stance: validations[index]?.stance ?? 'neutral',
      validationReason: validations[index]?.reason ?? '未返回理由'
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
