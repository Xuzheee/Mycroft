export const REPORT_TEMPLATE = {
  id: 'default',
  title: '标准调查报告模板',
  sections: [
    {
      id: 'summary',
      title: '执行摘要',
      required: true,
      parser: 'text',
      wordCount: { min: 200, max: 300 },
      prompt: `生成执行摘要（200-300字）：

案件: {{caseTitle}}
关键发现: {{keyFindings}}
炒作指数: {{hypeScore}}
真相等级: {{truthLevelLabel}}

要求：
1. 用一句话概括核心发现
2. 说明真相判定及依据
3. 点出关键影响
4. 语言简洁有力

直接输出摘要文本：`
    },
    {
      id: 'background',
      title: '事件背景',
      required: true,
      parser: 'text',
      wordCount: { min: 300, max: 400 },
      prompt: `生成事件背景（300-400字）：

案件: {{caseTitle}}
描述: {{caseDescription}}
时间范围: {{timeRange}}

参考信息:
{{cluesSample}}

要求：
1. 事件概述
2. 关键时间线
3. 行业背景
4. 事件重要性

直接输出背景文本：`
    },
    {
      id: 'technicalAnalysis',
      title: '技术分析',
      required: true,
      parser: 'text',
      wordCount: { min: 400, max: 500 },
      prompt: `生成技术分析章节（400-500字）：

技术分析数据:
{{technicalData}}

要求：
1. 技术突破点说明
2. 架构特点分析
3. 性能与可复制性讨论
4. 技术可信度判断

直接输出分析文本：`
    },
    {
      id: 'businessAnalysis',
      title: '商业分析',
      required: true,
      parser: 'text',
      wordCount: { min: 300, max: 400 },
      prompt: `生成商业分析章节（300-400字）：

商业分析数据:
{{businessData}}

要求：
1. 商业策略与定价策略解读
2. 市场反应追踪
3. 竞争态势评估

直接输出分析文本：`
    },
    {
      id: 'truthAnalysis',
      title: '真相揭秘',
      required: true,
      parser: 'text',
      wordCount: { min: 300, max: 400 },
      prompt: `生成真相揭秘章节（300-400字）：

炒作指数: {{hypeScore}}
真相等级: {{truthLevelLabel}}
可信度: {{confidence}}%
验证过线索数: {{verifiedCount}}
存疑线索数: {{uncertainCount}}

要求：
1. 炒作识别分析
2. 证据充分性评估
3. 真相等级判定理由
4. 风险提示

直接输出分析文本：`
    },
    {
      id: 'reasoning',
      title: '推理链',
      required: true,
      parser: 'json',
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
    "certainty": 0,
    "evidence": "证据"
  }
]`
    },
    {
      id: 'impact',
      title: '影响分析',
      required: true,
      parser: 'text',
      wordCount: { min: 300, max: 400 },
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
      required: true,
      parser: 'text',
      wordCount: { min: 200, max: 300 },
      prompt: `生成结论章节（200-300字）：

关键发现: {{keyFindings}}
炒作指数: {{hypeScore}}
真相等级: {{truthLevelLabel}}

要求：
1. 总结核心判断
2. 给出明确建议
3. 指出后续关注点

直接输出结论文本：`
    }
  ]
};
