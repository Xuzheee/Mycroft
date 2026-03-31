import { CollectorAgent } from '../agents/collector.js';
import { expandKeywords } from '../utils/keywordExpansion.js';


const AI_CORE_TERMS = [
  'openai', 'anthropic', 'claude', 'gpt', 'gemini', 'google ai', 'vertex ai',
  'deepseek', 'llama', 'qwen', 'kimi', 'moonshot', 'langchain', 'autogen',
  'agent', 'agents', 'mcp', '模型', '大模型', '智能体', '多智能体',
  '推理模型', 'foundation model', 'ai model'
];

const EXCLUDED_EVENT_TERMS = [
  '招聘', '校园', '招生', '学校', '教务', '课程', '培训', '开课', '考试', '成绩',
  '通知', '报名', '实习', '岗位', '公示', '详细信息', '使用方法', '商用授权',
  '教程', '教程合集', '早报', '速递', 'logo', 'gift', 'christmas', 'holiday',
  'cutting boards', 'datalearnerai'
];

const ACTION_TERMS = [
  '发布', '推出', '上线', '更新', '升级', '开源', 'announce', 'announcement',
  'release', 'launch', 'ship', 'update', 'upgrade', 'open source', 'security',
  'incident', 'benchmark', 'funding', 'partnership', 'preview', 'index', 'report', 'guide'
];

const GENERIC_TITLE_TERMS = [
  'official documentation', 'official docs', 'vertex ai', 'generative ai',
  'preview', 'model garden', 'release notes', 'documentation'
];

const GENERIC_KEYWORD_TERMS = new Set([
  'ai', '模型', '大模型', 'agent', 'agents', 'official', 'media', 'benchmark',
  'github', 'developer_forum'
]);

function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(min, Math.min(max, numeric));
}

function uniqueStrings(values) {
  const seen = new Set();
  const output = [];
  for (const rawValue of values || []) {
    const value = String(rawValue || '').replace(/\s+/g, ' ').trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    output.push(value);
  }
  return output;
}

function truncateText(value, max = 180) {
  const text = String(value || '').replace(/\s+/g, ' ').trim();
  if (!text) return '';
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

function buildTimeRange(windowHours = 24) {
  const end = new Date();
  const start = new Date(end.getTime() - windowHours * 60 * 60 * 1000);
  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    start: toDateString(start),
    end: toDateString(end)
  };
}

function defaultTopics() {
  return ['AI', '大模型', 'Agent'];
}

function defaultSourceTypes() {
  return ['official', 'media', 'benchmark', 'github', 'developer_forum'];
}

function buildSeedKeywords(topics) {
  const normalizedTopics = Array.isArray(topics) && topics.length > 0 ? topics : defaultTopics();
  const seeds = [];

  for (const topic of normalizedTopics) {
    const value = String(topic || '').trim().toLowerCase();
    if (value.includes('agent')) {
      seeds.push('OpenAI Agents SDK', 'Anthropic MCP', 'LangChain Agent');
      continue;
    }
    if (value.includes('大模型') || value.includes('model')) {
      seeds.push('GPT-4.1', 'Gemini 3.1 Pro', 'Claude 3.7 Sonnet', 'DeepSeek R1');
      continue;
    }
    seeds.push('OpenAI GPT', 'Anthropic Claude', 'Google Gemini');
  }

  return uniqueStrings(seeds).slice(0, 6);
}

function normalizeSourceGroup(clue) {
  const sourceType = String(clue?.sourceType || '').toLowerCase();
  const domain = String(clue?.domain || '').toLowerCase();

  if (domain.includes('github.com')) return 'github';
  if (/news\.ycombinator\.com|forum|discourse|community|discuss|reddit\.com/.test(domain)) return 'developer_forum';
  if (sourceType === 'official' || sourceType === 'media' || sourceType === 'benchmark') return sourceType;
  return sourceType || 'unknown';
}

function deriveCaseLevel(heatScore) {
  if (heatScore >= 90) return 'S';
  if (heatScore >= 75) return 'A';
  if (heatScore >= 55) return 'B';
  return 'C';
}

function summarizeClue(clue) {
  return {
    title: clue.title || '',
    source: clue.source || '',
    sourceType: normalizeSourceGroup(clue),
    url: clue.url || '',
    publishedAt: clue.publishedAt || null,
    score: clue.score ?? 0
  };
}

function cleanSummaryText(text = '') {
  return truncateText(
    String(text || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/^title:\s*/i, '')
      .replace(/[>#*`]+/g, ' ')
      .replace(/[_~]+/g, ' ')
      .replace(/[()\[\]{}]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    160
  );
}

function normalizeEventTitle(title = '') {
  return truncateText(
    String(title || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1 ')
      .replace(/^title:\s*/i, '')
      .replace(/\s+/g, ' ')
      .replace(/^[#【\[][^\]】]+[\]】]\s*/g, '')
      .replace(/\s*>\s*/g, ' ')
      .replace(/\s*\|\s*[^|]+$/g, '')
      .replace(/（[^）]{0,40}）详细信息/gi, '')
      .replace(/详细信息|使用方法|商用授权信息/gi, '')
      .trim(),
    96
  );
}

function detectAction(text = '') {
  const lower = String(text || '').toLowerCase();
  if (/index|insights|guide|paper|report|白皮书|报告|指南/.test(lower)) return 'report';
  if (/发布|推出|announce|announcement|release|launch|introduce|debut|preview/.test(lower)) return 'release';
  if (/更新|升级|上新|ship|update|upgrade/.test(lower)) return 'update';
  if (/开源|open source|open-source/.test(lower)) return 'open-source';
  if (/融资|funding|raise/.test(lower)) return 'funding';
  if (/合作|partnership|collaboration/.test(lower)) return 'partnership';
  if (/漏洞|事故|中断|outage|incident|security/.test(lower)) return 'incident';
  return 'topic';
}

function includesAny(text, dictionary) {
  const haystack = String(text || '').toLowerCase();
  return dictionary.some((term) => haystack.includes(String(term).toLowerCase()));
}

function titleLooksLikeReferencePage(title = '') {
  const lower = String(title || '').toLowerCase();
  return /(详细信息|使用方法|商用授权|logo|christmas|gift|教程|DataLearnerAI)/i.test(lower);
}

function titleLooksGeneric(title = '') {
  const lower = String(title || '').toLowerCase();
  return GENERIC_TITLE_TERMS.some((term) => lower.includes(term));
}

function isRelevantHotspotClue(clue) {
  const title = String(clue?.title || '').toLowerCase();
  const snippet = String(clue?.snippet || '').toLowerCase();
  const content = String(clue?.content || '').toLowerCase();
  const source = String(clue?.source || '').toLowerCase();
  const domain = String(clue?.domain || '').toLowerCase();
  const text = `${title} ${snippet} ${content} ${source} ${domain}`;
  const matchedTerms = Array.isArray(clue?.matchedTerms) ? clue.matchedTerms : [];
  const hasAICore = includesAny(text, AI_CORE_TERMS) || matchedTerms.length >= 2;
  const hasAction = includesAny(text, ACTION_TERMS);
  const hasExcluded = includesAny(text, EXCLUDED_EVENT_TERMS) || titleLooksLikeReferencePage(clue?.title || '');

  if (hasExcluded) return false;
  if (!hasAICore) return false;
  if (!hasAction && (clue?.scoreBreakdown?.keywordRelevance || 0) < 60) return false;
  return true;
}

function sourcePriority(clue) {
  const group = normalizeSourceGroup(clue);
  if (group === 'official') return 4;
  if (group === 'media') return 3;
  if (group === 'benchmark') return 2;
  if (group === 'github') return 2;
  if (group === 'developer_forum') return 1;
  return 0;
}

function buildEventKey(clue) {
  const title = normalizeEventTitle(clue?.title || clue?.content || '');
  const expansion = expandKeywords({
    seedKeywords: [clue?.keyword || ''],
    title,
    description: `${clue?.snippet || ''} ${clue?.content || ''}`,
    sourceUrl: clue?.url || ''
  });
  const coreTerms = uniqueStrings([
    ...expansion.companyTerms.slice(0, 1),
    ...expansion.aliases.slice(0, 2),
    ...expansion.versionTerms.slice(0, 1)
  ]).map((item) => item.toLowerCase());
  const action = detectAction(title || clue?.content || '');

  if (coreTerms.length > 0) {
    return `${coreTerms.join('|')}|${action}`;
  }

  return `${title.toLowerCase().split(/[\s,，。！？；;、]+/).slice(0, 6).join('|')}|${action}`;
}

function extractPrimaryProduct(expansion, title) {
  const candidates = uniqueStrings([
    ...(expansion.versionTerms || []),
    ...(expansion.aliases || []),
    normalizeEventTitle(title)
  ]);

  return candidates.find((item) => /gpt|gemini|claude|llama|qwen|deepseek|agent|mcp/i.test(item)) || candidates[0] || '';
}

function actionLabel(action) {
  if (action === 'release') return '发布';
  if (action === 'update') return '更新';
  if (action === 'open-source') return '开源';
  if (action === 'incident') return '发生事件';
  if (action === 'funding') return '融资';
  if (action === 'partnership') return '合作';
  if (action === 'report') return '发布';
  return '';
}

function cleanKeyword(keyword = '') {
  const value = String(keyword || '')
    .replace(/[()\[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\s*\.\s*/g, '.')
    .replace(/[|/\\]+/g, ' ')
    .trim();

  if (!value) return '';
  if (GENERIC_KEYWORD_TERMS.has(value.toLowerCase())) return '';
  if (/^\d{1,4}$/.test(value)) return '';
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(value)) return '';
  if (/^[\d.\-]+$/.test(value)) return '';
  if (value.length < 2) return '';
  return value;
}

function buildHotspotKeywords(expansion, items) {
  return uniqueStrings([
    ...expansion.allTerms,
    ...items.flatMap((item) => item.matchedTerms || [])
  ])
    .map((item) => cleanKeyword(item))
    .filter(Boolean)
    .slice(0, 8);
}

function titleNeedsExpansion(title = '', product = '') {
  const normalized = String(title || '').trim();
  if (!normalized) return true;
  if (titleLooksGeneric(normalized)) return true;
  if (product && normalized.toLowerCase() === product.toLowerCase()) return true;
  if (/^(gpt|gemini|claude|llama|qwen|deepseek)([\s.-].+)?$/i.test(normalized) && normalized.length <= 22) return true;
  return false;
}

function splitSummarySentences(text = '') {
  return cleanSummaryText(text)
    .split(/(?<=[。！？.!?])\s+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function isUsefulSummarySentence(sentence = '') {
  const value = String(sentence || '').trim();
  if (!value) return false;
  if (value.length < 18) return false;
  if (titleLooksLikeReferencePage(value)) return false;
  if (/^title[:：]/i.test(value)) return false;
  if (/^logo\b/i.test(value)) return false;
  if (/^\[.*\]$/.test(value)) return false;
  return true;
}

function pickSummaryText(items) {
  const ranked = [...items].sort((a, b) => {
    const priorityDiff = sourcePriority(b) - sourcePriority(a);
    if (priorityDiff !== 0) return priorityDiff;
    return (b.score ?? 0) - (a.score ?? 0);
  });

  for (const item of ranked) {
    const candidates = [
      ...splitSummarySentences(item?.snippet || ''),
      ...splitSummarySentences(item?.content || ''),
      cleanSummaryText(item?.title || '')
    ];
    const picked = candidates.find(isUsefulSummarySentence);
    if (picked) {
      return truncateText(picked, 120);
    }
  }

  return '';
}

function chooseRepresentativeClue(items) {
  return [...items].sort((a, b) => {
    const priorityDiff = sourcePriority(b) - sourcePriority(a);
    if (priorityDiff !== 0) return priorityDiff;
    const actionDiff = Number(includesAny(b.title || b.content, ACTION_TERMS)) - Number(includesAny(a.title || a.content, ACTION_TERMS));
    if (actionDiff !== 0) return actionDiff;
    const qualityDiff = Number(!titleLooksLikeReferencePage(b.title || '')) - Number(!titleLooksLikeReferencePage(a.title || ''));
    if (qualityDiff !== 0) return qualityDiff;
    return (b.score ?? 0) - (a.score ?? 0);
  })[0] || null;
}

function buildEventTitle(representative, items, windowHours) {
  const cleanedTitle = normalizeEventTitle(representative?.title || representative?.content || representative?.keyword || '未命名事件');
  const contextText = [cleanedTitle, representative?.snippet || '', representative?.content || '', ...items.map((item) => item.title || '')].join(' ');
  const expansion = expandKeywords({
    seedKeywords: [representative?.keyword || cleanedTitle],
    title: cleanedTitle,
    description: contextText,
    sourceUrl: representative?.url || ''
  });

  const company = expansion.companyTerms[0] || '';
  const product = extractPrimaryProduct(expansion, cleanedTitle);
  const action = actionLabel(detectAction(cleanedTitle || contextText));

  if (company && product && action && titleNeedsExpansion(cleanedTitle, product)) {
    return truncateText(`${company}${action}${product}`, 90);
  }

  if (cleanedTitle) {
    return cleanedTitle;
  }

  return `热点事件 ${windowHours}小时追踪`;
}

function buildHotspotFallbackDescription(title, representative, items, sourceCount, sourceTypes, windowHours) {
  const summary = pickSummaryText([representative, ...items.filter((item) => item !== representative)]);
  const sourceLabel = sourceTypes.join(' / ');
  const summaryPart = summary ? "核心信息：" + summary : "已汇总多条高可信线索，等待人工确认后进入正式调查。";
  return truncateText(
    `过去 ${windowHours} 小时内，围绕“${title}”的线索在 ${sourceLabel} 中集中出现，涉及 ${sourceCount} 个独立来源。${summaryPart}`,
    220
  );
}

function responseText(response) {
  return Array.isArray(response?.content)
    ? response.content
        .map((part) => {
          if (typeof part === 'string') return part;
          if (part?.text) return part.text;
          return '';
        })
        .join('\\n')
    : String(response?.content ?? '');
}

function sanitizeGeneratedDescription(text, fallback) {
  const cleaned = truncateText(
    String(text || '')
      .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
      .replace(/\[([^\]]+)\]\(([^)]+)\)/g, ' ')
      .replace(/https?:\/\/\S+/g, ' ')
      .replace(/[>#*]+/g, ' ')
      .replace(/[_~]+/g, ' ')
      .replace(/[()\[\]{}]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim(),
    240
  );

  if (!cleaned || cleaned.length < 24) {
    return fallback;
  }

  return cleaned;
}

async function buildHotspotDescription(llm, title, representative, items, sourceCount, sourceTypes, windowHours) {
  const fallback = buildHotspotFallbackDescription(title, representative, items, sourceCount, sourceTypes, windowHours);
  if (!llm) {
    return fallback;
  }

  const references = items.slice(0, 3).map((item, index) => {
    const summary = cleanSummaryText(item?.snippet || item?.content || item?.title || '');
    return (index + 1) + '. 标题: ' + normalizeEventTitle(item?.title || '') + '\n来源类型: ' + normalizeSourceGroup(item) + '\n来源: ' + (item?.source || '') + '\n摘要: ' + summary;
  }).join('\n\n');

  const prompt = [
    '你是 AI 情报案件摘要助手。请基于给定事件与线索，写一段更详细但仍然克制的中文案件描述，用于待确认案件卡片。',
    '',
    '要求：',
    '1. 只输出一段中文，不要 Markdown，不要项目符号。',
    '2. 说明发生了什么。',
    '3. 说明为什么值得进一步调查。',
    '4. 可以提到来源类型和来源数量，但不要编造细节。',
    '5. 控制在 80 到 160 字之间。',
    '',
    '事件标题: ' + title,
    '时间窗口: 过去 ' + windowHours + ' 小时',
    '来源类型: ' + sourceTypes.join(' / '),
    '独立来源数: ' + sourceCount,
    '代表线索:\n' + references
  ].join('\n');
  try {
    const response = await llm.invoke(prompt);
    return sanitizeGeneratedDescription(responseText(response), fallback);
  } catch {
    return fallback;
  }
}

function buildDiscoveryMeta(hotspot, filters) {
  return {
    topic: hotspot.topic,
    eventKey: hotspot.eventKey,
    heatScore: hotspot.heatScore,
    credibilityScore: hotspot.credibilityScore,
    sourceCount: hotspot.sourceCount,
    sourceTypes: hotspot.sourceTypes,
    keywords: hotspot.keywords,
    timeRange: hotspot.timeRange,
    filters,
    sampleSources: hotspot.sampleSources,
    createdAt: new Date().toISOString()
  };
}

function buildCandidateQueries(clues, limit = 3) {
  return uniqueStrings(
    [...clues]
      .filter(isRelevantHotspotClue)
      .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
      .slice(0, limit)
      .map((clue) => normalizeEventTitle(clue.title || clue.content || clue.keyword || ''))
      .filter((title) => title && !titleLooksLikeReferencePage(title))
  ).slice(0, limit);
}

function groupByEvent(clues) {
  const grouped = new Map();
  for (const clue of clues) {
    if (!isRelevantHotspotClue(clue)) continue;
    const eventKey = buildEventKey(clue);
    if (!grouped.has(eventKey)) grouped.set(eventKey, []);
    grouped.get(eventKey).push(clue);
  }
  return grouped;
}

export class HotDiscoveryEngine {
  constructor(llm) {
    this.llm = llm;
    this.officialCollector = new CollectorAgent(llm, 'hot-discovery-official', {
      role: 'official',
      perKeywordLimit: 2,
      maxResults: 4,
      queryVariants: 1
    });
    this.publicCollector = new CollectorAgent(llm, 'hot-discovery-public', {
      role: 'public',
      perKeywordLimit: 3,
      maxResults: 4,
      queryVariants: 1
    });
    this.deepCollector = new CollectorAgent(llm, 'hot-discovery-deep', {
      role: 'general',
      perKeywordLimit: 2,
      maxResults: 4,
      queryVariants: 1
    });
  }

  async discover(options = {}) {
    const windowHours = clampNumber(options.windowHours ?? options.window, 6, 72, 24);
    const topics = Array.isArray(options.topics) && options.topics.length > 0 ? options.topics : defaultTopics();
    const sourceTypes = Array.isArray(options.sourceTypes) && options.sourceTypes.length > 0 ? options.sourceTypes : defaultSourceTypes();
    const minHeatScore = clampNumber(options.minHeatScore, 0, 100, 70);
    const minSourceCount = clampNumber(options.minSourceCount, 1, 20, 3);
    const limit = clampNumber(options.limit, 1, 20, 10);

    const timeRange = buildTimeRange(windowHours);
    const seedKeywords = buildSeedKeywords(topics);

    const [officialClues, publicClues] = await Promise.all([
      this.officialCollector.collect(seedKeywords, timeRange),
      this.publicCollector.collect(seedKeywords, timeRange)
    ]);

    const firstPassClues = [...officialClues, ...publicClues].filter(isRelevantHotspotClue);
    const candidateQueries = buildCandidateQueries(firstPassClues, 3);
    const deepClues = candidateQueries.length > 0 ? await this.deepCollector.collect(candidateQueries, timeRange) : [];

    const allowedSourceTypes = new Set(sourceTypes.map((item) => String(item || '').toLowerCase()));
    const allClues = [...firstPassClues, ...deepClues]
      .filter(isRelevantHotspotClue)
      .filter((clue) => allowedSourceTypes.has(normalizeSourceGroup(clue)));

    const grouped = groupByEvent(allClues);
    const hotspots = [];

    for (const [eventKey, items] of grouped.entries()) {
      const domains = new Set(items.map((item) => item.domain || item.source || '').filter(Boolean));
      const normalizedSourceTypes = uniqueStrings(items.map((item) => normalizeSourceGroup(item)));
      const avgScore = items.length > 0 ? Math.round(items.reduce((sum, item) => sum + Number(item.score || 0), 0) / items.length) : 0;
      const credibilityScore = items.length > 0 ? Math.round(items.reduce((sum, item) => sum + Number(item.scoreBreakdown?.sourceCredibility || 0), 0) / items.length) : 0;
      const diversityBonus = Math.min(18, domains.size * 4 + normalizedSourceTypes.length * 3);
      const heatScore = clampNumber(Math.round(avgScore * 0.75 + diversityBonus), 0, 100, avgScore);

      if (heatScore < minHeatScore || domains.size < minSourceCount) continue;

      const topItems = [...items].sort((a, b) => (b.score ?? 0) - (a.score ?? 0)).slice(0, 4);
      const representative = chooseRepresentativeClue(topItems);
      const title = buildEventTitle(representative, topItems, windowHours);
      const expansion = expandKeywords({
        seedKeywords: [representative?.keyword || title],
        title,
        description: topItems.map((item) => item.snippet || item.content || item.title || '').join(' ')
      });

      hotspots.push({
        eventKey,
        topic: title,
        title,
        description: await buildHotspotDescription(this.llm, title, representative, topItems, domains.size, normalizedSourceTypes, windowHours),
        keywords: buildHotspotKeywords(expansion, topItems),
        heatScore,
        credibilityScore,
        sourceCount: domains.size,
        sourceTypes: normalizedSourceTypes,
        level: deriveCaseLevel(heatScore),
        timeRange,
        sampleSources: topItems.map(summarizeClue)
      });
    }

    return {
      filters: {
        windowHours,
        topics,
        sourceTypes,
        minHeatScore,
        minSourceCount,
        limit
      },
      hotspots: hotspots
        .sort((a, b) => b.heatScore - a.heatScore || b.sourceCount - a.sourceCount)
        .slice(0, limit)
        .map((hotspot) => ({
          ...hotspot,
          discoveryMeta: buildDiscoveryMeta(hotspot, {
            windowHours,
            topics,
            sourceTypes,
            minHeatScore,
            minSourceCount,
            limit
          })
        }))
    };
  }
}





