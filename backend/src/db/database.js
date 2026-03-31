import fs from 'node:fs';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { open } from 'sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db = null;

async function ensureCaseColumns(database) {
  const columns = await database.all('PRAGMA table_info(cases)');
  const columnNames = new Set(columns.map((column) => column.name));

  const additions = [
    ['archived_at', 'DATETIME'],
    ['intake_source', "TEXT NOT NULL DEFAULT 'manual'"],
    ['review_status', "TEXT NOT NULL DEFAULT 'approved'"],
    ['discovery_meta', 'TEXT']
  ];

  for (const [columnName, sqlType] of additions) {
    if (!columnNames.has(columnName)) {
      await database.exec(`ALTER TABLE cases ADD COLUMN ${columnName} ${sqlType};`);
    }
  }
}

async function ensureClueColumns(database) {
  const columns = await database.all('PRAGMA table_info(clues)');
  const columnNames = new Set(columns.map((column) => column.name));

  const additions = [
    ['title', 'TEXT'],
    ['snippet', 'TEXT'],
    ['domain', 'TEXT'],
    ['source_type', 'TEXT'],
    ['query_intent', 'TEXT'],
    ['published_at', 'DATETIME'],
    ['score', 'INTEGER'],
    ['source_score', 'INTEGER'],
    ['relevance_score', 'INTEGER'],
    ['freshness_score', 'INTEGER'],
    ['traceability_score', 'INTEGER'],
    ['duplicate_penalty', 'INTEGER'],
    ['matched_keywords', 'TEXT'],
    ['relevance', 'INTEGER'],
    ['keep_flag', 'INTEGER'],
    ['stance', 'TEXT'],
    ['validation_reason', 'TEXT'],
    ['collector', 'TEXT'],
    ['validated_at', 'DATETIME']
  ];

  for (const [columnName, sqlType] of additions) {
    if (!columnNames.has(columnName)) {
      await database.exec(`ALTER TABLE clues ADD COLUMN ${columnName} ${sqlType};`);
    }
  }
}

async function ensureIndexes(database) {
  await database.exec('CREATE INDEX IF NOT EXISTS idx_cases_archived_at ON cases(archived_at);');
  await database.exec('CREATE INDEX IF NOT EXISTS idx_cases_review_status ON cases(review_status);');
  await database.exec('CREATE INDEX IF NOT EXISTS idx_cases_intake_source ON cases(intake_source);');
  await database.exec('CREATE INDEX IF NOT EXISTS idx_clues_case_source_type ON clues(case_id, source_type);');
  await database.exec('CREATE INDEX IF NOT EXISTS idx_clues_case_keep_flag ON clues(case_id, keep_flag);');
}

function resolveDatabasePath() {
  const rootDir = path.resolve(__dirname, '../../..');
  const explicitPath = String(process.env.DATABASE_PATH || '').trim();
  const dataDirEnv = String(process.env.DATA_DIR || '').trim();
  const fallbackDataDir = path.join(rootDir, 'data');
  const dataDir = dataDirEnv ? path.resolve(dataDirEnv) : fallbackDataDir;

  if (explicitPath) {
    return path.resolve(explicitPath);
  }

  return path.join(dataDir, 'detective.db');
}

export async function initDatabase() {
  if (db) {
    return db;
  }

  const dbPath = resolveDatabasePath();
  const dataDir = path.dirname(dbPath);
  const schemaPath = path.join(__dirname, 'schema.sql');

  fs.mkdirSync(dataDir, { recursive: true });

  db = await open({
    filename: dbPath,
    driver: sqlite3.Database
  });

  await db.exec('PRAGMA foreign_keys = ON;');

  const schema = fs.readFileSync(schemaPath, 'utf8');
  await db.exec(schema);
  await ensureCaseColumns(db);
  await ensureClueColumns(db);
  await ensureIndexes(db);

  console.log(`SQLite database path: ${dbPath}`);

  return db;
}

export function getDatabase() {
  if (!db) {
    throw new Error('Database has not been initialized yet.');
  }

  return db;
}
