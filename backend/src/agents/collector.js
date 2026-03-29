import { TavilySearchResults } from '@langchain/community/tools/tavily_search';
import { parseJsonFromText } from '../utils/json.js';

const TRACKING_QUERY_PARAMS = new Set([
  'fbclid',
  'gclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'ref',
  'spm'
]);

function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, numeric));
}

function normalizeSearchResult(raw) {
  if (!raw) {
    return [];
  }

  if (Array.isArray(raw)) {
    return raw;
  }

  if (typeof raw === 'string') {
    const parsed = parseJsonFromText(raw, []);
    if (Array.isArray(parsed)) {
      return parsed;
    }

    if (Array.isArray(parsed?.results)) {
      return parsed.results;
    }

    return [];
  }

  if (Array.isArray(raw.results)) {
    return raw.results;
  }

  if (Array.isArray(raw.data)) {
    return raw.data;
  }

  return [];
}

function buildDateHint(timeRange) {
  const start = timeRange?.start || '';
  const end = timeRange?.end || '';

  if (start && end) {
    return `在 ${start} 到 ${end} 期间`;
  }

  if (start) {
    return `自 ${start} 以来`;
  }

  if (end) {
    return `截至 ${end}`;
  }

  return '最近';
}

function buildQueries(keyword, timeRange, collectorRole = 'general') {
  const dateHint = buildDateHint(timeRange);
  const querySets = {
    official: [
      `${keyword} ${dateHint} 官方公告 官方文档 官方博客`,
      `${keyword} official announcement docs release notes`
    ],
    public: [
      `${keyword} ${dateHint} 新闻 报道 媒体`,
      `${keyword} latest news coverage`
    ],
    community: [
      `${keyword} ${dateHint} 社区反馈 Reddit X Hacker News`,
      `${keyword} discussion reddit x hacker news`
    ],
    benchmark: [
      `${keyword} ${dateHint} benchmark review comparison`,
      `${keyword} 评测 对比 性能`
    ]
  };

  let intents = ['official', 'public', 'community', 'benchmark'];

  if (collectorRole === 'official') {
    intents = ['official', 'benchmark'];
  } else if (collectorRole === 'public') {
    intents = ['public', 'community'];
  }

  return intents.flatMap((intent) =>
    querySets[intent].map((query) => ({
      intent,
      query
    }))
  );
}

function normalizeSnippet(text, maxLength = 160) {
  const normalized = String(text || '').replace(/\s+/g, ' ').trim();

  if (!normalized) {
    return '';
  }

  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength - 1)}…`;
}

function normalizeUrl(rawUrl) {
  const fallback = String(rawUrl || '').trim();
  if (!fallback) {
    return '';
  }

  try {
    const url = new URL(fallback);

    for (const key of [...url.searchParams.keys()]) {
      const normalizedKey = String(key || '').toLowerCase();
      if (normalizedKey.startsWith('utm_') || TRACKING_QUERY_PARAMS.has(normalizedKey)) {
        url.searchParams.delete(key);
      }
    }

    url.hash = '';
    return url.toString();
  } catch {
    return fallback;
  }
}

function deriveDomain(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

function detectSourceType(url = '', source = '') {
  const text = `${url} ${source}`.toLowerCase();

  if (/openai\.com|anthropic\.com|google\.com|docs\.|developer\.|api\.|github\.com/.test(text)) {
    return 'official';
  }

  if (/reddit\.com|x\.com|twitter\.com|news\.ycombinator\.com|weibo\.com|zhihu\.com/.test(text)) {
    return 'community';
  }

  if (/techcrunch\.com|theverge\.com|reuters\.com|36kr\.com|bloomberg\.com|wsj\.com/.test(text)) {
    return 'media';
  }

  if (/benchmark|leaderboard|huggingface\.co/.test(text)) {
    return 'benchmark';
  }

  return 'unknown';
}

function inferSourceType(intent, detectedType) {
  if (detectedType !== 'unknown') {
    return detectedType;
  }

  if (intent === 'official') {
    return 'official';
  }

  if (intent === 'public') {
    return 'media';
  }

  if (intent === 'community') {
    return 'community';
  }

  if (intent === 'benchmark') {
    return 'benchmark';
  }

  return 'unknown';
}

function extractPublishedAt(result) {
  const candidates = [
    result?.publishedAt,
    result?.published_at,
    result?.publishedDate,
    result?.published_date,
    result?.date,
    result?.createdAt,
    result?.created_at
  ];

  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    const timestamp = Date.parse(String(candidate));
    if (!Number.isFinite(timestamp)) {
      continue;
    }

    return new Date(timestamp).toISOString();
  }

  return '';
}

function clueKey(clue) {
  const normalizedUrl = normalizeUrl(clue.url || '');
  const title = normalizeSnippet(clue.title || '', 80).toLowerCase();
  const snippet = normalizeSnippet(clue.snippet || clue.content || '', 160).toLowerCase();

  if (normalizedUrl) {
    return `${normalizedUrl}::${title || snippet}`;
  }

  return `${clue.domain || ''}::${title}::${snippet.slice(0, 120)}`;
}

function scoreClue(clue, keyword, timeRange) {
  let score = 0;
  const title = String(clue.title || '').toLowerCase();
  const snippet = String(clue.snippet || '').toLowerCase();
  const content = String(clue.content || '').toLowerCase();
  const text = `${title} ${snippet} ${content}`;
  const keywordText = String(keyword || '').toLowerCase().trim();
  const keywordTokens = keywordText.split(/[\s,，。！？；;、|/\\:\-]+/).filter(Boolean);

  if (clue.url) score += 10;

  if (clue.sourceType === 'official') score += 25;
  else if (clue.sourceType === 'media') score += 12;
  else if (clue.sourceType === 'benchmark') score += 10;
  else if (clue.sourceType === 'community') score += 6;

  if (keywordText && text.includes(keywordText)) {
    score += 15;
  }

  let tokenHits = 0;
  for (const token of keywordTokens) {
    if (token.length >= 2 && text.includes(token)) {
      tokenHits += 1;
    }
  }
  score += Math.min(9, tokenHits * 3);

  if ((clue.title || '').length >= 12) score += 5;
  if ((clue.snippet || '').length >= 80) score += 8;
  if ((clue.content || '').length >= 120) score += 4;

  const publishedAt = Date.parse(clue.publishedAt || '');
  const startAt = Date.parse(timeRange?.start || '');
  const endAt = Date.parse(timeRange?.end || '');
  if (Number.isFinite(publishedAt) && Number.isFinite(startAt) && Number.isFinite(endAt)) {
    if (publishedAt >= startAt && publishedAt <= endAt + 24 * 60 * 60 * 1000) {
      score += 10;
    }
  }

  if (/404|not found|subscribe|advertisement|sponsored|cookie/.test(text)) score -= 20;
  if ((clue.snippet || '').length < 20) score -= 6;

  return clampNumber(score, 0, 100, 0);
}

function dedupeClues(clues) {
  const keyToClue = new Map();

  for (const clue of clues) {
    const key = clueKey(clue);
    const existing = keyToClue.get(key);

    if (!existing) {
      keyToClue.set(key, clue);
      continue;
    }

    if ((clue.score ?? 0) > (existing.score ?? 0)) {
      keyToClue.set(key, clue);
    }
  }

  return [...keyToClue.values()];
}

function compareClues(a, b) {
  const scoreDiff = (b.score ?? 0) - (a.score ?? 0);
  if (scoreDiff !== 0) {
    return scoreDiff;
  }

  return (b.content || '').length - (a.content || '').length;
}

function toClue(result, context) {
  const title = normalizeSnippet(result?.title || '', 120);
  const snippet = normalizeSnippet(result?.content || result?.snippet || title, 220);
  const normalizedUrl = normalizeUrl(result?.url || result?.link || '');
  const domain = deriveDomain(normalizedUrl);
  const source = normalizeSnippet(result?.source || domain || result?.url || result?.title || 'unknown', 180);
  const detectedType = detectSourceType(normalizedUrl, source);
  const sourceType = inferSourceType(context.intent, detectedType);

  return {
    title,
    content: normalizeSnippet(result?.content || result?.snippet || title || `与 ${context.keyword} 相关的一条线索`, 600),
    snippet,
    source,
    url: normalizedUrl,
    domain,
    keyword: context.keyword,
    query: context.query,
    queryIntent: context.intent,
    sourceType,
    publishedAt: extractPublishedAt(result),
    score: 0
  };
}

export class CollectorAgent {
  constructor(llm, name, options = {}) {
    this.llm = llm;
    this.name = name;
    this.role = options.role || 'general';
    this.maxResults = clampNumber(options.maxResults, 4, 12, 8);
    this.perKeywordLimit = clampNumber(options.perKeywordLimit, 3, 12, 8);

    if (process.env.TAVILY_API_KEY) {
      this.searchTool = new TavilySearchResults({
        maxResults: this.maxResults,
        apiKey: process.env.TAVILY_API_KEY
      });
    } else {
      this.searchTool = null;
    }
  }

  async collect(keywords, timeRange) {
    if (!Array.isArray(keywords) || keywords.length === 0) {
      return [];
    }

    const allClues = [];

    for (const keyword of keywords) {
      const normalizedKeyword = String(keyword || '').trim();
      if (!normalizedKeyword) {
        continue;
      }

      if (!this.searchTool) {
        allClues.push({
          title: `${normalizedKeyword} 趋势线索`,
          content: `在 ${timeRange?.start} 至 ${timeRange?.end} 期间，关键词“${normalizedKeyword}”讨论量持续上升。`,
          snippet: `在 ${timeRange?.start} 至 ${timeRange?.end} 期间，关键词“${normalizedKeyword}”讨论量持续上升。`,
          source: `${this.name}-mock`,
          url: '',
          domain: '',
          keyword: normalizedKeyword,
          query: '',
          queryIntent: 'mock',
          sourceType: 'unknown',
          publishedAt: '',
          score: 30
        });
        continue;
      }

      const keywordCandidates = [];
      const queryPlans = buildQueries(normalizedKeyword, timeRange, this.role);

      try {
        for (const queryPlan of queryPlans) {
          let rawResults;

          try {
            rawResults = await this.searchTool.invoke({ query: queryPlan.query });
          } catch {
            rawResults = await this.searchTool.invoke(queryPlan.query);
          }

          const results = normalizeSearchResult(rawResults);
          for (const result of results) {
            keywordCandidates.push(
              toClue(result, {
                keyword: normalizedKeyword,
                query: queryPlan.query,
                intent: queryPlan.intent
              })
            );
          }
        }

        if (keywordCandidates.length === 0) {
          allClues.push({
            title: `${normalizedKeyword} 暂无有效公开线索`,
            content: `关键词“${normalizedKeyword}”未检索到足够公开线索，建议扩大时间窗口后重试。`,
            snippet: `关键词“${normalizedKeyword}”未检索到足够公开线索，建议扩大时间窗口后重试。`,
            source: `${this.name}-empty`,
            url: '',
            domain: '',
            keyword: normalizedKeyword,
            query: '',
            queryIntent: 'empty',
            sourceType: 'unknown',
            publishedAt: '',
            score: 10
          });
          continue;
        }

        for (const clue of keywordCandidates) {
          clue.score = scoreClue(clue, normalizedKeyword, timeRange);
        }

        const rankedKeywordClues = dedupeClues(keywordCandidates)
          .sort(compareClues)
          .slice(0, this.perKeywordLimit);

        allClues.push(...rankedKeywordClues);
      } catch (error) {
        allClues.push({
          title: `${normalizedKeyword} 抓取异常`,
          content: `${this.name} 在抓取“${normalizedKeyword}”时遇到错误，已记录并跳过。`,
          snippet: `${this.name} 在抓取“${normalizedKeyword}”时遇到错误，已记录并跳过。`,
          source: `${this.name}-error`,
          url: '',
          domain: '',
          keyword: normalizedKeyword,
          query: '',
          queryIntent: 'error',
          sourceType: 'unknown',
          publishedAt: '',
          score: 0,
          error: String(error?.message ?? error)
        });
      }
    }

    return dedupeClues(allClues).sort(compareClues);
  }
}
