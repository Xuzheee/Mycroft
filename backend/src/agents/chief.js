import { safeInvokeJson } from '../utils/json.js';
import { expandKeywords } from '../utils/keywordExpansion.js';

function deriveKeywords(caseData) {
  const expansion = expandKeywords({
    seedKeywords: Array.isArray(caseData.keywords) ? caseData.keywords : [],
    title: caseData.title,
    description: caseData.description
  });

  if (expansion.allTerms.length > 0) {
    return expansion.allTerms.slice(0, 10);
  }

  return ['AI', '大模型'];
}

function normalizePlan(plan, fallback) {
  const dedupedKeywords = Array.isArray(plan?.keywords) && plan.keywords.length > 0
    ? Array.from(new Set(plan.keywords.map((item) => String(item || '').trim()).filter(Boolean)))
    : fallback.keywords;

  return {
    keywords: dedupedKeywords,
    timeRange: {
      start: plan?.timeRange?.start ?? fallback.timeRange.start,
      end: plan?.timeRange?.end ?? fallback.timeRange.end
    },
    priority: ['high', 'medium', 'low'].includes(plan?.priority) ? plan.priority : fallback.priority,
    estimatedTime: typeof plan?.estimatedTime === 'string' ? plan.estimatedTime : fallback.estimatedTime
  };
}

export class ChiefAgent {
  constructor(llm) {
    this.llm = llm;
  }

  async createPlan(caseData) {
    const expansion = expandKeywords({
      seedKeywords: Array.isArray(caseData.keywords) ? caseData.keywords : [],
      title: caseData.title,
      description: caseData.description
    });

    const fallback = {
      keywords: deriveKeywords(caseData),
      timeRange: {
        start: caseData.timeRange?.start,
        end: caseData.timeRange?.end
      },
      priority: 'high',
      estimatedTime: '2-4 小时'
    };

    const prompt = `你是AI侦探社侦探长。请根据下面案件信息输出调查计划，仅输出JSON，不要附加解释。

案件标题: ${caseData.title}
案件描述: ${caseData.description ?? ''}
时间范围: ${caseData.timeRange?.start} 至 ${caseData.timeRange?.end}
种子关键词: ${JSON.stringify(expansion.seedKeywords)}
别名/英文变体: ${JSON.stringify(expansion.aliases)}
公司/主体词: ${JSON.stringify(expansion.companyTerms)}
版本词: ${JSON.stringify(expansion.versionTerms)}
排除词: ${JSON.stringify(expansion.excludeTerms)}
候选关键词: ${JSON.stringify(fallback.keywords)}

请优先输出最适合信息检索和验证的关键词，避免重复和噪声词。

JSON结构:
{
  "keywords": ["关键词1", "关键词2"],
  "timeRange": { "start": "YYYY-MM-DD", "end": "YYYY-MM-DD" },
  "priority": "high|medium|low",
  "estimatedTime": "2-4 小时"
}`;

    return safeInvokeJson(this.llm, prompt, fallback, (value) => normalizePlan(value, fallback));
  }
}
