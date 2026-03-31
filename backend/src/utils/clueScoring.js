function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, numeric));
}

function normalizeText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function normalizeUrl(rawUrl) {
  try {
    const url = new URL(String(rawUrl || '').trim());
    url.hash = '';
    return url.toString();
  } catch {
    return String(rawUrl || '').trim();
  }
}

function tokenize(text) {
  return normalizeText(text)
    .toLowerCase()
    .split(/[\s,，。！？；;、|/\\:\-()（）【】\[\]"'“”‘’]+/)
    .map((item) => item.trim())
    .filter((item) => item.length >= 2);
}

function uniqueStrings(values) {
  const seen = new Set();
  const output = [];

  for (const rawValue of values || []) {
    const value = normalizeText(rawValue);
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

export function scoreSourceCredibility(clue) {
  const sourceType = String(clue?.sourceType || 'unknown').toLowerCase();
  const source = String(clue?.source || '').toLowerCase();
  const domain = String(clue?.domain || '').toLowerCase();

  let score = 35;
  if (sourceType === 'official') score = 92;
  else if (sourceType === 'media') score = 72;
  else if (sourceType === 'benchmark') score = 68;
  else if (sourceType === 'community') score = 52;

  if (domain.includes('github.com') || domain.includes('docs.') || source.includes('official')) {
    score += 4;
  }

  if (!clue?.url) {
    score -= 12;
  }

  return clampNumber(score, 0, 100, 35);
}

export function scoreKeywordRelevance(clue, keywordContext = {}) {
  const text = `${clue?.title || ''} ${clue?.snippet || ''} ${clue?.content || ''}`.toLowerCase();
  const candidateTerms = uniqueStrings([
    ...(keywordContext.seedKeywords || []),
    ...(keywordContext.aliases || []),
    ...(keywordContext.companyTerms || []),
    ...(keywordContext.versionTerms || []),
    clue?.keyword || ''
  ]);

  const matchedTerms = [];
  let score = 0;

  for (const term of candidateTerms) {
    const normalizedTerm = String(term || '').toLowerCase().trim();
    if (!normalizedTerm) {
      continue;
    }

    if (text.includes(normalizedTerm)) {
      matchedTerms.push(term);
      score += normalizedTerm.includes(' ') ? 20 : 10;
    }
  }

  const tokenHits = tokenize(candidateTerms.join(' ')).filter((token) => text.includes(token)).length;
  score += Math.min(24, tokenHits * 4);

  if (clue?.title && matchedTerms.length > 0 && matchedTerms.some((term) => String(clue.title).toLowerCase().includes(String(term).toLowerCase()))) {
    score += 18;
  }

  return {
    score: clampNumber(score, 0, 100, 0),
    matchedTerms: uniqueStrings(matchedTerms).slice(0, 12)
  };
}

export function scoreFreshness(clue, timeRange) {
  const publishedAt = Date.parse(String(clue?.publishedAt || ''));
  const startAt = Date.parse(String(timeRange?.start || ''));
  const endAt = Date.parse(String(timeRange?.end || ''));

  if (!Number.isFinite(publishedAt)) {
    return 25;
  }

  if (!Number.isFinite(startAt) || !Number.isFinite(endAt)) {
    return 55;
  }

  const dayMs = 24 * 60 * 60 * 1000;
  const inclusiveEnd = endAt + dayMs;
  if (publishedAt < startAt) {
    return 18;
  }
  if (publishedAt > inclusiveEnd) {
    return 22;
  }

  const freshnessRatio = 1 - Math.min(1, Math.max(0, (inclusiveEnd - publishedAt) / Math.max(dayMs, inclusiveEnd - startAt)));
  return clampNumber(Math.round(55 + freshnessRatio * 45), 0, 100, 55);
}

export function scoreTraceability(clue) {
  let score = 0;
  if (clue?.url) score += 35;
  if (clue?.domain) score += 20;
  if (normalizeText(clue?.source).length >= 4) score += 15;
  if (normalizeText(clue?.snippet).length >= 40) score += 15;
  if (normalizeText(clue?.content).length >= 100) score += 15;
  return clampNumber(score, 0, 100, 0);
}

export function computeDuplicationPenalty(clue, duplicationState = {}) {
  const key = normalizeUrl(clue?.url || '') || `${String(clue?.domain || '').toLowerCase()}::${String(clue?.title || '').toLowerCase()}`;
  const duplicates = Number(duplicationState?.duplicateCountByKey?.[key] || 1);
  if (duplicates <= 1) {
    return 0;
  }

  return clampNumber((duplicates - 1) * 18, 0, 80, 0);
}

export function scoreClueQuality(clue, keywordContext = {}, timeRange, duplicationState = {}) {
  const sourceCredibility = scoreSourceCredibility(clue);
  const relevance = scoreKeywordRelevance(clue, keywordContext);
  const freshness = scoreFreshness(clue, timeRange);
  const traceability = scoreTraceability(clue);
  const duplicationPenalty = computeDuplicationPenalty(clue, duplicationState);

  const weighted = Math.round(
    sourceCredibility * 0.30 +
    relevance.score * 0.30 +
    freshness * 0.15 +
    traceability * 0.15 -
    duplicationPenalty * 0.10
  );

  return {
    sourceCredibility,
    keywordRelevance: relevance.score,
    freshness,
    traceability,
    duplicationPenalty,
    finalScore: clampNumber(weighted, 0, 100, 0),
    matchedTerms: relevance.matchedTerms
  };
}
