PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS cases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  intake_source TEXT NOT NULL DEFAULT 'manual',
  review_status TEXT NOT NULL DEFAULT 'approved',
  discovery_meta TEXT,
  level TEXT NOT NULL DEFAULT 'A' CHECK(level IN ('S', 'A', 'B', 'C')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued', 'investigating', 'completed', 'failed')),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  archived_at DATETIME,
  hype_score INTEGER DEFAULT 0,
  truth_level TEXT,
  keywords TEXT NOT NULL DEFAULT '[]',
  time_range_start DATE,
  time_range_end DATE
);

CREATE TABLE IF NOT EXISTS clues (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  title TEXT,
  content TEXT NOT NULL,
  snippet TEXT,
  source TEXT,
  url TEXT,
  domain TEXT,
  source_type TEXT,
  query_intent TEXT,
  published_at DATETIME,
  score INTEGER,
  source_score INTEGER,
  relevance_score INTEGER,
  freshness_score INTEGER,
  traceability_score INTEGER,
  duplicate_penalty INTEGER,
  matched_keywords TEXT,
  type TEXT CHECK(type IN ('key', 'support', 'background', 'noise')),
  credibility INTEGER CHECK(credibility BETWEEN 1 AND 5),
  relevance INTEGER CHECK(relevance BETWEEN 1 AND 5),
  keep_flag INTEGER CHECK(keep_flag IN (0, 1)),
  stance TEXT CHECK(stance IN ('support', 'neutral', 'contradict')),
  validation_reason TEXT,
  collector TEXT,
  validated_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
);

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

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS agent_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id INTEGER NOT NULL,
  agent_name TEXT NOT NULL,
  action TEXT NOT NULL,
  details TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(case_id) REFERENCES cases(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_cases_status ON cases(status);
CREATE INDEX IF NOT EXISTS idx_clues_case_id ON clues(case_id);
CREATE INDEX IF NOT EXISTS idx_reports_case_id ON reports(case_id);
CREATE INDEX IF NOT EXISTS idx_logs_case_id ON agent_logs(case_id);
