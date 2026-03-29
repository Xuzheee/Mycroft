import cors from 'cors';
import dotenv from 'dotenv';
import express from 'express';
import http from 'node:http';
import { initDatabase } from './db/database.js';
import { createCasesRouter } from './routes/cases.js';
import { createProgressHub } from './utils/websocket.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/health', (req, res) => {
  res.json({ status: 'ok', time: new Date().toISOString() });
});

async function start() {
  await initDatabase();

  const server = http.createServer(app);
  const progressHub = createProgressHub(server);

  app.use('/api/cases', createCasesRouter({ progressHub }));

  app.use((err, req, res, next) => {
    console.error(err);
    res.status(500).json({ error: '服务器内部错误', details: String(err?.message ?? err) });
  });

  server.listen(PORT, () => {
    console.log(`AI Detective backend listening at http://localhost:${PORT}`);
    console.log(`WebSocket endpoint: ws://localhost:${PORT}/ws/cases?caseId=<id>`);
  });
}

start().catch((error) => {
  console.error('服务启动失败:', error);
  process.exit(1);
});
