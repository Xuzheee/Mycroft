function stripCodeFence(text) {
  return text
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();
}

function findJsonSnippet(text) {
  const firstBrace = text.indexOf('{');
  const firstBracket = text.indexOf('[');

  if (firstBrace === -1 && firstBracket === -1) {
    return text;
  }

  const starts = [firstBrace, firstBracket].filter((value) => value >= 0);
  const start = Math.min(...starts);

  const lastBrace = text.lastIndexOf('}');
  const lastBracket = text.lastIndexOf(']');
  const end = Math.max(lastBrace, lastBracket);

  if (end <= start) {
    return text;
  }

  return text.slice(start, end + 1);
}

export function parseJsonFromText(text, fallback) {
  if (text === undefined || text === null) {
    return fallback;
  }

  if (typeof text !== 'string') {
    return text;
  }

  const cleaned = stripCodeFence(text);

  try {
    return JSON.parse(cleaned);
  } catch {
    try {
      return JSON.parse(findJsonSnippet(cleaned));
    } catch {
      return fallback;
    }
  }
}

export async function safeInvokeJson(llm, prompt, fallback, normalize = (value) => value) {
  if (!llm) {
    return normalize(fallback);
  }

  try {
    const response = await llm.invoke(prompt);
    const content = Array.isArray(response?.content)
      ? response.content
          .map((part) => {
            if (typeof part === 'string') {
              return part;
            }

            if (part?.text) {
              return part.text;
            }

            return '';
          })
          .join('\n')
      : String(response?.content ?? '');

    const parsed = parseJsonFromText(content, fallback);
    return normalize(parsed);
  } catch {
    return normalize(fallback);
  }
}

export function clampNumber(value, min, max, fallback) {
  const numeric = Number(value);

  if (Number.isNaN(numeric)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, numeric));
}
