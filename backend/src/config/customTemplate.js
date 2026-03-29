export const CUSTOM_TEMPLATE = {
  id: 'custom',
  title: '高管简报模板',
  sections: [
    {
      id: 'summary',
      title: '高管摘要',
      required: true,
      parser: 'text',
      wordCount: { min: 150, max: 220 },
      prompt: `为高管生成摘要（150-220字）：

案件: {{caseTitle}}
关键发现: {{keyFindings}}
真相等级: {{truthLevelLabel}}
炒作指数: {{hypeScore}}

要求：
1. 只保留决策相关信息
2. 给出优先级判断
3. 包含执行建议

直接输出文本：`
    },
    {
      id: 'background',
      title: '事件背景',
      required: true,
      parser: 'text',
      wordCount: { min: 220, max: 320 },
      prompt: `生成事件背景（220-320字）：

案件: {{caseTitle}}
描述: {{caseDescription}}
时间范围: {{timeRange}}
线索摘录:
{{cluesSample}}

要求：
1. 交代事实背景
2. 说明时间脉络
3. 解释为何需要关注

直接输出文本：`
    },
    {
      id: 'technicalAnalysis',
      title: '深度技术剖析',
      required: true,
      parser: 'text',
      wordCount: { min: 500, max: 700 },
      prompt: `生成深度技术分析（500-700字）：

技术数据:
{{technicalData}}
关键发现: {{keyFindings}}

要求：
1. 架构与机制分析
2. 技术可行性评估
3. 关键风险点

直接输出文本：`
    },
    {
      id: 'businessAnalysis',
      title: '商业影响评估',
      required: true,
      parser: 'text',
      wordCount: { min: 280, max: 360 },
      prompt: `生成商业分析（280-360字）：

商业数据:
{{businessData}}

要求：
1. 商业策略解读
2. 市场与竞争影响
3. 收益与成本视角

直接输出文本：`
    },
    {
      id: 'truthAnalysis',
      title: '真相判定',
      required: true,
      parser: 'text',
      wordCount: { min: 220, max: 300 },
      prompt: `生成真相判定（220-300字）：

真相等级: {{truthLevelLabel}}
炒作指数: {{hypeScore}}
可信度: {{confidence}}%

要求：
1. 结论明确
2. 说明核心证据
3. 提醒信息盲区

直接输出文本：`
    },
    {
      id: 'reasoning',
      title: '推理链',
      required: true,
      parser: 'json',
      prompt: `生成推理链（4-6步），输出JSON数组：
[
  {
    "step": "步骤描述",
    "certainty": 0,
    "evidence": "证据"
  }
]

已知信息:
关键发现: {{keyFindings}}
模式: {{patterns}}`
    },
    {
      id: 'impact',
      title: '战略影响',
      required: true,
      parser: 'text',
      wordCount: { min: 260, max: 340 },
      prompt: `生成战略影响分析（260-340字）：

影响数据:
{{impactData}}

要求：
1. 短中长期影响
2. 对企业与开发者的差异化影响
3. 需要立即行动的事项

直接输出文本：`
    },
    {
      id: 'conclusion',
      title: '结论与建议',
      required: true,
      parser: 'text',
      wordCount: { min: 160, max: 240 },
      prompt: `生成结论（160-240字）：

关键发现: {{keyFindings}}
真相等级: {{truthLevelLabel}}

要求：
1. 总结判断
2. 提供3条以内可执行建议

直接输出文本：`
    }
  ]
};
