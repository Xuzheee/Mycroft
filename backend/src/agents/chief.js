import { safeInvokeJson } from '../utils/json.js';

function deriveKeywords(caseData) {
  if (Array.isArray(caseData.keywords) && caseData.keywords.length > 0) {
    return caseData.keywords;
  }

  const merged = `${caseData.title ?? ''} ${caseData.description ?? ''}`.trim();
  if (!merged) {
    return ['AI', '大模型'];
  }

  return Array.from(new Set(merged.split(/[\s,，。！？；;、]+/).filter(Boolean))).slice(0, 8);
}

function normalizePlan(plan, fallback) {
  return {
    keywords: Array.isArray(plan?.keywords) && plan.keywords.length > 0 ? plan.keywords : fallback.keywords,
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
候选关键词: ${JSON.stringify(fallback.keywords)}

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
