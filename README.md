# AI侦探社（MVP）

基于 Multi-Agent 的情报调查 WebApp，支持手动立案、自动立案、异步调查、实时进度推送、报告导出与案件归档筛选。

## 项目结构

- `frontend/`: React + Vite + Tailwind + Zustand
- `backend/`: Express + SQLite + LangChain + WebSocket
- `data/`: SQLite 数据库文件（运行后自动生成）

## 运行前准备

1. 复制环境变量模板

```powershell
Copy-Item backend/.env.example backend/.env
```

2. 编辑 `backend/.env`

- `OPENAI_API_KEY`: 可选；不填会走本地回退逻辑（仍可体验流程）
- `OPENAI_MODEL`: 可选；填写你网关支持的模型名
- `OPENAI_BASE_URL`: 可选；OpenAI 兼容网关地址（例如 `https://api.xxx.com/v1`）
- `TAVILY_API_KEY`: 可选；不填会使用 mock 线索
- `DATABASE_PATH`: 可选；SQLite 文件完整路径，优先级高于 `DATA_DIR`
- `DATA_DIR`: 可选；SQLite 所在目录，默认是项目根目录 `data/`
- `AUTO_CASE_SCORE_THRESHOLD`: 自动立案分数阈值（默认 `70`）
- `AUTO_CASE_MIN_SOURCES`: 自动立案来源阈值（默认 `3`）
- `AUTO_CASE_DEFAULT_LEVEL`: 自动立案默认级别（`S/A/B/C`）
- `AUTO_CASE_AUTO_START`: 自动立案后是否自动启动调查（默认 `true`）

## 本地启动（Windows PowerShell）

### 1) 启动后端

```powershell
Set-Location backend
npm install
npm run dev
```

后端地址：`http://localhost:3000`

WebSocket 进度地址：
- `ws://localhost:3000/ws/cases?caseId=<案件ID>`

### 2) 启动前端

```powershell
Set-Location frontend
npm install
npm run dev
```

前端地址：`http://localhost:5173`

前端可选环境变量（如后端不在本机 3000 端口）：
- `VITE_API_BASE=http://127.0.0.1:3000/api`
- `VITE_WS_HOST=127.0.0.1:3000`
- 或 `VITE_WS_BASE=ws://127.0.0.1:3000/ws/cases`

## Docker 启动

```powershell
docker-compose up -d --build
```

## 部署方案（推荐：Vercel + Railway）

### 前端部署到 Vercel

- 在 Vercel 导入 GitHub 仓库
- Root Directory 选择：`frontend`
- Framework Preset：Vite
- Build Command：`npm run build`
- Output Directory：`dist`

前端环境变量：

- `VITE_API_BASE=https://你的-railway-域名/api`

如需单独配置 WebSocket，也可额外设置：

- `VITE_WS_HOST=你的-railway-域名`
- 或 `VITE_WS_BASE=wss://你的-railway-域名/ws/cases`

### 后端部署到 Railway

- 在 Railway 导入同一个 GitHub 仓库
- Root Directory 选择：`backend`
- Start Command：`npm start`

后端环境变量至少需要：

- `OPENAI_API_KEY`
- `OPENAI_MODEL`（可选）
- `OPENAI_BASE_URL`（可选）
- `TAVILY_API_KEY`
- `DATABASE_PATH=/data/detective.db`
- 或 `DATA_DIR=/data`
- `AUTO_CASE_SCORE_THRESHOLD`（可选）
- `AUTO_CASE_MIN_SOURCES`（可选）
- `AUTO_CASE_DEFAULT_LEVEL`（可选）
- `AUTO_CASE_AUTO_START`（可选）

### Railway Volume 配置

Railway 后端建议挂一个持久化 Volume，例如挂载到：

- `/data`

然后把数据库路径配置为：

- `DATABASE_PATH=/data/detective.db`

这样服务重启或重新部署后，SQLite 数据不会丢。

### 上线验证清单

部署完成后建议至少验证这些接口和页面：

- `GET /health`
- 首页案件列表
- 热点发现
- 待确认案件
- 进入调查
- 报告页
- WebSocket 进度推送

## 主要 API

- `POST /api/cases` 创建案件（支持 `method/seedClues/intakeMeta`）
- `GET /api/cases` 查询案件列表（支持 `archived/status/search` 筛选）
- `GET /api/cases/:id` 查询案件详情（含线索/日志/最新进度）
- `PATCH /api/cases/:id/archive` 归档/取消归档
- `DELETE /api/cases/:id` 永久删除案件（会级联删除线索/日志/报告）
- `POST /api/cases/:id/investigate` 启动调查（支持 body 传 `templateType`）
- `GET /api/cases/:id/report` 获取报告
- `GET /api/cases/:id/reasoning-graph` 获取推理图谱数据（节点/边）
- `GET /api/cases/:id/export/markdown` 导出 Markdown 报告
- `POST /api/cases/manual/keyword/search` 手动立案-关键词搜索预分析
- `POST /api/cases/manual/description/suggest` 手动立案-事件描述建议
- `POST /api/cases/manual/url/analyze` 手动立案-URL解析预分析
- `GET /api/cases/auto/rules` 查看自动立案规则
- `PATCH /api/cases/auto/rules` 更新自动立案规则
- `POST /api/cases/auto/intake` 推送自动立案信号
- `POST /api/cases/auto/discover` 发现热点并生成待确认案件
- `GET /api/cases/pending-review` 获取待确认案件
- `PATCH /api/cases/:id/review` 审核待确认案件

### 自动立案信号示例

```json
{
  "title": "DeepSeek 调用量异常增长",
  "description": "24小时讨论量显著提升",
  "keywords": ["DeepSeek", "API", "调用量"],
  "score": 82,
  "sources": ["news", "x", "reddit"],
  "timeRange": { "start": "2026-03-21", "end": "2026-03-28" }
}
```

## 当前实现说明

- 已实现：案件管理、Agent 编排、报告生成、前后端联通
- 已实现：WebSocket 实时进度推送 + 前端进度条
- 已实现：自动立案规则引擎与可视化管理页
- 已实现：手动立案三方式预分析（关键词/描述/URL）
- 已实现：热点发现、待确认案件、人工确认后再调查
- 已实现：推理链图谱可视化（节点/边）与列表兜底
- 已实现：报告导出（Markdown 下载 + 浏览器打印为 PDF）
- 已实现：案件归档与筛选
- 已实现：案件永久删除
- 已实现容错：LLM JSON 解析失败时自动回退
- 待扩展：更丰富图谱布局、更多自动立案数据源

## 报告模板

- 默认模板：`default`
- 自定义模板：`custom`
- 模板文件：`backend/src/config/reportTemplate.js`、`backend/src/config/customTemplate.js`
- 模板引擎：`backend/src/utils/templateEngine.js`
- 启动调查支持：`POST /api/cases/:id/investigate` body 可传 `{ templateType: 'default' | 'custom' }`
