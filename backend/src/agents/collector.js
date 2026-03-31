import { TavilySearchResults } from '@langchain/community/tools/tavily_search';
import { parseJsonFromText } from '../utils/json.js';
import { expandKeywords } from '../utils/keywordExpansion.js';
import { scoreClueQuality } from '../utils/clueScoring.js';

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

function buildQueries(keyword, timeRange, collectorRole = 'general', queryVariants = 2) {
  const dateHint = buildDateHint(timeRange);
  const expansion = expandKeywords({ seedKeywords: [keyword], title: keyword, description: keyword });
  const aliasText = expansion.aliases.slice(0, 2).join(' ');
  const versionText = expansion.versionTerms.slice(0, 2).join(' ');
  const companyText = expansion.companyTerms.slice(0, 2).join(' ');
  const excludeText = expansion.excludeTerms.slice(0, 3).map((term) => `-${term}`).join(' ');
  const querySets = {
    official: [
      `${keyword} ${companyText} ${versionText} ${dateHint} 官方公告 官方文档 官方博客 ${excludeText}`.trim(),
      `${keyword} ${aliasText} ${companyText} official announcement docs release notes ${excludeText}`.trim()
    ],
    public: [
      `${keyword} ${companyText} ${versionText} ${dateHint} 新闻 报道 媒体 ${excludeText}`.trim(),
      `${keyword} ${aliasText} ${companyText} latest news coverage ${excludeText}`.trim()
    ],
    community: [
      `${keyword} ${aliasText} ${dateHint} 社区反馈 Reddit X Hacker News ${excludeText}`.trim(),
      `${keyword} ${aliasText} discussion reddit x hacker news ${excludeText}`.trim()
    ],
    benchmark: [
      `${keyword} ${versionText} ${dateHint} benchmark review comparison ${excludeText}`.trim(),
      `${keyword} ${aliasText} 评测 对比 性能 ${excludeText}`.trim()
    ]
  };

  let intents = ['official', 'public', 'community', 'benchmark'];

  if (collectorRole === 'official') {
    intents = ['official', 'benchmark'];
  } else if (collectorRole === 'public') {
    intents = ['public', 'community'];
  }

  return intents.flatMap((intent) =>
    querySets[intent].slice(0, queryVariants).map((query) => ({
      intent,
      query,
      keywordContext: expansion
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

function dedupeClues(clues) {
  const keyToClue = new Map();

  for (const clue of clues) {
    const key = clueKey(clue);
    const existing = keyToClue.get(key);

    if (!existing || (clue.score ?? 0) > (existing.score ?? 0)) {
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
    score: 0,
    scoreBreakdown: null,
    matchedTerms: []
  };
}

function buildDuplicateState(clues) {
  const duplicateCountByKey = {};

  for (const clue of clues || []) {
    const key = clueKey(clue);
    duplicateCountByKey[key] = (duplicateCountByKey[key] || 0) + 1;
  }

  return { duplicateCountByKey };
}

export class CollectorAgent {
  constructor(llm, name, options = {}) {
    this.llm = llm;
    this.name = name;
    this.role = options.role || 'general';
    this.maxResults = clampNumber(options.maxResults, 4, 12, 8);
    this.perKeywordLimit = clampNumber(options.perKeywordLimit, 1, 12, 8);
    this.queryVariants = clampNumber(options.queryVariants, 1, 2, 2);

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
          score: 30,
          scoreBreakdown: {
            sourceCredibility: 35,
            keywordRelevance: 60,
            freshness: 50,
            traceability: 0,
            duplicationPenalty: 0,
            finalScore: 30
          },
          matchedTerms: [normalizedKeyword]
        });
        continue;
      }

      const keywordCandidates = [];
      const queryPlans = buildQueries(normalizedKeyword, timeRange, this.role, this.queryVariants);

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
                intent: queryPlan.intent,
                keywordContext: queryPlan.keywordContext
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
            score: 10,
            scoreBreakdown: {
              sourceCredibility: 20,
              keywordRelevance: 20,
              freshness: 0,
              traceability: 0,
              duplicationPenalty: 0,
              finalScore: 10
            },
            matchedTerms: [normalizedKeyword]
          });
          continue;
        }

        const duplicationState = buildDuplicateState(keywordCandidates);
        for (const clue of keywordCandidates) {
          const keywordContext = expandKeywords({
            seedKeywords: [normalizedKeyword],
            title: clue.title,
            description: `${clue.snippet} ${clue.content}`,
            sourceUrl: clue.url
          });
          const scoring = scoreClueQuality(clue, keywordContext, timeRange, duplicationState);
          clue.score = scoring.finalScore;
          clue.scoreBreakdown = scoring;
          clue.matchedTerms = scoring.matchedTerms;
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
          scoreBreakdown: null,
          matchedTerms: [],
          error: String(error?.message ?? error)
        });
      }
    }

    return dedupeClues(allClues).sort(compareClues);
  }
}


