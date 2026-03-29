export function buildCaseProgressWsUrl(caseId) {
  const normalizedId = encodeURIComponent(String(caseId));

  const customBase = (import.meta.env.VITE_WS_BASE || '').trim();
  if (customBase) {
    const separator = customBase.includes('?') ? '&' : '?';
    return `${customBase}${separator}caseId=${normalizedId}`;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
  const host = (import.meta.env.VITE_WS_HOST || `${window.location.hostname}:3000`).trim();

  return `${protocol}://${host}/ws/cases?caseId=${normalizedId}`;
}
