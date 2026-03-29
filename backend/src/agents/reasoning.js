import { getReportTemplate } from '../config/templateRegistry.js';
import { clampNumber, parseJsonFromText } from '../utils/json.js';
import { TemplateEngine } from '../utils/templateEngine.js';

function toTextContent(response) {
  if (Array.isArray(response?.content)) {
    return response.content
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }

        if (typeof part?.text === 'string') {
          return part.text;
        }

        return '';
      })
      .join('\n')
      .trim();
  }

  return String(response?.content ?? '').trim();
}

function normalizeTruthLevel(raw, fallback = 'partial') {
  if (raw === 'verified' || raw === 'partial' || raw === 'hype') {
    return raw;
  }

  if (raw === 'unknown') {
    return fallback;
  }

  return fallback;
}

function normalizeReasoningItem(item, fallbackStep = '推理步骤') {
  if (typeof item === 'string') {
    const step = item.trim();

    if (!step) {
      return null;
    }

    return {
      step,
      certainty: 60,
      evidence: '未提供证据详情'
    };
  }

  if (!item || typeof item !== 'object') {
    return null;
  }

  const step = String(item.step || item.text || '').trim();
  if (!step) {
    return null;
  }

  return {
    step,
    certainty: clampNumber(item.certainty, 0, 100, 60),
    evidence: String(item.evidence || '未提供证据详情').trim()
  };
}

function normalizeReasoningArray(value, fallback) {
  if (!Array.isArray(value)) {
    return fallback;
  }

  const normalized = value
    .map((item, index) => normalizeReasoningItem(item, `推理步骤${index + 1}`))
    .filter(Boolean)
    .slice(0, 12);

  return normalized.length > 0 ? normalized : fallback;
}

function normalizeSectionText(value, fallback) {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function getTemplateByType(templateType = 'default') {
  return getReportTemplate(templateType);
}

function fallbackReport(caseData, clues, analysis, templateId = 'default') {
  const truthLevel = normalizeTruthLevel(analysis.truthLevel, 'partial');
  const confidence = clampNumber(analysis.confidence, 0, 100, 70);

  return {
    templateId,
    summary: `${caseData.title} 已完成初步调查。共分析 ${clues.length} 条线索，当前结论为 ${truthLevel}。`,
    background: `调查聚焦于 ${caseData.timeRange?.start} 至 ${caseData.timeRange?.end} 的公开信息与社区反馈。`,
    technicalAnalysis: `技术层面显示主要争议集中在性能、成本与可复制性。关键发现：${(analysis.keyFindings || []).join('；')}。`,
    businessAnalysis: '商业层面呈现“高关注+高不确定”的典型早期扩散特征，用户采用与价格策略高度相关。',
    truthAnalysis: `当前炒作指数 ${analysis.hypeScore}/100，整体判断为 ${truthLevel}。`,
    reasoning: [
      {
        step: '线索热度上升，说明事件具备真实传播基础',
        certainty: 70,
        evidence: '多源公开讨论增长趋势'
      },
      {
        step: '多源线索一致，提高真实性判断',
        certainty: 68,
        evidence: '不同来源信息可相互印证'
      },
      {
        step: '验证环节筛选降低单一来源偏差',
        certainty: 64,
        evidence: '可信度打分与筛选流程'
      }
    ],
    impact: '短期将影响开发者选型与预算，中期可能驱动竞品跟进价格或性能策略。',
    conclusion: '建议持续跟踪后续独立验证数据，并在下一轮调查中补齐对照样本。',
    hypeScore: clampNumber(analysis.hypeScore, 0, 100, 50),
    truthLevel,
    confidence,
    meta: {
      sectionsGenerated: 8,
      generatedAt: new Date().toISOString()
    }
  };
}

export class ReasoningAgent {
  constructor(llm, template = getReportTemplate('default')) {
    this.llm = llm;
    this.template = template || getReportTemplate('default');
  }

  setTemplate(template) {
    this.template = template || getReportTemplate('default');
  }

  resolveTemplate(templateType) {
    return getTemplateByType(templateType || this.template?.id || 'default');
  }

  async generateSectionText(prompt, fallbackValue) {
    if (!this.llm) {
      return fallbackValue;
    }

    try {
      const response = await this.llm.invoke(prompt);
      const text = toTextContent(response);
      return normalizeSectionText(text, fallbackValue);
    } catch {
      return fallbackValue;
    }
  }

  async generateSectionJson(prompt, fallbackValue) {
    if (!this.llm) {
      return fallbackValue;
    }

    try {
      const response = await this.llm.invoke(prompt);
      const text = toTextContent(response);
      const parsed = parseJsonFromText(text, fallbackValue);

      if (!Array.isArray(parsed)) {
        return fallbackValue;
      }

      return normalizeReasoningArray(parsed, fallbackValue);
    } catch {
      return fallbackValue;
    }
  }

  async generateReport(caseData, clues, analysis, options = {}) {
    const template = this.resolveTemplate(options.templateType || this.template?.id || 'default');
    this.setTemplate(template);

    const fallback = fallbackReport(caseData, clues, analysis, template.id || 'default');
    const variables = TemplateEngine.prepareVariables(caseData, clues, analysis);

    const report = {
      templateId: template.id || 'default',
      hypeScore: clampNumber(analysis?.hypeScore, 0, 100, fallback.hypeScore),
      truthLevel: normalizeTruthLevel(analysis?.truthLevel, fallback.truthLevel),
      confidence: clampNumber(analysis?.confidence, 0, 100, fallback.confidence),
      meta: {
        templateTitle: template.title || '默认模板',
        sectionsGenerated: 0,
        generatedAt: new Date().toISOString()
      }
    };

    for (const section of template.sections || []) {
      if (section?.required === false) {
        continue;
      }

      const sectionId = section?.id;
      if (!sectionId) {
        continue;
      }

      const fallbackValue = fallback[sectionId] ?? '';
      const prompt = TemplateEngine.render(section.prompt || '', variables);

      let value;
      if (section.parser === 'json') {
        value = await this.generateSectionJson(prompt, Array.isArray(fallbackValue) ? fallbackValue : []);
      } else {
        value = await this.generateSectionText(prompt, typeof fallbackValue === 'string' ? fallbackValue : '');
      }

      report[sectionId] = value;
      report.meta.sectionsGenerated += 1;
    }

    report.reasoning = normalizeReasoningArray(report.reasoning, fallback.reasoning);

    for (const requiredKey of ['summary', 'background', 'technicalAnalysis', 'businessAnalysis', 'truthAnalysis', 'impact', 'conclusion']) {
      report[requiredKey] = normalizeSectionText(report[requiredKey], fallback[requiredKey]);
    }

    return report;
  }
}

