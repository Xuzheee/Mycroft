import { clampNumber, safeInvokeJson } from '../utils/json.js';

function normalizeTruthLevel(raw, fallback = 'partial') {
  if (raw === 'verified' || raw === 'partial' || raw === 'hype') {
    return raw;
  }

  if (raw === 'unknown') {
    return fallback;
  }

  return fallback;
}

function fallbackAnalysis(clues, caseData) {
  const credibilityValues = clues
    .map((clue) => Number(clue.credibility ?? 3))
    .filter((value) => Number.isFinite(value) && value >= 1 && value <= 5);

  const averageCredibility = credibilityValues.length
    ? credibilityValues.reduce((sum, value) => sum + value, 0) / credibilityValues.length
    : 3;

  const confidenceFromCredibility = Math.round(((averageCredibility - 1) / 4) * 100);
  const signalFromVolume = Math.min(20, clues.length * 2);
  const evidenceScore = clampNumber(confidenceFromCredibility + signalFromVolume, 0, 100, 50);
  const truthLevel = evidenceScore >= 70 ? 'verified' : evidenceScore >= 40 ? 'partial' : 'hype';

  return {
    keyFindings: [
      `${caseData.title} 在观察窗口内有明显外部讨论增长。`,
      `线索平均可信度约为 ${averageCredibility.toFixed(1)} / 5。`
    ],
    patterns: ['信息传播速度快', '技术与商业话术并存'],
    hypeScore: 100 - evidenceScore,
    truthLevel
  };
}

function normalizeAnalysis(value, fallback) {
  return {
    keyFindings: Array.isArray(value?.keyFindings) && value.keyFindings.length > 0 ? value.keyFindings : fallback.keyFindings,
    patterns: Array.isArray(value?.patterns) && value.patterns.length > 0 ? value.patterns : fallback.patterns,
    hypeScore: clampNumber(value?.hypeScore, 0, 100, fallback.hypeScore),
    truthLevel: normalizeTruthLevel(value?.truthLevel, fallback.truthLevel)
  };
}

export class AnalystAgent {
  constructor(llm) {
    this.llm = llm;
  }

  async analyze(clues, caseData) {
    const fallback = fallbackAnalysis(clues, caseData);

    const prompt = `你是AI情报分析师。根据案件与线索输出JSON分析结果，不要输出其他文本。

案件标题: ${caseData.title}
案件描述: ${caseData.description ?? ''}
线索数: ${clues.length}

线索摘要:
${clues
  .map(
    (clue) =>
      `- ${clue.content} (可信度:${clue.credibility ?? 3}, 相关性:${clue.relevance ?? 3}, 来源类型:${clue.sourceType ?? 'unknown'}, 分数:${clue.score ?? 0})`
  )
  .join('\n')}

输出结构:
{
  "keyFindings": ["关键发现1", "关键发现2"],
  "patterns": ["模式1", "模式2"],
  "hypeScore": 0-100,
  "truthLevel": "verified|partial|hype"
}`;

    return safeInvokeJson(this.llm, prompt, fallback, (value) => normalizeAnalysis(value, fallback));
  }
}
