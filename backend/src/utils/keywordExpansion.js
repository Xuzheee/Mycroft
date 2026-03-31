const KNOWN_COMPANY_TERMS = [
  ['openai', ['OpenAI']],
  ['google', ['Google', 'Google AI']],
  ['gemini', ['Google', 'Google AI', 'Gemini']],
  ['vertex ai', ['Google', 'Google AI', 'Vertex AI']],
  ['anthropic', ['Anthropic']],
  ['claude', ['Anthropic', 'Claude']],
  ['meta', ['Meta']],
  ['llama', ['Meta', 'Llama']],
  ['microsoft', ['Microsoft']],
  ['copilot', ['Microsoft', 'Copilot']],
  ['amazon', ['Amazon', 'AWS']],
  ['aws', ['Amazon', 'AWS']],
  ['deepseek', ['DeepSeek']],
  ['qwen', ['Alibaba', 'Qwen']],
  ['alibaba', ['Alibaba']],
  ['moonshot', ['Moonshot AI', 'Kimi']],
  ['kimi', ['Moonshot AI', 'Kimi']]
];

const DEFAULT_EXCLUDE_TERMS = [
  '招聘',
  '岗位',
  '广告',
  '赞助',
  '培训',
  '课程',
  '教程',
  '教程合集',
  '代理',
  '分销'
];

function uniqueStrings(values) {
  const seen = new Set();
  const output = [];

  for (const rawValue of values || []) {
    const value = String(rawValue || '').replace(/\s+/g, ' ').trim();
    if (!value) {
      continue;
    }

    const key = value.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    output.push(value);
  }

  return output;
}

function splitBaseTerms(text) {
  return String(text || '')
    .split(/[\s,，。！？；;、|/\\()（）【】\[\]"'“”‘’]+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2);
}

export function normalizeKeywordInput(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

export function extractVersionTerms(text, max = 8) {
  const source = normalizeKeywordInput(text);
  if (!source) {
    return [];
  }

  const matches = [];
  const regex = /\b(?:v)?\d+(?:\.\d+){0,2}(?:\s?(?:pro|max|mini|flash|ultra|turbo|lite|plus|preview|thinking))?\b/gi;
  for (const match of source.matchAll(regex)) {
    const value = normalizeKeywordInput(match[0]);
    if (value) {
      matches.push(value);
    }
  }

  const compactRegex = /\b(?:gpt|gemini|claude|llama|qwen|kimi)\s*[- ]?\d+(?:\.\d+){0,2}(?:\s?(?:pro|max|mini|flash|ultra|turbo|lite|plus|preview|thinking))?\b/gi;
  for (const match of source.matchAll(compactRegex)) {
    const value = normalizeKeywordInput(match[0]);
    if (value) {
      matches.push(value);
    }
  }

  return uniqueStrings(matches).slice(0, max);
}

export function extractCompanyTerms(text, sourceUrl = '') {
  const haystack = `${normalizeKeywordInput(text)} ${normalizeKeywordInput(sourceUrl)}`.toLowerCase();
  const terms = [];

  for (const [needle, variants] of KNOWN_COMPANY_TERMS) {
    if (haystack.includes(needle)) {
      terms.push(...variants);
    }
  }

  try {
    const url = new URL(sourceUrl);
    const host = String(url.hostname || '').toLowerCase();
    for (const [needle, variants] of KNOWN_COMPANY_TERMS) {
      if (host.includes(needle)) {
        terms.push(...variants);
      }
    }
  } catch {
    // ignore invalid URL
  }

  return uniqueStrings(terms).slice(0, 8);
}

export function buildAliases(seedKeywords, companyTerms = [], versionTerms = []) {
  const aliases = [];

  for (const seed of seedKeywords || []) {
    const normalized = normalizeKeywordInput(seed);
    if (!normalized) {
      continue;
    }

    aliases.push(normalized);
    aliases.push(normalized.toLowerCase());

    for (const company of companyTerms) {
      const compact = normalized.replace(new RegExp(`^${company}\\s+`, 'i'), '').trim();
      if (compact && compact.toLowerCase() !== normalized.toLowerCase()) {
        aliases.push(compact);
      }
    }

    const parts = splitBaseTerms(normalized);
    if (parts.length >= 2) {
      aliases.push(parts.slice(0, 2).join(' '));
    }

    for (const version of versionTerms) {
      const lower = normalized.toLowerCase();
      const lowerVersion = version.toLowerCase();
      if (lower.includes(lowerVersion)) {
        const compact = normalized.replace(new RegExp(`\\b${version}\\b`, 'i'), '').replace(/\s+/g, ' ').trim();
        if (compact && compact.toLowerCase() !== normalized.toLowerCase()) {
          aliases.push(compact);
        }
      }
    }
  }

  return uniqueStrings(aliases).slice(0, 16);
}

export function buildExcludeTerms(context = {}) {
  const text = `${normalizeKeywordInput(context.title)} ${normalizeKeywordInput(context.description)}`.toLowerCase();
  const terms = [...DEFAULT_EXCLUDE_TERMS];

  if (/benchmark|评测|性能/.test(text)) {
    terms.push('股票');
  }

  if (/产品|发布|模型|功能/.test(text)) {
    terms.push('代运营');
  }

  return uniqueStrings(terms).slice(0, 12);
}

export function expandKeywords({ seedKeywords = [], title = '', description = '', sourceUrl = '' } = {}) {
  const normalizedSeeds = uniqueStrings(seedKeywords.map((value) => normalizeKeywordInput(value)));
  const fallbackTerms = uniqueStrings([
    ...splitBaseTerms(title),
    ...splitBaseTerms(description)
  ]).slice(0, 8);
  const resolvedSeeds = normalizedSeeds.length > 0 ? normalizedSeeds : fallbackTerms;
  const versionTerms = extractVersionTerms(`${resolvedSeeds.join(' ')} ${title} ${description}`);
  const companyTerms = extractCompanyTerms(`${resolvedSeeds.join(' ')} ${title} ${description}`, sourceUrl);
  const aliases = buildAliases(resolvedSeeds, companyTerms, versionTerms);
  const excludeTerms = buildExcludeTerms({ title, description });

  return {
    seedKeywords: resolvedSeeds,
    normalizedKeywords: uniqueStrings(resolvedSeeds.map((value) => value.toLowerCase())),
    aliases,
    companyTerms,
    versionTerms,
    excludeTerms,
    allTerms: uniqueStrings([
      ...resolvedSeeds,
      ...aliases,
      ...companyTerms,
      ...versionTerms
    ]).slice(0, 24)
  };
}
