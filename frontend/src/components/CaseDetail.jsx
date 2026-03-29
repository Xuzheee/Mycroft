import { useEffect, useMemo, useRef, useState } from 'react';
import { useCaseStore } from '../store/caseStore';
import { formatDateTime, getStatusMeta, getTruthMeta, isMockSource } from '../utils/labels';
import { buildCaseProgressWsUrl } from '../utils/ws';

function parseLogDetails(details) {
  if (!details) {
    return null;
  }

  if (typeof details === 'object') {
    return details;
  }

  try {
    return JSON.parse(details);
  } catch {
    return null;
  }
}

function toPercent(numerator, denominator) {
  const num = Number(numerator);
  const den = Number(denominator);

  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) {
    return 0;
  }

  return Math.max(0, Math.min(100, Math.round((num / den) * 100)));
}

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function getStatusTone(status, archivedAt) {
  if (archivedAt) {
    return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
  }

  if (status === 'completed') {
    return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200';
  }

  if (status === 'investigating') {
    return 'border-sky-500/50 bg-sky-500/10 text-sky-200';
  }

  if (status === 'failed') {
    return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
  }

  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function getTruthTone(level) {
  if (level === 'verified') {
    return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200';
  }

  if (level === 'partial') {
    return 'border-amber-500/50 bg-amber-500/10 text-amber-200';
  }

  if (level === 'hype') {
    return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
  }

  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function normalizeSourceType(value) {
  const normalized = String(value || '').trim().toLowerCase();

  if (!normalized) return 'unknown';
  if (normalized === 'official') return 'official';
  if (normalized === 'media') return 'media';
  if (normalized === 'community') return 'community';
  if (normalized === 'benchmark') return 'benchmark';
  return 'unknown';
}

function sourceTypeLabel(type) {
  if (type === 'official') return '官方';
  if (type === 'media') return '媒体';
  if (type === 'community') return '社区';
  if (type === 'benchmark') return '评测';
  return '未知';
}

function sourceTypeTone(type) {
  if (type === 'official') return 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200';
  if (type === 'media') return 'border-sky-500/50 bg-sky-500/10 text-sky-200';
  if (type === 'community') return 'border-violet-500/50 bg-violet-500/10 text-violet-200';
  if (type === 'benchmark') return 'border-amber-500/50 bg-amber-500/10 text-amber-200';
  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function normalizeQueryIntent(value) {
  const normalized = String(value || '').trim().toLowerCase();

  if (!normalized) return 'unknown';
  if (normalized === 'official') return 'official';
  if (normalized === 'public') return 'public';
  if (normalized === 'community') return 'community';
  if (normalized === 'benchmark') return 'benchmark';
  if (normalized === 'manual') return 'manual';
  if (normalized === 'mock') return 'mock';
  if (normalized === 'empty') return 'empty';
  if (normalized === 'error') return 'error';
  return normalized;
}

function queryIntentLabel(intent) {
  if (intent === 'official') return '官方检索';
  if (intent === 'public') return '新闻检索';
  if (intent === 'community') return '社区检索';
  if (intent === 'benchmark') return '评测检索';
  if (intent === 'manual') return '手动录入';
  if (intent === 'mock') return '模拟结果';
  if (intent === 'empty') return '无结果回退';
  if (intent === 'error') return '异常回退';
  if (intent === 'unknown') return '未知意图';
  return intent;
}

function keepLabel(keepFlag) {
  if (keepFlag === 1) return '已保留';
  if (keepFlag === 0) return '已过滤';
  return '未判定';
}

function keepTone(keepFlag) {
  if (keepFlag === 1) return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200';
  if (keepFlag === 0) return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function stanceLabel(stance) {
  if (stance === 'support') return '支持';
  if (stance === 'contradict') return '矛盾';
  if (stance === 'neutral') return '中立';
  return '未知';
}

function normalizeClue(clue) {
  const sourceType = normalizeSourceType(clue?.source_type || clue?.sourceType || 'unknown');
  const queryIntent = normalizeQueryIntent(clue?.query_intent || clue?.queryIntent || 'unknown');

  return {
    ...clue,
    sourceType,
    queryIntent,
    score: toNumber(clue?.score, 0),
    relevance: toNumber(clue?.relevance, 0),
    credibility: toNumber(clue?.credibility, 0),
    keepFlag: clue?.keep_flag === 1 || clue?.keep_flag === 0 ? clue.keep_flag : null,
    stance: String(clue?.stance || 'neutral').toLowerCase(),
    publishedAt: clue?.published_at || clue?.publishedAt || null,
    validationReason: String(clue?.validation_reason || clue?.validationReason || '').trim(),
    collector: String(clue?.collector || '').trim()
  };
}

function sortClues(a, b) {
  const scoreDiff = toNumber(b?.score, 0) - toNumber(a?.score, 0);
  if (scoreDiff !== 0) {
    return scoreDiff;
  }

  const createdDiff = Date.parse(String(b?.created_at || '')) - Date.parse(String(a?.created_at || ''));
  if (Number.isFinite(createdDiff) && createdDiff !== 0) {
    return createdDiff;
  }

  return String(b?.content || '').length - String(a?.content || '').length;
}

export function CaseDetail({ caseId }) {
  const {
    currentCase,
    loading,
    error,
    fetchCaseDetail,
    startInvestigation,
    archiveCase,
    fetchReportTemplates,
    reportTemplates
  } = useCaseStore((state) => ({
    currentCase: state.currentCase,
    loading: state.loading,
    error: state.error,
    fetchCaseDetail: state.fetchCaseDetail,
    startInvestigation: state.startInvestigation,
    archiveCase: state.archiveCase,
    fetchReportTemplates: state.fetchReportTemplates,
    reportTemplates: state.reportTemplates
  }));

  const [liveProgress, setLiveProgress] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [templateType, setTemplateType] = useState('default');
  const wsRef = useRef(null);

  useEffect(() => {
    if (!caseId) return;
    fetchCaseDetail(caseId).catch(() => {});
    setLiveProgress(null);
  }, [caseId, fetchCaseDetail]);

  useEffect(() => {
    if (!caseId) {
      return;
    }

    const wsUrl = buildCaseProgressWsUrl(caseId);
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => {
      setWsConnected(true);
    };

    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);

        if (payload?.type === 'progress' && Number(payload.caseId) === Number(caseId)) {
          setLiveProgress(payload);

          if (payload.stage === 'completed' || payload.stage === 'failed') {
            fetchCaseDetail(caseId).catch(() => {});
          }
        }
      } catch {
        // ignore invalid frame
      }
    };

    socket.onclose = () => {
      setWsConnected(false);
    };

    socket.onerror = () => {
      setWsConnected(false);
    };

    return () => {
      setWsConnected(false);
      try {
        socket.close();
      } catch {
        // noop
      }

      if (wsRef.current === socket) {
        wsRef.current = null;
      }
    };
  }, [caseId, fetchCaseDetail]);

  const caseStatus = currentCase?.status;
  const currentId = currentCase?.id;

  useEffect(() => {
    if (!caseId || !currentId || currentId !== caseId) {
      return;
    }

    if (caseStatus !== 'investigating' && caseStatus !== 'queued') {
      return;
    }

    const timer = setInterval(() => {
      fetchCaseDetail(caseId).catch(() => {});
    }, 10000);

    return () => {
      clearInterval(timer);
    };
  }, [caseId, currentId, caseStatus, fetchCaseDetail]);

  useEffect(() => {
    fetchReportTemplates().catch(() => {});
  }, [fetchReportTemplates]);

  const statusMeta = useMemo(() => getStatusMeta(currentCase?.status, currentCase?.archived_at), [currentCase?.status, currentCase?.archived_at]);
  const truthMeta = useMemo(() => getTruthMeta(currentCase?.truth_level), [currentCase?.truth_level]);

  const normalizedClues = useMemo(
    () => (Array.isArray(currentCase?.clues) ? currentCase.clues : []).map(normalizeClue).sort(sortClues),
    [currentCase?.clues]
  );

  const clueStats = useMemo(() => {
    const total = normalizedClues.length;
    let scoreSum = 0;
    let scoreCount = 0;
    let relevanceSum = 0;
    let relevanceCount = 0;
    let credibilitySum = 0;
    let credibilityCount = 0;
    let kept = 0;
    let dropped = 0;

    const bySourceType = {
      official: 0,
      media: 0,
      community: 0,
      benchmark: 0,
      unknown: 0
    };

    for (const clue of normalizedClues) {
      if (Number.isFinite(clue.score) && clue.score > 0) {
        scoreSum += clue.score;
        scoreCount += 1;
      }

      if (Number.isFinite(clue.relevance) && clue.relevance > 0) {
        relevanceSum += clue.relevance;
        relevanceCount += 1;
      }

      if (Number.isFinite(clue.credibility) && clue.credibility > 0) {
        credibilitySum += clue.credibility;
        credibilityCount += 1;
      }

      if (clue.keepFlag === 1) kept += 1;
      if (clue.keepFlag === 0) dropped += 1;

      const sourceType = normalizeSourceType(clue.sourceType);
      bySourceType[sourceType] += 1;
    }

    return {
      total,
      kept,
      dropped,
      keepRate: toPercent(kept, Math.max(1, kept + dropped)),
      avgScore: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
      avgRelevance: relevanceCount > 0 ? Math.round((relevanceSum / relevanceCount) * 10) / 10 : 0,
      avgCredibility: credibilityCount > 0 ? Math.round((credibilitySum / credibilityCount) * 10) / 10 : 0,
      bySourceType
    };
  }, [normalizedClues]);

  const qualityMetrics = useMemo(() => {
    const logs = Array.isArray(currentCase?.logs) ? currentCase.logs : [];

    let latestCollectionLog = null;
    let latestValidationLog = null;

    for (let index = logs.length - 1; index >= 0; index -= 1) {
      const log = logs[index];

      if (!latestCollectionLog && log?.action === 'collection_complete') {
        latestCollectionLog = log;
      }

      if (!latestValidationLog && log?.action === 'verification_complete') {
        latestValidationLog = log;
      }

      if (latestCollectionLog && latestValidationLog) {
        break;
      }
    }

    const collection = parseLogDetails(latestCollectionLog?.details) || {};
    const validation = parseLogDetails(latestValidationLog?.details) || {};

    const collected = Number(collection?.collected || clueStats.total || 0);
    const merged = Number(collection?.merged || clueStats.total || 0);
    const dedupRate = toPercent(Math.max(0, collected - merged), Math.max(1, collected));

    const kept = Number(validation?.kept || clueStats.kept || 0);
    const dropped = Number(validation?.dropped || clueStats.dropped || 0);
    const reviewed = Math.max(0, kept + dropped);
    const keepRate = reviewed > 0 ? toPercent(kept, reviewed) : clueStats.keepRate;

    const bySourceType = collection?.bySourceType && typeof collection.bySourceType === 'object'
      ? collection.bySourceType
      : clueStats.bySourceType;

    return {
      available: collected > 0 || reviewed > 0 || clueStats.total > 0,
      collected,
      merged,
      dedupRate,
      kept,
      dropped,
      keepRate,
      bySourceType,
      collectionAt: latestCollectionLog?.created_at || null,
      validationAt: latestValidationLog?.created_at || null
    };
  }, [clueStats.bySourceType, clueStats.dropped, clueStats.keepRate, clueStats.kept, clueStats.total, currentCase?.logs]);

  const templateOptions = useMemo(() => {
    const normalized = (Array.isArray(reportTemplates) ? reportTemplates : [])
      .map((item) => {
        const id = String(item?.id || '').trim();
        if (id !== 'default' && id !== 'custom') {
          return null;
        }

        const title = String(item?.title || '').trim();
        return {
          value: id,
          label: title || (id === 'custom' ? '高管简报模板' : '标准模板')
        };
      })
      .filter(Boolean);

    const deduped = [];
    const seen = new Set();

    for (const option of normalized) {
      if (seen.has(option.value)) {
        continue;
      }

      seen.add(option.value);
      deduped.push(option);
    }

    return deduped;
  }, [reportTemplates]);

  useEffect(() => {
    if (templateOptions.length === 0) {
      return;
    }

    if (templateOptions.some((item) => item.value === templateType)) {
      return;
    }

    setTemplateType(templateOptions[0]?.value);
  }, [templateOptions, templateType]);

  if (loading && !currentCase) {
    return <div className="rounded-3xl border border-slate-700 bg-slate-900/80 p-6 text-slate-200 shadow-soft">正在加载案件详情...</div>;
  }

  if (error && !currentCase) {
    return <div className="rounded-3xl border border-rose-500/40 bg-rose-900/20 p-6 text-rose-200 shadow-soft">{error}</div>;
  }

  if (!currentCase) {
    return null;
  }

  const canStart = currentCase.status === 'queued' || currentCase.status === 'failed';
  const mockMode = normalizedClues.some((clue) => isMockSource(clue.source));
  const progress = liveProgress || currentCase.progress || null;
  const progressValue = Math.max(0, Math.min(100, Number(progress?.progress ?? 0)));
  const isArchived = Boolean(currentCase.archived_at);
  const statusTone = getStatusTone(currentCase.status, currentCase.archived_at);
  const truthTone = getTruthTone(currentCase.truth_level);

  return (
    <div className="space-y-6 rounded-3xl border border-slate-700 bg-slate-900/72 p-6 text-slate-100 shadow-soft">
      <section className="rounded-3xl border border-cyan-500/30 bg-slate-900/65 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-cyan-300/80">Case Briefing</p>
            <h2 className="text-2xl font-bold text-slate-100">#{currentCase.id} {currentCase.title}</h2>
            <p className="mt-1 text-sm text-slate-400">{currentCase.description || '暂无描述'}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full border px-3 py-1 font-semibold ${statusTone}`}>状态：{statusMeta.label}</span>
            <span className="rounded-full border border-slate-600 bg-slate-800 px-3 py-1 text-slate-200">级别：{currentCase.level}</span>
            <span className={`rounded-full border px-3 py-1 ${truthTone}`}>真相：{truthMeta.label}</span>
          </div>
        </div>

        <div className="mt-4 grid gap-3 md:grid-cols-3 xl:grid-cols-6">
          <div className="rounded-2xl border border-slate-700 bg-slate-950/50 p-3 text-xs">
            <p className="text-slate-500">炒作指数</p>
            <p className="mt-1 text-xl font-semibold text-amber-300">{toNumber(currentCase.hype_score)}</p>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-950/50 p-3 text-xs">
            <p className="text-slate-500">线索总数</p>
            <p className="mt-1 text-xl font-semibold text-cyan-300">{clueStats.total}</p>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-950/50 p-3 text-xs">
            <p className="text-slate-500">验证保留率</p>
            <p className="mt-1 text-xl font-semibold text-emerald-300">{clueStats.keepRate}%</p>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-950/50 p-3 text-xs">
            <p className="text-slate-500">平均评分</p>
            <p className="mt-1 text-xl font-semibold text-slate-100">{clueStats.avgScore}</p>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-950/50 p-3 text-xs">
            <p className="text-slate-500">创建时间</p>
            <p className="mt-1 text-sm font-semibold text-slate-100">{formatDateTime(currentCase.created_at)}</p>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-950/50 p-3 text-xs">
            <p className="text-slate-500">归档时间</p>
            <p className="mt-1 text-sm font-semibold text-slate-100">{formatDateTime(currentCase.archived_at)}</p>
          </div>
        </div>
      </section>

      {(currentCase.status === 'investigating' || currentCase.status === 'queued' || progress) ? (
        <section className="rounded-2xl border border-slate-700 bg-slate-900/65 p-4">
          <div className="mb-2 flex items-center justify-between text-sm text-slate-300">
            <span>实时进度 {wsConnected ? '（WebSocket已连接）' : '（WebSocket未连接，使用轮询）'}</span>
            <span>{progressValue}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-700">
            <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${progressValue}%` }} />
          </div>
          <p className="mt-2 text-xs text-slate-400">{progress?.message || '等待任务进入执行阶段...'}</p>
        </section>
      ) : null}

      {mockMode ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-900/20 p-3 text-sm text-amber-200">
          当前线索来自 mock 数据。配置 `TAVILY_API_KEY` 后会切换为真实联网检索。
        </div>
      ) : null}

      <section className="grid gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <section className="rounded-3xl border border-slate-700 bg-slate-900/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-semibold text-slate-100">线索情报面板</h3>
              <span className="text-xs text-slate-500">按 score 排序，优先展示高价值线索</span>
            </div>

            {normalizedClues.length > 0 ? (
              <div className="space-y-3">
                {normalizedClues.slice(0, 14).map((clue) => (
                  <article key={clue.id} className="rounded-2xl border border-slate-700 bg-slate-950/50 p-4 text-sm">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-slate-100">{clue.title || clue.content || '未命名线索'}</p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className={`rounded-full border px-2 py-0.5 ${sourceTypeTone(clue.sourceType)}`}>{sourceTypeLabel(clue.sourceType)}</span>
                        <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-0.5 text-slate-200">score {clue.score}</span>
                        <span className={`rounded-full border px-2 py-0.5 ${keepTone(clue.keepFlag)}`}>{keepLabel(clue.keepFlag)}</span>
                      </div>
                    </div>

                    {clue.title && clue.content && clue.content !== clue.title ? (
                      <p className="mb-2 whitespace-pre-wrap text-sm leading-6 text-slate-300">{clue.content}</p>
                    ) : null}

                    {clue.snippet && clue.snippet !== clue.content ? (
                      <p className="mb-2 text-xs text-slate-400">摘要：{clue.snippet}</p>
                    ) : null}

                    <div className="mb-2 flex flex-wrap gap-2 text-[11px] text-slate-300">
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5">意图：{queryIntentLabel(clue.queryIntent)}</span>
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5">可信度：{clue.credibility || '-'}</span>
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5">相关度：{clue.relevance || '-'}</span>
                      <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5">立场：{stanceLabel(clue.stance)}</span>
                      {clue.collector ? <span className="rounded-full border border-slate-700 bg-slate-800 px-2 py-0.5">采集员：{clue.collector}</span> : null}
                    </div>

                    {clue.validationReason ? <p className="mb-2 text-xs text-slate-400">核查说明：{clue.validationReason}</p> : null}

                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <p className="text-slate-500">来源：{clue.source || 'unknown'}{clue.publishedAt ? ` · 时间 ${formatDateTime(clue.publishedAt)}` : ''}</p>
                      {clue.url ? (
                        <a href={clue.url} target="_blank" rel="noreferrer" className="text-cyan-300 hover:underline">
                          打开原文
                        </a>
                      ) : null}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-500">暂无线索记录。</p>
            )}
          </section>
        </div>

        <aside className="space-y-4 xl:col-span-4">
          <section className="rounded-3xl border border-slate-700 bg-slate-900/70 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">质量雷达</h3>
              <span className="text-xs text-slate-500">线索质量改造观测</span>
            </div>

            {qualityMetrics.available ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs">
                    <p className="text-slate-500">原始线索</p>
                    <p className="mt-1 text-lg font-semibold text-cyan-300">{qualityMetrics.collected}</p>
                  </div>
                  <div className="rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs">
                    <p className="text-slate-500">去重后</p>
                    <p className="mt-1 text-lg font-semibold text-slate-100">{qualityMetrics.merged}</p>
                  </div>
                  <div className="rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs">
                    <p className="text-slate-500">去重率</p>
                    <p className="mt-1 text-lg font-semibold text-amber-300">{qualityMetrics.dedupRate}%</p>
                  </div>
                  <div className="rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs">
                    <p className="text-slate-500">验证保留率</p>
                    <p className="mt-1 text-lg font-semibold text-emerald-300">{qualityMetrics.keepRate}%</p>
                  </div>
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  <p className="rounded-lg border border-slate-700 bg-slate-950/55 px-3 py-2 text-slate-300">线索均分：score {clueStats.avgScore} / relevance {clueStats.avgRelevance} / credibility {clueStats.avgCredibility}</p>
                  <p className="rounded-lg border border-slate-700 bg-slate-950/55 px-3 py-2 text-slate-300">来源分布：官方 {toNumber(qualityMetrics.bySourceType.official)} / 媒体 {toNumber(qualityMetrics.bySourceType.media)} / 社区 {toNumber(qualityMetrics.bySourceType.community)} / 评测 {toNumber(qualityMetrics.bySourceType.benchmark)}</p>
                  <p className="rounded-lg border border-slate-700 bg-slate-950/55 px-3 py-2 text-slate-400">统计时间：收集 {formatDateTime(qualityMetrics.collectionAt)}；验证 {formatDateTime(qualityMetrics.validationAt)}</p>
                </div>
              </>
            ) : (
              <p className="text-xs text-slate-500">当前案件暂无可用质量统计，建议先发起一次调查。</p>
            )}
          </section>

          <section className="rounded-3xl border border-slate-700 bg-slate-900/70 p-4">
            <h3 className="mb-3 text-sm font-semibold text-slate-100">调查操作</h3>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => fetchCaseDetail(caseId)}
                className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200"
              >
                刷新详情
              </button>

              <button
                type="button"
                onClick={() => archiveCase(caseId, !isArchived)}
                className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200"
              >
                {isArchived ? '取消归档' : '归档案件'}
              </button>
            </div>

            {canStart ? (
              <div className="mt-3 rounded-xl border border-slate-700 bg-slate-950/55 p-3">
                <label className="text-xs text-slate-400">
                  报告模板
                  <select
                    value={templateOptions.some((item) => item.value === templateType) ? templateType : ''}
                    onChange={(event) => setTemplateType(event.target.value)}
                    className="ml-2 rounded border border-slate-600 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  >
                    {templateOptions.length === 0 ? <option value="">模板加载中...</option> : null}
                    {templateOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>

                <button
                  type="button"
                  onClick={() => startInvestigation(caseId, { templateType })}
                  className="mt-3 w-full rounded-xl bg-cyan-600 px-4 py-2 text-sm font-semibold text-white"
                >
                  开始调查
                </button>
              </div>
            ) : null}
          </section>
        </aside>
      </section>

      <section className="rounded-3xl border border-slate-700 bg-slate-900/70 p-4">
        <h3 className="mb-3 text-lg font-semibold text-slate-100">Agent 活动时间线</h3>
        {currentCase.logs?.length ? (
          <div className="space-y-2">
            {currentCase.logs.map((log) => (
              <div key={log.id} className="rounded-xl border border-slate-700 bg-slate-950/50 px-3 py-2 text-sm">
                <p>
                  <span className="font-semibold text-slate-100">{log.agent_name}</span> · <span className="text-slate-300">{log.action}</span>
                </p>
                <p className="text-xs text-slate-500">{formatDateTime(log.created_at)}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-slate-500">暂无日志。</p>
        )}
      </section>
    </div>
  );
}
