# 报告模板化改造方案（结合现有功能 + `tpchange.md`）

## 1. 目标与范围

在不破坏现有功能的前提下，把“报告生成”从单一硬编码 Prompt 升级为“模板驱动、可配置、可扩展”的架构。

本次改造覆盖：
- 报告章节模板配置（默认模板 + 可选自定义模板）
- 模板变量引擎
- `ReasoningAgent` 模板化生成
- 调查接口支持选择模板
- 报告导出与前端展示兼容

不在本次范围：
- 新增数据库表保存模板（先走文件配置）
- 在线可视化模板编辑器（先走 API + 配置文件）

---

## 2. 当前基线（已有能力）

当前系统已具备：
- 多 Agent 调查编排、报告生成、报告导出
- 手动立案三种预分析流程（关键词/描述/URL）
- 推理链图谱（节点/边）展示

当前报告生成链路关键点：
- `ReasoningAgent` 使用单个 Prompt 直接返回整份 JSON 报告（`summary/background/...`）
- 导出与前端默认把 `report.reasoning` 当作字符串数组处理
- `orchestrator` 目前是单实例 `ReasoningAgent`

这意味着：
- 扩展章节、控制字数、差异化模板难度较高
- 自定义模板切换点不清晰
- `reasoning` 若变成对象数组，现有导出/前端会不兼容

---

## 3. 总体设计

采用“四层结构”改造：

1. 模板配置层：`backend/src/config/reportTemplate.js`
- 定义 `REPORT_TEMPLATE`（章节、字数、Prompt）
- 可选定义 `CUSTOM_TEMPLATE`

2. 模板引擎层：`backend/src/utils/templateEngine.js`
- 占位符渲染：`{{var}}`
- 变量准备：把 `caseData/clues/analysis` 归一到模板变量

3. 报告生成层：重构 `backend/src/agents/reasoning.js`
- 逐章节循环生成
- `reasoning` 章节强制 JSON 解析
- 统一输出规范 + 回退策略

4. 编排与接口层：
- `AgentOrchestrator` 支持模板选择
- `POST /api/cases/:id/investigate` 支持 `templateType`

---

## 4. 关键改造点

### 4.1 报告模板配置（新建）

新建：`backend/src/config/reportTemplate.js`

建议结构：
- `sections`: 数组，按输出顺序定义章节
- 每章字段：`id/title/required/wordCount/prompt`
- 支持章节级参数：
  - `parser: 'text' | 'json'`
  - `retries: number`

补充建议：
- 不仅保留 `wordCount`，还应加 `hardLimit`（防止过长）
- `reasoning` 章节固定 `parser: 'json'`

### 4.2 模板引擎（新建）

新建：`backend/src/utils/templateEngine.js`

核心方法：
- `render(template, variables)`
- `prepareVariables(caseData, clues, analysis)`

结合现有数据的兼容处理：
- `analysis.confidence` 当前不存在 -> 通过可信度平均推导默认值
- `analysis.detailedAnalysis.*` 当前不存在 -> 回退到 `keyFindings/patterns`
- `factuality` 当前不存在 -> 由 `credibility` 映射
  - `>=4` -> verified
  - `<=2` -> uncertain
  - 其余 -> neutral

### 4.3 ReasoningAgent 重构（修改）

修改：`backend/src/agents/reasoning.js`

改造后职责：
- 构造变量 -> 遍历模板章节 -> 逐章调用 LLM -> 聚合报告
- 章节解析策略：
  - 普通章节：文本
  - `reasoning`：JSON 数组（对象）
- 输出统一结构：

```json
{
  "templateId": "default",
  "summary": "...",
  "background": "...",
  "technicalAnalysis": "...",
  "businessAnalysis": "...",
  "truthAnalysis": "...",
  "reasoning": [
    { "step": "...", "certainty": 80, "evidence": "..." }
  ],
  "impact": "...",
  "conclusion": "...",
  "hypeScore": 42,
  "truthLevel": "partial",
  "confidence": 76,
  "meta": {
    "sectionsGenerated": 8,
    "generatedAt": "..."
  }
}
```

### 4.4 Orchestrator 模板选择（修改）

修改：`backend/src/agents/orchestrator.js`

建议方式：
- `constructor(apiKey, options = {})`
- `options.templateType` 传递给 `ReasoningAgent`
- 或在 `investigate(..., options)` 里动态传模板，避免每次新建 orchestrator

推荐：保留单 orchestrator，`investigate` 支持 `options.templateType`。

### 4.5 API 支持模板（修改）

修改：`backend/src/routes/cases.js`

调查启动接口支持：
- 入参：`{ templateType: 'default' | 'custom' }`
- 默认：`default`

可新增模板管理接口（可选二期）：
- `GET /api/report-templates`
- `GET /api/report-templates/:id`

---

## 5. 与现有功能的兼容策略（重点）

### 5.1 推理图谱兼容

当前图谱来自 `reasoning_chain` 表，不直接依赖 `report.reasoning` 字符串。
因此模板改造不会破坏图谱。

但需要补兼容：
- 若 `report.reasoning` 是对象数组，回退逻辑需要能识别 `step`

### 5.2 导出 Markdown / PDF 兼容

当前导出逻辑对 `report.reasoning` 执行字符串拼接。
需要改为：
- 字符串项：直接输出
- 对象项：输出 `step`，并附 `certainty/evidence`

### 5.3 前端报告页兼容

当前列表视图把 `report.reasoning` 当字符串。
需要改为统一渲染函数：
- `string` -> 原样
- `{step, certainty, evidence}` -> 结构化卡片

---

## 6. 分阶段实施计划

### Phase 1（核心）
- 新建 `reportTemplate.js`
- 新建 `templateEngine.js`
- 重构 `ReasoningAgent` 为模板驱动
- 输出保持现有字段兼容

交付结果：默认模板跑通，不影响现有创建案件和报告展示。

### Phase 2（接口）
- `orchestrator` 支持模板类型
- `POST /investigate` 接收 `templateType`
- 调查日志记录模板类型

交付结果：同一案件可按模板生成不同风格报告。

### Phase 3（前端/导出兼容）
- 报告页兼容 `reasoning` 对象数组
- Markdown/PDF 导出兼容对象结构

交付结果：模板化 `reasoning` 不再破坏展示与导出。

### Phase 4（可扩展）
- 自定义模板配置文件与校验
- 模板列表 API
- 可选：模板 A/B 比较

---

## 7. 验收标准

1. 使用 `default` 模板时，报告包含 8 个章节且结构完整。  
2. 使用 `custom` 模板时，可生成差异化章节内容。  
3. `reasoning` 支持对象数组，前端展示与导出均正常。  
4. 现有功能不回归：手动立案、自动立案、图谱、归档、导出。  
5. LLM 异常时可回退到 fallback 报告结构。

---

## 8. 风险与应对

风险1：模板变量缺失导致 Prompt 空值
- 应对：`prepareVariables` 全字段默认值 + 空值告警

风险2：章节级 JSON 解析失败
- 应对：章节级重试 + 回退对象

风险3：自定义模板质量不稳定
- 应对：模板 schema 校验（id/title/prompt/required）

风险4：接口切模板造成并发行为不一致
- 应对：把 `templateType` 写入日志与报告 `meta`

---

## 9. 建议优先实现顺序（最稳）

1. Phase 1 + 导出兼容（先把后端模板能力稳定）
2. Phase 2（API 传模板）
3. Phase 3（前端展示细化）
4. Phase 4（模板管理能力）
