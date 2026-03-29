通用报告模板配置指南
第一部分：报告模板配置文件
创建 backend/src/config/reportTemplate.js：

// backend/src/config/reportTemplate.js

export const REPORT_TEMPLATE = {
  // 章节配置
  sections: [
    {
      id: 'summary',
      title: '执行摘要',
      wordCount: { min: 200, max: 300 },
      required: true,
      prompt: `生成执行摘要（200-300字）：

案件: {{caseTitle}}
关键发现: {{keyFindings}}
炒作指数: {{hypeScore}}
真相等级: {{truthLevel}}

要求：
1. 一句话概括核心发现
2. 说明真相判定和理由
3. 指出关键影响
4. 语言简洁有力

直接输出摘要文本：`
    },
    {
      id: 'background',
      title: '事件背景',
      wordCount: { min: 300, max: 400 },
      required: true,
      prompt: `生成事件背景（300-400字）：

案件: {{caseTitle}}
描述: {{caseDescription}}

参考信息:
{{cluesSample}}

要求：
1. 事件概述
2. 时间线
3. 行业背景
4. 为什么重要

直接输出背景文本：`
    },
    {
      id: 'technicalAnalysis',
      title: '技术分析',
      wordCount: { min: 400, max: 500 },
      required: true,
      prompt: `生成技术分析章节（400-500字）：

技术分析数据:
{{technicalData}}

要求：
1. 技术突破点详细说明
2. 架构特点分析
3. 性能数据验证
4. 创新程度评估
5. 技术可信度判断

直接输出分析文本：`
    },
    {
      id: 'businessAnalysis',
      title: '商业分析',
      wordCount: { min: 300, max: 400 },
      required: true,
      prompt: `生成商业分析章节（300-400字）：

商业分析数据:
{{businessData}}

要求：
1. 商业策略解读
2. 定价策略分析
3. 市场反应追踪
4. 竞争态势评估

直接输出分析文本：`
    },
    {
      id: 'truthAnalysis',
      title: '真相揭秘',
      wordCount: { min: 300, max: 400 },
      required: true,
      prompt: `生成真相揭秘章节（300-400字）：

炒作指数: {{hypeScore}}
真相等级: {{truthLevel}}
可信度: {{confidence}}%

验证过的线索数: {{verifiedCount}}
存疑的线索数: {{uncertainCount}}

要求：
1. 炒作识别分析
2. 证据充分性评估
3. 真相等级判定理由
4. 潜在风险提示

直接输出分析文本：`
    },
    {
      id: 'reasoning',
      title: '推理链',
      required: true,
      prompt: `生成推理链（5-8个步骤）：

关键发现: {{keyFindings}}
模式: {{patterns}}

要求：
1. 构建因果推理链
2. 每步说明确定性
3. 标注支撑证据

输出JSON数组：
[
  {
    "step": "步骤描述",
    "certainty": 0-100,
    "evidence": "证据"
  }
]`
    },
    {
      id: 'impact',
      title: '影响分析',
      wordCount: { min: 300, max: 400 },
      required: true,
      prompt: `生成影响分析章节（300-400字）：

影响数据:
{{impactData}}

要求：
1. 短期影响（1-3个月）
2. 中期影响（6-12个月）
3. 长期影响（1-3年）
4. 对不同群体的影响

直接输出分析文本：`
    },
    {
      id: 'conclusion',
      title: '结论',
      wordCount: { min: 200, max: 300 },
      required: true,
      prompt: `生成结论章节（200-300字）：

关键发现: {{keyFindings}}
炒作指数: {{hypeScore}}
真相等级: {{truthLevel}}

要求：
1. 总结核心判断
2. 给出明确建议
3. 指出后续关注点

直接输出结论文本：`
    }
  ]
};
javascript
第二部分：模板引擎
创建 backend/src/utils/templateEngine.js：

// backend/src/utils/templateEngine.js

export class TemplateEngine {
  static render(template, variables) {
    let result = template;
    
    for (const [key, value] of Object.entries(variables)) {
      const placeholder = `{{${key}}}`;
      result = result.replace(new RegExp(placeholder, 'g'), value);
    }
    
    return result;
  }
  static prepareVariables(caseData, clues, analysis) {
    return {
      caseTitle: caseData.title,
      caseDescription: caseData.description,
      keyFindings: analysis.keyFindings.join(', '),
      patterns: analysis.patterns.join(', '),
      hypeScore: analysis.hypeScore,
      truthLevel: analysis.truthLevel,
      confidence: analysis.confidence,
      cluesSample: clues.slice(0, 10).map(c => `- ${c.content}`).join('\n'),
      technicalData: JSON.stringify(analysis.detailedAnalysis.technical, null, 2),
      businessData: JSON.stringify(analysis.detailedAnalysis.business, null, 2),
      impactData: JSON.stringify(analysis.detailedAnalysis.impact, null, 2),
      verifiedCount: clues.filter(c => c.factuality === 'verified').length,
      uncertainCount: clues.filter(c => c.factuality === 'uncertain').length
    };
  }
}

第三部分：使用模板的ReasoningAgent
创建 backend/src/agents/reasoning.js（使用模板版本）：

// backend/src/agents/reasoning.js
import { REPORT_TEMPLATE } from '../config/reportTemplate.js';
import { TemplateEngine } from '../utils/templateEngine.js';

export class ReasoningAgent {
  constructor(llm) {
    this.llm = llm;
    this.template = REPORT_TEMPLATE;
  }

  async generateReport(caseData, clues, analysis) {
    const variables = TemplateEngine.prepareVariables(caseData, clues, analysis);
    const report = {};
    
    // 遍历所有章节
    for (const section of this.template.sections) {
      if (!section.required) continue;
      
      const prompt = TemplateEngine.render(section.prompt, variables);
      const content = await this.generateSection(prompt, section.id);
      
      report[section.id] = content;
    }
    
    // 添加元数据
    report.hypeScore = analysis.hypeScore;
    report.truthLevel = analysis.truthLevel;
    report.confidence = analysis.confidence;
    return report;
  }

  async generateSection(prompt, sectionId) {
    const response = await this.llm.invoke(prompt);
    
    // 如果是reasoning章节，解析JSON
    if (sectionId === 'reasoning') {
      try {
        return JSON.parse(response.content);
      } catch (e) {
        return [{ step: response.content, certainty: 50, evidence: 'N/A' }];
      }
    }
    
    return response.content;
  }
}
javascript
第四部分：自定义模板配置
创建 backend/src/config/customTemplate.js（可选）：

// backend/src/config/customTemplate.js
// 你可以复制这个文件并修改来创建自定义报告模板

export const CUSTOM_TEMPLATE = {
  sections: [
    // 添加自定义章节
    {
      id: 'executiveSummary',
      title: '高管摘要',
      wordCount: { min: 150, max: 200 },
      required: true,
      prompt: `为高管生成简短摘要（150-200字）：
      
案件: {{caseTitle}}
关键发现: {{keyFindings}}

只关注商业影响和决策建议。`
    },
    
    // 或修改现有章节
    {
      id: 'technicalAnalysis',
      title: '深度技术剖析',
      wordCount: { min: 600, max: 800 },
      required: true,
      prompt: `生成深度技术分析（600-800字）：

技术数据: {{technicalData}}

要求：
1. 架构设计详解
2. 算法原理分析
3. 性能benchmark对比
4. 代码级别分析
5. 技术债务评估

直接输出分析文本：`
    }
  ]
};

第五部分：使用自定义模板
修改 backend/src/agents/orchestrator.js：

// backend/src/agents/orchestrator.js
import { REPORT_TEMPLATE } from '../config/reportTemplate.js';
import { CUSTOM_TEMPLATE } from '../config/customTemplate.js';

export class AgentOrchestrator {
  constructor(apiKey, templateType = 'default') {
    this.llm = new ChatOpenAI({ 
      modelName: "gpt-4-turbo",
      temperature: 0.7,
      apiKey 
    });

    // 选择模板
    const template = templateType === 'custom' ? CUSTOM_TEMPLATE : REPORT_TEMPLATE;
    
    this.chief = new ChiefAgent(this.llm);
    this.collectors = [
      new CollectorAgent(this.llm, 'collector-1'),
      new CollectorAgent(this.llm, 'collector-2')
    ];
    this.analyst = new AnalystAgent(this.llm);
    this.validator = new ValidatorAgent(this.llm);
    this.reasoning = new ReasoningAgent(this.llm, template); // 传入模板
  }
  
  // ... 其他代码保持不变
}
javascript
第六部分：API支持自定义模板
修改 backend/src/routes/cases.js：

// backend/src/routes/cases.js

// 开始调查（支持自定义模板）
router.post('/:id/investigate', async (req, res) => {
  const { templateType } = req.body; // 'default' 或 'custom'
  const db = getDatabase();
  const caseData = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  
  if (!caseData) {
    return res.status(404).json({ error: '案件不存在' });
  }
  
  // 使用指定模板
  const orchestrator = new AgentOrchestrator(
    process.env.OPENAI_API_KEY,
    templateType || 'default'
  );
  
  orchestrator.investigate(
    req.params.id,
    {
      ...caseData,
      keywords: JSON.parse(caseData.keywords),
      timeRange: { start: caseData.time_range_start, end: caseData.time_range_end }
    },
    (progress) => {
      console.log('Progress:', progress);
    }
  ).catch(err => console.error('调查失败:', err));
  
  res.json({ message: '调查已开始' });
});


修改内容总结
你需要修改的核心部分
1️⃣ 创建报告模板配置 (新建文件)
文件: backend/src/config/reportTemplate.js

作用: 定义报告的所有章节和Prompt模板

修改点:

sections 数组：定义报告有哪些章节
每个章节的 prompt：控制该章节的生成内容
wordCount：控制字数范围
示例修改:

// 如果你想增加一个"竞品对比"章节
{
  id: 'competitorComparison',
  title: '竞品对比',
  wordCount: { min: 300, max: 400 },
  required: true,
  prompt: `对比分析竞品：
  
案件: {{caseTitle}}
  
要求：
1. 列出主要竞品
2. 对比优劣势
3. 市场定位分析

直接输出文本：`
}
javascript
2️⃣ 创建模板引擎 (新建文件)
文件: backend/src/utils/templateEngine.js

作用:

将变量（如案件标题、分析结果）填充到Prompt模板中
准备所有需要的变量
修改点:

prepareVariables 函数：添加新的变量
示例修改:

// 如果你想添加新变量
static prepareVariables(caseData, clues, analysis) {
  return {
    // ... 现有变量
    
    // 新增变量
    totalClues: clues.length,
    investigationDays: calculateDays(caseData.created_at),
    topKeywords: extractTopKeywords(clues)
  };
}
javascript
3️⃣ 修改ReasoningAgent (修改现有文件)
文件: backend/src/agents/reasoning.js

作用: 使用模板生成报告，而不是硬编码

修改前:

// 硬编码每个章节
async generateReport() {
  const summary = await this.generateSummary();
  const background = await this.generateBackground();
  // ...
}
javascript
修改后:

// 循环生成所有章节
async generateReport() {
  for (const section of this.template.sections) {
    const prompt = TemplateEngine.render(section.prompt, variables);
    report[section.id] = await this.generateSection(prompt);
  }
}
javascript
4️⃣ 修改Orchestrator (修改现有文件)
文件: backend/src/agents/orchestrator.js

作用: 支持选择不同的报告模板

修改点:

// 添加模板选择参数
constructor(apiKey, templateType = 'default') {
  const template = templateType === 'custom' 
    ? CUSTOM_TEMPLATE 
    : REPORT_TEMPLATE;
  
  this.reasoning = new ReasoningAgent(this.llm, template);
}