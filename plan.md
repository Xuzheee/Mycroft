🔍 AI侦探社 WebApp - Codex开发指南
项目概述
这是一个基于Multi-Agent的AI情报深度调查系统。用户可以手动或自动立案，系统通过多个AI Agent协作完成深度调查并生成详细报告。

技术栈
前端: React 18 + Vite + TailwindCSS + Zustand
后端: Node.js + Express + SQLite + LangChain.js
LLM: OpenAI GPT-4-turbo
部署: Docker
项目结构
ai-detective/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── CaseList.jsx
│   │   │   ├── CreateCase.jsx
│   │   │   ├── CaseDetail.jsx
│   │   │   ├── AgentStatus.jsx
│   │   │   └── ReportView.jsx
│   │   ├── store/
│   │   │   └── caseStore.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── package.json
│   └── vite.config.js
│
├── backend/
│   ├── src/
│   │   ├── agents/
│   │   │   ├── orchestrator.js
│   │   │   ├── chief.js
│   │   │   ├── collector.js
│   │   │   ├── analyst.js
│   │   │   ├── validator.js
│   │   │   └── reasoning.js
│   │   ├── routes/
│   │   │   └── cases.js
│   │   ├── db/
│   │   │   ├── database.js
│   │   │   └── schema.sql
│   │   ├── utils/
│   │   │   └── websocket.js
│   │   └── server.js
│   ├── package.json
│   └── .env.example
│
├── docker-compose.yml
├── .gitignore
└── README.md
开发步骤
步骤1: 初始化项目
# 创建项目根目录
mkdir ai-detective && cd ai-detective

# 初始化前端
npm create vite@latest frontend -- --template react
cd frontend
npm install
npm install tailwindcss zustand @tanstack/react-query axios
npx tailwindcss init

# 初始化后端
cd ../
mkdir backend && cd backend
npm init -y
npm install express sqlite3 langchain @langchain/openai @langchain/community ws dotenv cors
bash
步骤2: 后端开发
2.1 数据库设计 (backend/src/db/schema.sql)
-- 案件表
CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  level TEXT CHECK(level IN ('S', 'A', 'B', 'C')),
  status TEXT CHECK(status IN ('investigating', 'completed', 'failed')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  hype_score INTEGER DEFAULT 0,
  truth_level TEXT,
  keywords TEXT, -- JSON array
  time_range_start DATE,
  time_range_end DATE
);

-- 线索表
CREATE TABLE IF NOT EXISTS clues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  source TEXT,
  url TEXT,
  type TEXT CHECK(type IN ('key', 'support', 'background', 'noise')),
  credibility INTEGER CHECK(credibility BETWEEN 1 AND 5),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
);

-- 推理链表
CREATE TABLE IF NOT EXISTS reasoning_chain (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  from_node TEXT NOT NULL,
  to_node TEXT NOT NULL,
  relation TEXT CHECK(relation IN ('cause', 'effect', 'correlation')),
  certainty INTEGER CHECK(certainty BETWEEN 0 AND 100),
  evidence TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
);

-- 报告表
CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  content TEXT NOT NULL, -- JSON格式
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
);

-- Agent活动日志表
CREATE TABLE IF NOT EXISTS agent_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  agent_name TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
);
sql
2.2 数据库连接 (backend/src/db/database.js)
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db = null;

export async function initDatabase() {
  db = await open({
    filename: './data/detective.db',
    driver: sqlite3.Database
  });

  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await db.exec(schema);

  return db;
}

export function getDatabase() {
  if (!db) throw new Error('Database not initialized');
  return db;
}
javascript
2.3 Agent编排器 (backend/src/agents/orchestrator.js)
import { ChatOpenAI } from "@langchain/openai";
import { ChiefAgent } from './chief.js';
import { CollectorAgent } from './collector.js';
import { AnalystAgent } from './analyst.js';
import { ValidatorAgent } from './validator.js';
import { ReasoningAgent } from './reasoning.js';
import { getDatabase } from '../db/database.js';

export class AgentOrchestrator {
  constructor(apiKey) {
    this.llm = new ChatOpenAI({ 
      modelName: "gpt-4-turbo",
      temperature: 0.7,
      apiKey 
    });

    this.chief = new ChiefAgent(this.llm);
    this.collectors = [
      new CollectorAgent(this.llm, 'collector-1'),
      new CollectorAgent(this.llm, 'collector-2')
    ];
    this.analyst = new AnalystAgent(this.llm);
    this.validator = new ValidatorAgent(this.llm);
    this.reasoning = new ReasoningAgent(this.llm);
  }

  async investigate(caseId, caseData, progressCallback) {
    const db = getDatabase();
    
    try {
      // 1. 侦探长制定计划
      progressCallback({ stage: 'planning', progress: 10, message: '侦探长正在制定调查计划...' });
      const plan = await this.chief.createPlan(caseData);
      await this.logActivity(caseId, 'chief', 'plan_created', JSON.stringify(plan));

      // 2. 情报员并行收集
      progressCallback({ stage: 'collecting', progress: 30, message: '情报员正在收集信息...' });
      const cluesPromises = this.collectors.map(collector => 
        collector.collect(plan.keywords, plan.timeRange)
      );
      const cluesArrays = await Promise.all(cluesPromises);
      const allClues = cluesArrays.flat();
      
      // 保存线索
      for (const clue of allClues) {
        await db.run(
          'INSERT INTO clues (case_id, content, source, url, type, credibility) VALUES (?, ?, ?, ?, ?, ?)',
          [caseId, clue.content, clue.source, clue.url, 'support', 3]
        );
      }

      // 3. 验证员核查
      progressCallback({ stage: 'validating', progress: 50, message: '验证员正在核查信息...' });
      const verified = await this.validator.verify(allClues);
      await this.logActivity(caseId, 'validator', 'verification_complete', `Verified ${verified.length} clues`);

      // 4. 分析师分析
      progressCallback({ stage: 'analyzing', progress: 70, message: '分析师正在深度分析...' });
      const analysis = await this.analyst.analyze(verified, caseData);
      await this.logActivity(caseId, 'analyst', 'analysis_complete', JSON.stringify(analysis));

      // 5. 推理专家生成报告
      progressCallback({ stage: 'reporting', progress: 90, message: '推理专家正在生成报告...' });
      const report = await this.reasoning.generateReport(caseData, verified, analysis);
      
      // 保存报告
      await db.run(
        'INSERT INTO reports (case_id, content) VALUES (?, ?)',
        [caseId, JSON.stringify(report)]
      );

      // 更新案件状态
      await db.run(
        'UPDATE cases SET status = ?, completed_at = ?, hype_score = ?, truth_level = ? WHERE id = ?',
        ['completed', new Date().toISOString(), report.hypeScore, report.truthLevel, caseId]
      );

      progressCallback({ stage: 'completed', progress: 100, message: '调查完成！' });return report;
    } catch (error) {
      await db.run('UPDATE cases SET status = ? WHERE id = ?', ['failed', caseId]);
      throw error;
    }
  }

  async logActivity(caseId, agentName, action, details) {
    const db = getDatabase();
    await db.run(
      'INSERT INTO agent_logs (case_id, agent_name, action, details) VALUES (?, ?, ?, ?)',
      [caseId, agentName, action, details]
    );
  }
}

2.4 ChiefAgent (backend/src/agents/chief.js)
export class ChiefAgent {
  constructor(llm) {
    this.llm = llm;
  }

  async createPlan(caseData) {
    const prompt = `你是AI侦探社的侦探长。根据以下案件信息，制定调查计划：

案件标题: ${caseData.title}
案件描述: ${caseData.description}
时间范围: ${caseData.timeRange.start} 至 ${caseData.timeRange.end}

请输出JSON格式的调查计划：
{
  "keywords": ["关键词1", "关键词2", ...],
  "timeRange": { "start": "日期", "end": "日期" },
  "priority": "high/medium/low",
  "estimatedTime": "预计时间（小时）"
}`;

    const response = await this.llm.invoke(prompt);
    return JSON.parse(response.content);
  }
}
javascript
2.5 CollectorAgent (backend/src/agents/collector.js)
import { TavilySearchResults } from "@langchain/community/tools/tavily_search";

export class CollectorAgent {
  constructor(llm, name) {
    this.llm = llm;
    this.name = name;
    this.searchTool = new TavilySearchResults({ 
      maxResults: 5,
      apiKey: process.env.TAVILY_API_KEY 
    });
  }

  async collect(keywords, timeRange) {
    const clues = [];
    
    for (const keyword of keywords) {
      try {
        const results = await this.searchTool.invoke(keyword);
        
        for (const result of results) {
          clues.push({
            content: result.content,
            source: result.url,
            url: result.url,
            keyword: keyword
          });
        }
      } catch (error) {
        console.error(`${this.name} 搜索失败:`, error);
      }
    }
    
    return clues;
  }
}
javascript
2.6 ValidatorAgent (backend/src/agents/validator.js)
export class ValidatorAgent {
  constructor(llm) {
    this.llm = llm;
  }

  async verify(clues) {
    const prompt = `你是事实核查专家。评估以下信息的可信度（1-5星）：

${clues.map((c, i) => `${i+1}. ${c.content}\n来源: ${c.source}`).join('\n\n')}

输出JSON数组，每项包含：
{
  "index": 索引,
  "credibility": 1-5,
  "reason": "评估理由"
}`;

    const response = await this.llm.invoke(prompt);
    const validations = JSON.parse(response.content);
    
    return clues.map((clue, i) => ({
      ...clue,
      credibility: validations[i]?.credibility || 3,
      validationReason: validations[i]?.reason
    }));
  }
}
javascript
2.7 AnalystAgent (backend/src/agents/analyst.js)
export class AnalystAgent {
  constructor(llm) {
    this.llm = llm;
  }

  async analyze(clues, caseData) {
    const prompt = `你是数据分析专家。分析以下信息：

案件: ${caseData.title}
线索数量: ${clues.length}

线索内容:
${clues.map(c => `- ${c.content} (可信度: ${c.credibility}星)`).join('\n')}

请输出JSON格式分析：
{
  "keyFindings": ["关键发现1", "关键发现2"],
  "patterns": ["模式1", "模式2"],
  "hypeScore": 0-100,
  "truthLevel": "verified/partial/hype/unknown"
}`;

    const response = await this.llm.invoke(prompt);
    return JSON.parse(response.content);
  }
}

2.8 ReasoningAgent (backend/src/agents/reasoning.js)
export class ReasoningAgent {
  constructor(llm) {
    this.llm = llm;
  }

  async generateReport(caseData, clues, analysis) {
    const prompt = `你是推理专家。生成完整调查报告：

案件: ${caseData.title}
描述: ${caseData.description}

关键发现: ${analysis.keyFindings.join(', ')}
炒作指数: ${analysis.hypeScore}
真相等级: ${analysis.truthLevel}

线索总数: ${clues.length}

生成JSON格式报告，包含：
{
  "summary": "执行摘要（200字）",
  "background": "事件背景（300字）",
  "technicalAnalysis": "技术分析（400字）",
  "businessAnalysis": "商业分析（300字）",
  "truthAnalysis": "真相揭秘（300字）",
  "reasoning": "推理链（数组）",
  "impact": "影响分析（300字）",
  "conclusion": "结论（200字）",
  "hypeScore": 0-100,
  "truthLevel": "verified/partial/hype"
}`;

    const response = await this.llm.invoke(prompt);
    return JSON.parse(response.content);
  }
}
javascript
2.9 API路由 (backend/src/routes/cases.js)
import express from 'express';
import { getDatabase } from '../db/database.js';
import { AgentOrchestrator } from '../agents/orchestrator.js';

const router = express.Router();
const orchestrator = new AgentOrchestrator(process.env.OPENAI_API_KEY);

// 创建案件
router.post('/', async (req, res) => {
  const { title, description, keywords, timeRange } = req.body;
  const db = getDatabase();
  
  const result = await db.run(
    `INSERT INTO cases (title, description, keywords, time_range_start, time_range_end, status, level) 
     VALUES (?, ?, ?, ?, ?, 'investigating', 'A')`,
    [title, description, JSON.stringify(keywords), timeRange.start, timeRange.end]
  );
  
  res.json({ id: result.lastID, message: '案件已创建' });
});

// 获取案件列表
router.get('/', async (req, res) => {
  const db = getDatabase();
  const cases = await db.all('SELECT * FROM cases ORDER BY created_at DESC');
  res.json(cases);
});

// 获取案件详情
router.get('/:id', async (req, res) => {
  const db = getDatabase();
  const caseData = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  const clues = await db.all('SELECT * FROM clues WHERE case_id = ?', req.params.id);
  const logs = await db.all('SELECT * FROM agent_logs WHERE case_id = ? ORDER BY created_at', req.params.id);
  
  res.json({ ...caseData, clues, logs });
});

// 开始调查
router.post('/:id/investigate', async (req, res) => {
  const db = getDatabase();
  const caseData = await db.get('SELECT * FROM cases WHERE id = ?', req.params.id);
  
  if (!caseData) {
    return res.status(404).json({ error: '案件不存在' });
  }
  
  // 异步执行调查
  orchestrator.investigate(
    req.params.id,
    {
      ...caseData,
      keywords: JSON.parse(caseData.keywords),
      timeRange: { start: caseData.time_range_start, end: caseData.time_range_end }
    },
    (progress) => {
      // WebSocket推送进度（后续实现）
      console.log('Progress:', progress);
    }
  ).catch(err => console.error('调查失败:', err));
  
  res.json({ message: '调查已开始' });
});

// 获取报告
router.get('/:id/report', async (req, res) => {
  const db = getDatabase();
  const report = await db.get('SELECT * FROM reports WHERE case_id = ? ORDER BY created_at DESC LIMIT 1', req.params.id);
  
  if (!report) {
    return res.status(404).json({ error: '报告未生成' });
  }
  
  res.json(JSON.parse(report.content));
});

export default router;
javascript


2.10 服务器主文件 (backend/src/server.js)
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { initDatabase } from './db/database.js';
import casesRouter from './routes/cases.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// 路由
app.use('/api/cases', casesRouter);

// 健康检查
app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// 启动服务器
async function start() {
  await initDatabase();
  app.listen(PORT, () => {
    console.log(`🚀 Server running on http://localhost:${PORT}`);
  });
}

start();
javascript
2.11 环境变量 (backend/.env.example)
OPENAI_API_KEY=your_openai_api_key_here
TAVILY_API_KEY=your_tavily_api_key_here
PORT=3000
env
步骤3: 前端开发
3.1 状态管理 (frontend/src/store/caseStore.js)
import { create } from 'zustand';
import axios from 'axios';

const API_BASE = 'http://localhost:3000/api';

export const useCaseStore = create((set, get) => ({
  cases: [],
  currentCase: null,
  loading: false,
  
  // 获取案件列表
  fetchCases: async () => {
    set({ loading: true });
    const res = await axios.get(`${API_BASE}/cases`);
    set({ cases: res.data, loading: false });
  },
  
  // 创建案件
  createCase: async (data) => {
    const res = await axios.post(`${API_BASE}/cases`, data);
    await get().fetchCases();
    return res.data;
  },
  
  // 获取案件详情
  fetchCaseDetail: async (id) => {
    set({ loading: true });
    const res = await axios.get(`${API_BASE}/cases/${id}`);
    set({ currentCase: res.data, loading: false });
  },
  
  // 开始调查
  startInvestigation: async (id) => {
    await axios.post(`${API_BASE}/cases/${id}/investigate`);
  },
  
  // 获取报告
  fetchReport: async (id) => {
    const res = await axios.get(`${API_BASE}/cases/${id}/report`);
    return res.data;
  }
}));


3.2 创建案件组件 (frontend/src/components/CreateCase.jsx)
import { useState } from 'react';
import { useCaseStore } from '../store/caseStore';

export function CreateCase({ onClose }) {
  const [method, setMethod] = useState('keyword');
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    keywords: '',
    timeRange: 'past7days'
  });
  const createCase = useCaseStore(state => state.createCase);

  const handleSubmit = async () => {
    const keywords = formData.keywords.split(',').map(k => k.trim());
    const timeRange = getTimeRange(formData.timeRange);
    
    await createCase({
      title: formData.title,
      description: formData.description,
      keywords,
      timeRange
    });
    
    onClose();
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center">
      <div className="bg-white rounded-lg p-6 w-[600px]">
        <h2 className="text-2xl font-bold mb-4">📝 手动立案</h2>
        
        <div className="mb-4">
          <label className="block mb-2">立案方式</label>
          <select 
            value={method} 
            onChange={(e) => setMethod(e.target.value)}
            className="w-full border p-2 rounded"
          >
            <option value="keyword">关键词搜索</option>
            <option value="description">事件描述</option>
            <option value="url">URL导入</option>
          </select>
        </div>

        <input
          placeholder="案件标题"
          value={formData.title}
          onChange={(e) => setFormData({...formData, title: e.target.value})}
          className="w-full border p-2 rounded mb-4"
        />

        <textarea
          placeholder="案件描述"
          value={formData.description}
          onChange={(e) => setFormData({...formData, description: e.target.value})}
          className="w-full border p-2 rounded mb-4 h-24"
        />

        <input
          placeholder="关键词（逗号分隔）"
          value={formData.keywords}
          onChange={(e) => setFormData({...formData, keywords: e.target.value})}
          className="w-full border p-2 rounded mb-4"
        />

        <select 
          value={formData.timeRange}
          onChange={(e) => setFormData({...formData, timeRange: e.target.value})}
          className="w-full border p-2 rounded mb-4"
        >
          <option value="past7days">过去7天</option>
          <option value="past30days">过去30天</option></select>

        <div className="flex gap-2">
          <button 
            onClick={handleSubmit}
            className="flex-1 bg-blue-500 text-white p-2 rounded"
          >
            创建案件并开始调查
          </button>
          <button 
            onClick={onClose}
            className="px-4 border rounded"
          >
            取消
          </button>
        </div>
      </div>
    </div>
  );
}

function getTimeRange(range) {
  const end = new Date();
  const start = new Date();
  if (range === 'past7days') start.setDate(start.getDate() - 7);
  if (range === 'past30days') start.setDate(start.getDate() - 30);
  return { 
    start: start.toISOString().split('T')[0], 
    end: end.toISOString().split('T')[0] 
  };
}

3.3 案件列表组件 (frontend/src/components/CaseList.jsx)
import { useEffect } from 'react';
import { useCaseStore } from '../store/caseStore';

export function CaseList({ onSelectCase }) {
  const { cases, loading, fetchCases } = useCaseStore();

  useEffect(() => {
    fetchCases();
  }, []);

  if (loading) return <div>加载中...</div>;

  return (
    <div className="space-y-4">
      {cases.map(c => (
        <div 
          key={c.id}
          onClick={() => onSelectCase(c.id)}
          className="border rounded-lg p-4 cursor-pointer hover:bg-gray-50"
        >
          <div className="flex justify-between items-start">
            <div>
              <h3 className="font-bold text-lg">{c.title}</h3>
              <p className="text-gray-600 text-sm">{c.description}</p>
            </div>
            <span className={`px-2 py-1 rounded text-sm ${
              c.status === 'completed' ? 'bg-green-100' : 'bg-yellow-100'
            }`}>
              {c.status === 'investigating' ? '🔍 调查中' : '✅ 已完成'}
            </span>
          </div>
          <div className="mt-2 text-sm text-gray-500">
            创建时间: {new Date(c.created_at).toLocaleString()}
          </div>
        </div>
      ))}
    </div>
  );
}
javascript
3.4 案件详情组件 (frontend/src/components/CaseDetail.jsx)
import { useEffect, useState } from 'react';
import { useCaseStore } from '../store/caseStore';

export function CaseDetail({ caseId }) {
  const { currentCase, fetchCaseDetail, startInvestigation } = useCaseStore();
  const [report, setReport] = useState(null);

  useEffect(() => {
    fetchCaseDetail(caseId);
  }, [caseId]);

  const handleInvestigate = async () => {
    await startInvestigation(caseId);
    alert('调查已开始，请稍后查看报告');
  };

  if (!currentCase) return <div>加载中...</div>;

  return (
    <div className="p-6">
      <h1 className="text-3xl font-bold mb-4">{currentCase.title}</h1>
      
      <div className="bg-gray-100 p-4 rounded mb-4">
        <p><strong>状态:</strong> {currentCase.status}</p>
        <p><strong>级别:</strong> {currentCase.level}</p>
        <p><strong>创建时间:</strong> {new Date(currentCase.created_at).toLocaleString()}</p>
      </div>

      {currentCase.status === 'investigating' && (
        <button 
          onClick={handleInvestigate}
          className="bg-blue-500 text-white px-4 py-2 rounded mb-4"
        >
          开始调查
        </button>
      )}

      <h2 className="text-xl font-bold mb-2">Agent活动日志</h2>
      <div className="space-y-2">
        {currentCase.logs?.map(log => (
          <div key={log.id} className="border-l-4 border-blue-500 pl-4 py-2">
            <span className="font-bold">{log.agent_name}</span>: {log.action}
            <div className="text-sm text-gray-600">{new Date(log.created_at).toLocaleString()}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

好的！我会分段继续展示：

3.5 报告查看组件 (frontend/src/components/ReportView.jsx)
import { useEffect, useState } from 'react';
import { useCaseStore } from '../store/caseStore';

export function ReportView({ caseId }) {
  const [report, setReport] = useState(null);
  const fetchReport = useCaseStore(state => state.fetchReport);

  useEffect(() => {
    loadReport();
  }, [caseId]);

  const loadReport = async () => {
    try {
      const data = await fetchReport(caseId);
      setReport(data);
    } catch (err) {
      console.error('报告未生成');
    }
  };

  if (!report) return <div>报告生成中...</div>;

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h1 className="text-3xl font-bold mb-6">📋 调查报告</h1>
      
      {/* 执行摘要 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">一、执行摘要</h2>
        <p className="text-gray-700">{report.summary}</p><div className="mt-4 flex gap-4">
          <span className="px-3 py-1 bg-blue-100 rounded">
            炒作指数: {report.hypeScore}/100
          </span>
          <span className="px-3 py-1 bg-green-100 rounded">
            真相等级: {report.truthLevel}
          </span>
        </div>
      </section>

      {/* 事件背景 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">二、事件背景</h2>
        <p className="text-gray-700">{report.background}</p>
      </section>

      {/* 技术分析 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">三、技术分析</h2>
        <p className="text-gray-700">{report.technicalAnalysis}</p>
      </section>

      {/* 商业分析 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">四、商业分析</h2>
        <p className="text-gray-700">{report.businessAnalysis}</p>
      </section>

      {/* 真相揭秘 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">五、真相揭秘</h2>
        <p className="text-gray-700">{report.truthAnalysis}</p>
      </section>

      {/* 推理链 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">六、推理链</h2>
        <div className="space-y-2">
          {report.reasoning?.map((item, i) => (
            <div key={i} className="border-l-4 border-blue-500 pl-4 py-2">
              {item}
            </div>
          ))}
        </div>
      </section>

      {/* 影响分析 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">七、影响分析</h2>
        <p className="text-gray-700">{report.impact}</p>
      </section>

      {/* 结论 */}
      <section className="mb-8">
        <h2 className="text-2xl font-bold mb-3">八、结论</h2>
        <p className="text-gray-700">{report.conclusion}</p>
      </section>
    </div>
  );
}
javascript
3.6 主应用组件 (frontend/src/App.jsx)
import { useState } from 'react';
import { CaseList } from './components/CaseList';
import { CreateCase } from './components/CreateCase';
import { CaseDetail } from './components/CaseDetail';
import { ReportView } from './components/ReportView';

export default function App() {
  const [view, setView] = useState('list'); // list/detail/report
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-blue-600 text-white p-4">
        <div className="max-w-7xl mx-auto flex justify-between items-center">
          <h1 className="text-2xl font-bold">🔍 AI侦探社</h1>
          <button 
            onClick={() => setShowCreate(true)}
            className="bg-white text-blue-600 px-4 py-2 rounded"
          >
            + 手动立案
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto p-6">
        {view === 'list' && (
          <CaseList onSelectCase={(id) => {
            setSelectedCaseId(id);
            setView('detail');
          }} />
        )}
        
        {view === 'detail' && (
          <div>
            <button 
              onClick={() => setView('list')}
              className="mb-4 text-blue-600"
            >
              ← 返回列表
            </button>
            <CaseDetail caseId={selectedCaseId} />
            <button 
              onClick={() => setView('report')}
              className="mt-4 bg-green-500 text-white px-4 py-2 rounded"
            >
              查看报告
            </button>
          </div>
        )}
        
        {view === 'report' && (
          <div>
            <button 
              onClick={() => setView('detail')}
              className="mb-4 text-blue-600"
            >
              ← 返回详情
            </button>
            <ReportView caseId={selectedCaseId} />
          </div>
        )}
      </main>

      {showCreate && <CreateCase onClose={() => setShowCreate(false)} />}
    </div>
  );
}


3.7 Vite配置 (frontend/vite.config.js)
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true
      }
    }
  }
});
javascript
3.8 TailwindCSS配置 (frontend/tailwind.config.js)
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx}"
  ],
  theme: {
    extend: {}
  },
  plugins: []
};
javascript
3.9 前端入口 (frontend/src/main.jsx)
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
javascript
3.10 样式文件 (frontend/src/index.css)
@tailwind base;
@tailwind components;
@tailwind utilities;
css
步骤4: Docker部署
4.1 Docker Compose (docker-compose.yml)
version: '3.8'

services:
  backend:
    build: ./backend
    ports:
      - "3000:3000"
    environment:
      - OPENAI_API_KEY=${OPENAI_API_KEY}
      - TAVILY_API_KEY=${TAVILY_API_KEY}
    volumes:
      - ./data:/app/data
    restart: unless-stopped

  frontend:
    build: ./frontend
    ports:
      - "5173:5173"
    depends_on:
      - backend
    restart: unless-stopped


4.2 后端Dockerfile (backend/Dockerfile)
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

RUN mkdir -p /app/data

EXPOSE 3000

CMD ["node", "src/server.js"]
dockerfile
4.3 前端Dockerfile (frontend/Dockerfile)
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY . .

EXPOSE 5173

CMD ["npm", "run", "dev", "--", "--host"]
dockerfile
4.4 后端package.json (backend/package.json)
{
  "name": "ai-detective-backend",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "start": "node src/server.js",
    "dev": "node --watch src/server.js"
  },
  "dependencies": {
    "express": "^4.18.2",
    "cors": "^2.8.5",
    "sqlite3": "^5.1.6",
    "sqlite": "^5.0.1",
    "langchain": "^0.1.0",
    "@langchain/openai": "^0.0.19",
    "@langchain/community": "^0.0.20",
    "dotenv": "^16.3.1",
    "ws": "^8.14.2"
  }
}
json
4.5 前端package.json (frontend/package.json)
{
  "name": "ai-detective-frontend",
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "react": "^18.2.0",
    "react-dom": "^18.2.0",
    "zustand": "^4.4.7",
    "axios": "^1.6.2"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^4.2.1",
    "vite": "^5.0.8",
    "tailwindcss": "^3.4.0",
    "autoprefixer": "^10.4.16",
    "postcss": "^8.4.32"
  }
}

步骤5: 启动说明
5.1 README.md
# 🔍 AI侦探社 - Multi-Agent情报调查系统

## 快速开始

### 1. 环境准备

```bash
# 克隆项目
git clone <repo-url>
cd ai-detective

# 配置环境变量
cp backend/.env.example backend/.env
# 编辑 backend/.env，填入API密钥
markdown
2. 本地开发
后端启动:

cd backend
npm install
npm start
# 运行在 http://localhost:3000
bash
前端启动:

cd frontend
npm install
npm run dev
# 运行在 http://localhost:5173
bash
3. Docker部署
# 设置环境变量
export OPENAI_API_KEY=your_key
export TAVILY_API_KEY=your_key

# 启动服务
docker-compose up -d

# 查看日志
docker-compose logs -f
bash
使用流程
打开 http://localhost:5173
点击"手动立案"创建案件
填写案件信息（标题、描述、关键词）
选择时间范围（默认过去7天）
点击"创建案件并开始调查"
等待Agent完成调查（2-5分钟）
查看完整调查报告

.gitignore
# 依赖
node_modules/
package-lock.json

# 环境变量
.env

# 数据库
*.db
data/

# 构建产物
dist/
build/

# 日志
*.log

# IDE
.vscode/
.idea/
开发检查清单
## Codex开发检查清单

### 必须完成
- [ ] 后端数据库初始化正常
- [ ] 6个Agent都能正常工作
- [ ] API路由全部可用
- [ ] 前端能创建案件
- [ ] 调查流程能跑通
- [ ] 报告能正常生成和展示

### 可选优化
- [ ] WebSocket实时进度推送
- [ ] 错误处理和重试机制
- [ ] 加载状态优化
- [ ] 响应式设计优化

### 测试用例
案件标题: "GPT-5.4发布调查"
关键词: "GPT-5.4, OpenAI, 大模型"
时间范围: 过去7天
markdown
关键提示
给Codex的重要提示:

Agent实现要简洁 - 使用LangChain的invoke方法，不要过度复杂
数据库操作要安全 - 使用参数化查询防止SQL注入
错误处理要完善 - 每个async函数都要try-catch
API密钥要保护 - 不要硬编码，使用环境变量
前端状态要同步 - 调查开始后定期刷新状态