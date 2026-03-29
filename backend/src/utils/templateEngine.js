import { clampNumber } from './json.js';

function safeText(value, fallback = '-') {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text || fallback;
}

function toTruthLabel(level) {
  if (level === 'verified') {
    return '已证实';
  }

  if (level === 'partial') {
    return '部分真实';
  }

  if (level === 'hype') {
    return '高炒作';
  }

  return '待验证';
}

function averageCredibility(clues) {
  const values = (Array.isArray(clues) ? clues : [])
    .map((item) => Number(item?.credibility ?? 3))
    .filter((value) => Number.isFinite(value));

  if (values.length === 0) {
    return 3;
  }

  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function normalizeDetailed(analysis) {
  if (analysis?.detailedAnalysis && typeof analysis.detailedAnalysis === 'object') {
    return analysis.detailedAnalysis;
  }

  return {
    technical: {
      keyFindings: analysis?.keyFindings || [],
      patterns: analysis?.patterns || []
    },
    business: {
      keyFindings: analysis?.keyFindings || [],
      patterns: analysis?.patterns || []
    },
    impact: {
      keyFindings: analysis?.keyFindings || [],
      patterns: analysis?.patterns || []
    }
  };
}

export class TemplateEngine {
  static render(template, variables) {
    return String(template || '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
      if (!(key in variables)) {
        return '';
      }

      const value = variables[key];

      if (value === null || value === undefined) {
        return '';
      }

      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
      }

      try {
        return JSON.stringify(value, null, 2);
      } catch {
        return '';
      }
    });
  }

  static prepareVariables(caseData, clues, analysis) {
    const normalizedCase = caseData || {};
    const normalizedClues = Array.isArray(clues) ? clues : [];
    const normalizedAnalysis = analysis || {};

    const keyFindings = Array.isArray(normalizedAnalysis.keyFindings) ? normalizedAnalysis.keyFindings : [];
    const patterns = Array.isArray(normalizedAnalysis.patterns) ? normalizedAnalysis.patterns : [];
    const detailed = normalizeDetailed(normalizedAnalysis);

    const avgCredibility = averageCredibility(normalizedClues);
    const derivedConfidence = clampNumber(Math.round(((avgCredibility - 1) / 4) * 100), 0, 100, 50);

    const confidence = clampNumber(
      normalizedAnalysis.confidence,
      0,
      100,
      derivedConfidence
    );

    const verifiedCount = normalizedClues.filter((item) => Number(item?.credibility ?? 0) >= 4).length;
    const uncertainCount = normalizedClues.filter((item) => Number(item?.credibility ?? 0) <= 2).length;

    const timeStart = normalizedCase?.timeRange?.start || normalizedCase?.time_range_start || '-';
    const timeEnd = normalizedCase?.timeRange?.end || normalizedCase?.time_range_end || '-';

    return {
      caseTitle: safeText(normalizedCase.title, '未命名案件'),
      caseDescription: safeText(normalizedCase.description, '无描述'),
      keyFindings: keyFindings.length > 0 ? keyFindings.join('；') : '暂无关键发现',
      patterns: patterns.length > 0 ? patterns.join('；') : '暂无模式',
      hypeScore: clampNumber(normalizedAnalysis.hypeScore, 0, 100, 50),
      truthLevel: safeText(normalizedAnalysis.truthLevel, 'unknown'),
      truthLevelLabel: toTruthLabel(normalizedAnalysis.truthLevel),
      confidence,
      timeRange: `${timeStart} 至 ${timeEnd}`,
      cluesSample: normalizedClues
        .slice(0, 10)
        .map((item, index) => `- [${index + 1}] ${safeText(item?.content, '无内容')}（来源:${safeText(item?.source, 'unknown')}）`)
        .join('\n') || '- 无线索样本',
      technicalData: JSON.stringify(detailed.technical || {}, null, 2),
      businessData: JSON.stringify(detailed.business || {}, null, 2),
      impactData: JSON.stringify(detailed.impact || {}, null, 2),
      verifiedCount,
      uncertainCount,
      cluesCount: normalizedClues.length
    };
  }
}
