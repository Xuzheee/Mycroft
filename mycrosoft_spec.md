# Mycroft UI Redesign Spec for Codex + Figma

## 1. Project Overview

**Product name:** Mycroft  
**Subtitle:** 多智能体研判中枢

Mycroft is a multi-agent investigation and analysis web app.  
Its core value is not just displaying information, but showing how multiple agents collaborate to collect signals, filter noise, verify evidence, generate judgments, and produce traceable reports.

The redesign should make the product feel like:
- calm
- intelligent
- evidence-driven
- operational
- traceable
- collaborative

It should feel less like a generic dashboard and more like an orchestration workspace for multi-agent analysis.

---

## 2. Core Product Positioning

Mycroft is not a single assistant.  
It is the orchestration layer that coordinates multiple agents.

The UI must make the following workflow visible:

**Signal discovery → agent collaboration → evidence verification → judgment generation → report output**

The current design already has a strong visual atmosphere.  
The redesign should preserve the dark, strategic, intelligence-workspace style, while improving:
- information hierarchy
- readability
- actionability
- agent collaboration visibility
- evidence traceability

---

## 3. Product Naming and Terminology

Use the following naming system consistently.

### Global Navigation
- 总览
- 调查任务
- 协作流
- 报告中心
- 规则管理

### Main Action Buttons
- 自动监听
- 新建调查
- 进入调查
- 查看报告
- 重新研判
- 生成报告
- 导出证据
- 导出 PDF
- 导出 Markdown
- 返回总览
- 返回调查

### Status Labels

#### Investigation Status
- 进行中
- 已完成
- 待复核
- 已归档
- 已中止

#### Truth / Judgment Status
- 已证实
- 部分真实
- 待验证
- 存疑
- 已否定

#### Risk Level
- 高风险
- 中风险
- 低风险

#### Source Types
- 官方
- 媒体
- 社区
- 论坛
- 评测
- 数据库

---

## 4. Overall Design Goals

The redesign must achieve these goals:

1. Clarify information hierarchy
2. Make multi-agent collaboration explicit
3. Make evidence review easier
4. Make reports more readable and auditable
5. Reduce decorative noise and strengthen functional UI structure
6. Preserve the premium dark-mode intelligence aesthetic

---

## 5. Global Layout Rules

### Desktop Layout
Design for desktop first.

Recommended frame:
- 1440px width
- 1024px height minimum
- max content width around 1360px
- 12-column grid
- 24px gutter
- 40px side padding

### Global Structure
All pages should follow this structure:

1. Top navigation
2. Page header
3. Optional filters / controls
4. Main content area
5. Optional sticky action area

### Reusable Card System
Use three levels of card hierarchy:

- **L Card**: primary module container
- **M Card**: summary card / panel
- **S Card**: list item / evidence item / log item

Do not make every card visually equal.

---

## 6. Visual Language

### Tone
The interface should feel:
- sharp
- deliberate
- premium
- analytical
- calm
- slightly mysterious, but not theatrical

### Color Semantics
Use a consistent semantic color system:

- **Blue / Cyan**: primary actions, selected states, current active items
- **Green**: success, verified, completed, trusted
- **Orange**: warning, review needed, partially true
- **Red**: high risk, failure, abnormal
- **Gray**: archived, disabled, inactive, secondary information

### Glow Usage
Use strong glow effects only for:
- primary buttons
- currently selected modules
- high-risk cards
- key metrics

Avoid making all cards glow equally.

### Typography Rules
- Chinese is the primary UI language
- English can be used as small eyebrow labels only
- English should never visually overpower Chinese headings

---

## 7. Core Pages

The redesign should focus on these three pages first:

1. 总览
2. 调查简报
3. 研判报告

These three pages define the main product experience.

---

# 8. Page Spec: 总览

## Purpose
This page is the operational overview and entry point.

The user should understand within a few seconds:
- what is currently active
- what requires attention
- how the system is running
- what should be opened next

## Page Name
**总览**  
Optional eyebrow label: `GLOBAL OVERVIEW`

## Page Subtitle
统一查看调查任务、系统运行状态与重点信号变化。

## Header Area
Include:
- page title
- subtitle
- global search field
- action buttons

### Search placeholder
搜索调查标题、关键词、来源或标签

### Header actions
- 自动监听
- 新建调查

## Filter Bar
Include:
- 状态
- 来源
- 时间
- 优先级
- 仅未归档
- 应用筛选
- 重置

## Section A: 系统概览
This section should show 8 KPI cards in 2 rows.

### Row 1: Core Investigation Metrics
- 活跃调查
- 进行中
- 已完成
- 待复核

### Row 2: System Performance Metrics
- 高优先级占比
- 证实率
- 自动发现占比
- 平均处理时长

Each KPI card should contain:
- metric title
- main number
- short explanation

## Section B: 重点调查任务
This is the main task list on the page.

### Module Title
重点调查任务

### Supporting text
按进行状态、优先级与最近更新时间排序

### Task Card Fields
Each task card should include:
- title
- tags
- current phase
- truth status
- risk level
- signal strength
- clue count
- verified count
- latest update time

### Example card actions
- 查看报告
- 进入调查

### Design Requirement
Task cards should feel actionable, not passive.  
They are work items, not just information blocks.

## Section C: System Side Panel
The right side panel should contain two vertically stacked modules.

### Option 1: Recommended
#### Module 1: Agent 运行概况
Show:
- Scout success rate
- Filter dedup rate
- Verifier pass rate
- Reporter generation rate

#### Module 2: 最近规则命中 / 最近报告
Show:
- latest triggered rules
- latest generated reports
- shortcut to rule management

### Purpose
This area should emphasize ongoing system operation and agent performance.

---

# 9. Page Spec: 调查简报

## Purpose
This is the most important page in the product.

It should clearly show:
- how the investigation is progressing
- which agents participated
- what each agent produced
- what evidence supports the current judgment

This page must make multi-agent collaboration visible.

## Page Name
**调查简报**  
Optional eyebrow label: `CASE BRIEFING`

## Page Subtitle
查看当前调查的协作流程、证据池与阶段性判断。

## Header Actions
- 返回总览
- 查看报告
- 重新研判

## Section A: Investigation Summary Header
A wide summary card should show:
- investigation ID
- title
- status
- priority level
- truth status
- trigger keyword / reason
- creation time
- source type (自动监听 / 手动创建)
- signal strength
- total clues
- verified clues

## Section B: 协作轨迹
This is the most important new module.

### Module Title
协作轨迹  
Optional eyebrow label: `AGENT ORCHESTRATION`

### Required Agent Steps
Show the following orchestration chain:

- Scout Agent｜信号采集
- Filter Agent｜初筛去噪
- Cluster Agent｜主题聚类
- Verifier Agent｜可信核验
- Analyst Agent｜证据研判
- Reporter Agent｜报告生成

### Each step should show:
- state: 未开始 / 运行中 / 已完成 / 异常
- duration
- input count
- output count

### Goal
The user must immediately understand that Mycroft coordinates multiple agents.

## Section C: 运行时间线
### Module Title
运行时间线  
Optional eyebrow label: `EXECUTION TIMELINE`

This should be a chronological activity log, for example:
- created investigation
- Scout started collection
- Filter completed denoising
- Verifier identified valid evidence
- Analyst completed reasoning
- Reporter generated draft report

### Goal
Replace an abstract progress bar with a meaningful, interpretable timeline.

## Section D: 证据池
This should be the main content area.

### Module Title
证据池  
Optional eyebrow label: `EVIDENCE POOL`

### Layout
Use a split layout:
- left: evidence list
- right: selected evidence detail

### Evidence List Item Fields
- source title
- source type
- confidence or trust level
- relevance score
- status
- whether it supports current judgment

### Evidence Status Types
- 已保留
- 待核验
- 已剔除
- 关键证据
- 反向证据

### Evidence Detail Panel Fields
- original summary
- machine summary
- source rating
- relevance score
- supports / contradicts current judgment
- which agent used it
- verification notes

### Goal
Make evidence review easy and auditable.

## Section E: 证据质量
### Module Title
证据质量  
Optional eyebrow label: `EVIDENCE QUALITY`

Show:
- 原始线索数
- 去重后线索数
- 去重率
- 验证通过率
- 官方来源占比
- 低可信来源占比

Also show source composition:
- 官方 / 媒体 / 社区 / 论坛 / 评测

## Section F: 阶段性判断
### Module Title
阶段性判断  
Optional eyebrow label: `PRELIMINARY JUDGMENT`

Include:
- current judgment
- basis for judgment
- unresolved evidence gaps
- risk warnings

### Typical labels
- 初步成立
- 证据不足
- 存在夸大
- 需要复核

## Sticky Footer Actions
Include:
- 补充线索
- 导出证据
- 重新研判
- 生成报告

---

# 10. Page Spec: 研判报告

## Purpose
This page should serve as:
- a readable report
- an evidence-traceable judgment document
- a review/export center

It should feel more like an auditable intelligence report than a backend text dump.

## Page Name
**研判报告**  
Optional eyebrow label: `ANALYSIS REPORT`

## Page Subtitle
基于多 Agent 协作结果生成的可追溯结论报告。

## Header Actions
- 返回调查
- 导出 Markdown
- 导出 PDF
- 重新生成

## Section A: Report Head Metrics
Show 5 top metrics:
- 结论等级
- 信号强度
- 可信度
- 推理步骤
- 阅读进度

Rename any old “炒作指数” concept to:
- 信号强度
or
- 传播放大率

Prefer “信号强度” unless there is a clear reason otherwise.

## Section B: 结论摘要
This should be the strongest hero block on the page.

### Module Title
结论摘要  
Optional eyebrow label: `EXECUTIVE SUMMARY`

### Structure
- one-sentence judgment
- core evidence basis
- current truth status
- risk warning
- unresolved uncertainty

### Example structure
- 本次调查显示：
- 主要依据：
- 当前判断：
- 仍需注意：

## Section C: Three-Column Reading Layout
Use a clear reading-centered layout:

- left: report table of contents
- center: main report content
- right: report metadata

### Left Column: 报告目录
Include:
1. 执行摘要
2. 事件背景
3. 关键证据
4. 研判逻辑
5. 商业影响
6. 风险与不确定性
7. 最终判断

### Center Column: Main Report Sections
Each section should be a readable content block.

Each block should include:
- section title
- body text
- highlighted takeaway
- evidence count metadata

### Required section-level evidence indicators
Each section should display metadata such as:
- 支撑证据 5
- 反向证据 1
- 官方来源 2

The user should be able to understand that every conclusion is supported by evidence.

### Right Column: 报告元数据
Show:
- template version
- generated time
- confidence
- signal strength
- evidence count
- conclusion level
- suggested next action

### Suggested next actions
- 持续观察
- 补充核验
- 人工复审
- 可以归档

## Goal
This page should balance:
- readability
- credibility
- auditability
- export readiness

---

# 11. Reusable Component System

Build the following reusable components in Figma:

## Global Components
- Top Navigation
- Search Bar
- Filter Bar
- Button set
- Status tags
- Section headers
- Breadcrumbs

## Summary Components
- KPI Card
- Task Card
- Info Stat Row
- Side Panel Card

## Investigation Components
- Agent Stepper
- Timeline Item
- Evidence Card
- Evidence Detail Panel
- Quality Metrics Card
- Preliminary Judgment Card
- Sticky Action Bar

## Report Components
- Conclusion Summary Block
- TOC Item
- Report Section Card
- Evidence Count Badge
- Metadata Panel

---

# 12. Priority Order for Execution

Codex should work in this order:

## Phase 1: Low-Fidelity Structure
Create low-fidelity page layouts for:
1. 总览
2. 调查简报
3. 研判报告

Focus on layout, hierarchy, and module placement.

## Phase 2: Component System
Build reusable components for:
- navigation
- KPI cards
- task cards
- agent stepper
- evidence cards
- report section blocks

## Phase 3: Mid-Fidelity Polish
Refine:
- spacing
- card hierarchy
- button styles
- status labels
- typography
- side panels
- sticky actions

## Phase 4: Interaction States
Prepare states for:
- selected task
- selected evidence
- active section
- agent running / completed / failed
- hover / pressed / disabled buttons
- expanded / collapsed details

---

# 13. What Should Be Improved from the Existing Design

The redesign should specifically address these issues:

1. The current UI looks more like an intelligence dashboard than a multi-agent product
2. Agent collaboration is not visible enough
3. Evidence review is text-heavy and hard to scan
4. The report page feels too much like a backend terminal
5. Too many glowing surfaces reduce information hierarchy
6. Action paths are weaker than they should be

---

# 14. What Must Be Preserved

Do not lose these strengths of the current design:

1. premium dark visual mood
2. strategic / analytical atmosphere
3. strong conceptual identity
4. cinematic but controlled interface feel
5. distinctive product personality

The goal is refinement and systematization, not flattening the design into a generic SaaS.

---

# 15. Final Deliverables

Codex should produce:

## Required
1. redesigned low-fidelity structure for the 3 core pages
2. reusable component inventory
3. naming consistency across pages and modules
4. improved hierarchy and readability
5. explicit multi-agent orchestration visualization

## Preferred
1. Figma-ready section breakdown
2. component naming conventions
3. state variations
4. design tokens proposal
5. a suggested implementation order for front-end handoff

---

# 16. Constraints

- Do not rename the product
- Keep the product name as **Mycroft**
- Keep the subtitle direction aligned with **多智能体研判中枢**
- Preserve dark mode as the primary visual direction
- Do not remove the intelligence / investigation character of the product
- Do not make the interface overly playful
- Do not turn it into a generic CRM or BI dashboard
- Prioritize evidence traceability and agent collaboration visibility

---

# 17. Suggested Prompt for Codex

Use this spec as the canonical redesign brief.

Your task:
1. redesign the Mycroft UI in Figma structure
2. start with low-fidelity layouts for 总览 / 调查简报 / 研判报告
3. then create the reusable component system
4. preserve the premium dark investigative aesthetic
5. make multi-agent orchestration and evidence traceability much more explicit
6. do not change product positioning or naming without explicit instruction

Start by proposing the page structure and reusable component hierarchy before polishing visuals.