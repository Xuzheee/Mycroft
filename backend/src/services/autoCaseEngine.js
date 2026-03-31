function toNumber(value, fallback) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function toBoolean(value, fallback) {
  if (value === undefined || value === null || value === '') {
    return fallback;
  }

  const normalized = String(value).trim().toLowerCase();

  if (['1', 'true', 'yes', 'on'].includes(normalized)) {
    return true;
  }

  if (['0', 'false', 'no', 'off'].includes(normalized)) {
    return false;
  }

  return fallback;
}

function normalizeKeywords(raw) {
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }

  if (typeof raw === 'string') {
    return raw.split(/[，,\s]+/).map((item) => item.trim()).filter(Boolean);
  }

  return [];
}

function normalizeSources(raw) {
  if (!Array.isArray(raw)) {
    return 0;
  }

  return raw.filter(Boolean).length;
}

function defaultTimeRange() {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - 7);

  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10)
  };
}

function normalizeTimeRange(raw) {
  if (!raw || typeof raw !== 'object') {
    return defaultTimeRange();
  }

  const fallback = defaultTimeRange();
  return {
    start: raw.start || fallback.start,
    end: raw.end || fallback.end
  };
}

export class AutoCaseEngine {
  constructor(options = {}) {
    this.scoreThreshold = toNumber(options.scoreThreshold, 70);
    this.minSources = toNumber(options.minSources, 3);
    this.defaultLevel = ['S', 'A', 'B', 'C'].includes(options.defaultLevel) ? options.defaultLevel : 'A';
    this.autoStart = toBoolean(options.autoStart, true);
  }

  getRules() {
    return {
      scoreThreshold: this.scoreThreshold,
      minSources: this.minSources,
      defaultLevel: this.defaultLevel,
      autoStart: this.autoStart
    };
  }

  updateRules(partial = {}) {
    if (partial.scoreThreshold !== undefined) {
      this.scoreThreshold = Math.max(0, Math.min(100, toNumber(partial.scoreThreshold, this.scoreThreshold)));
    }

    if (partial.minSources !== undefined) {
      this.minSources = Math.max(1, toNumber(partial.minSources, this.minSources));
    }

    if (partial.defaultLevel !== undefined && ['S', 'A', 'B', 'C'].includes(partial.defaultLevel)) {
      this.defaultLevel = partial.defaultLevel;
    }

    if (partial.autoStart !== undefined) {
      this.autoStart = toBoolean(partial.autoStart, this.autoStart);
    }

    return this.getRules();
  }

  evaluate(signal) {
    const score = toNumber(signal?.score, 0);
    const sourcesCount = normalizeSources(signal?.sources);

    const reasons = [];

    if (score >= this.scoreThreshold) {
      reasons.push(`score(${score}) >= threshold(${this.scoreThreshold})`);
    }

    if (sourcesCount >= this.minSources) {
      reasons.push(`sources(${sourcesCount}) >= min(${this.minSources})`);
    }

    return {
      triggered: reasons.length > 0,
      score,
      sourcesCount,
      reasons
    };
  }

  async createFromSignal(db, signal) {
    const evaluation = this.evaluate(signal);

    if (!evaluation.triggered) {
      return {
        created: false,
        evaluation,
        reason: '未触发自动立案阈值'
      };
    }

    const title = String(signal?.title || signal?.event || '').trim() || '自动立案案件';
    const description = String(signal?.description || '').trim() || `自动立案触发条件：${evaluation.reasons.join('；')}`;

    const keywords = normalizeKeywords(signal?.keywords);
    if (keywords.length === 0) {
      keywords.push(...normalizeKeywords(title));
    }

    const timeRange = normalizeTimeRange(signal?.timeRange);
    const level = ['S', 'A', 'B', 'C'].includes(signal?.level) ? signal.level : this.defaultLevel;

    const result = await db.run(
      `INSERT INTO cases (title, description, intake_source, review_status, level, status, keywords, time_range_start, time_range_end)
       VALUES (?, ?, 'auto_signal', 'approved', ?, 'queued', ?, ?, ?)`,
      [title, description, level, JSON.stringify(keywords), timeRange.start, timeRange.end]
    );

    const caseId = result.lastID;

    return {
      created: true,
      caseId,
      evaluation,
      autoStart: this.autoStart,
      casePayload: {
        id: caseId,
        title,
        description,
        level,
        keywords,
        timeRange
      }
    };
  }
}

export function createAutoCaseEngineFromEnv() {
  return new AutoCaseEngine({
    scoreThreshold: process.env.AUTO_CASE_SCORE_THRESHOLD,
    minSources: process.env.AUTO_CASE_MIN_SOURCES,
    defaultLevel: process.env.AUTO_CASE_DEFAULT_LEVEL,
    autoStart: process.env.AUTO_CASE_AUTO_START
  });
}

