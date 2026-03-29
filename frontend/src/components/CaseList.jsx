import { useEffect, useMemo } from 'react';
import { useCaseStore } from '../store/caseStore';
import { formatDateTime, getStatusMeta, getTruthMeta } from '../utils/labels';

function parseKeywords(raw) {
  if (Array.isArray(raw)) {
    return raw.filter(Boolean).map((item) => String(item).trim()).filter(Boolean);
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();

    if (!trimmed) {
      return [];
    }

    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.map((item) => String(item || '').trim()).filter(Boolean);
      }
    } catch {
      // ignore
    }

    return trimmed
      .split(/[，,\s]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function levelPriority(level) {
  if (level === 'S') return 0;
  if (level === 'A') return 1;
  if (level === 'B') return 2;
  if (level === 'C') return 3;
  return 4;
}

function statusPriority(status) {
  if (status === 'investigating') return 0;
  if (status === 'queued') return 1;
  if (status === 'failed') return 2;
  if (status === 'completed') return 3;
  return 4;
}

function safeDateValue(value) {
  const ts = Date.parse(String(value || ''));
  return Number.isFinite(ts) ? ts : 0;
}

function toNumber(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
}

function toDateKey(value) {
  const date = new Date(value || '');
  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return date.toISOString().slice(0, 10);
}

function buildRecentDayKeys(windowDays = 7) {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);

  const keys = [];
  for (let index = windowDays - 1; index >= 0; index -= 1) {
    const date = new Date(end);
    date.setUTCDate(date.getUTCDate() - index);
    keys.push(date.toISOString().slice(0, 10));
  }

  return keys;
}

function buildFallbackTrend(cases, windowDays = 7) {
  const dayKeys = buildRecentDayKeys(windowDays);
  const map = new Map(dayKeys.map((key) => [key, { created: 0, completed: 0, autoCreated: 0 }]));

  for (const item of cases || []) {
    const createdKey = toDateKey(item?.created_at);
    if (createdKey && map.has(createdKey)) {
      const current = map.get(createdKey);
      current.created += 1;
    }

    const completedKey = toDateKey(item?.completed_at);
    if (completedKey && map.has(completedKey)) {
      const current = map.get(completedKey);
      current.completed += 1;
    }
  }

  return dayKeys.map((day) => ({
    day,
    ...map.get(day)
  }));
}

function normalizeDistribution(raw, defaults) {
  const output = { ...defaults };

  if (!raw || typeof raw !== 'object') {
    return output;
  }

  for (const key of Object.keys(output)) {
    output[key] = toNumber(raw[key]);
  }

  return output;
}

function buildFallbackSummary(cases) {
  const levelStats = { S: 0, A: 0, B: 0, C: 0 };
  const truthStats = { verified: 0, partial: 0, hype: 0, unknown: 0 };

  let total = 0;
  let active = 0;
  let archived = 0;
  let investigating = 0;
  let completed = 0;
  let queued = 0;
  let failed = 0;

  for (const item of cases) {
    total += 1;

    if (item.archived_at) archived += 1;
    else active += 1;

    if (item.status === 'investigating') investigating += 1;
    if (item.status === 'completed') completed += 1;
    if (item.status === 'queued') queued += 1;
    if (item.status === 'failed') failed += 1;

    if (levelStats[item.level] !== undefined) {
      levelStats[item.level] += 1;
    }

    if (truthStats[item.truth_level] !== undefined) {
      truthStats[item.truth_level] += 1;
    } else {
      truthStats.unknown += 1;
    }
  }

  return {
    snapshot: {
      total,
      active,
      archived,
      investigating,
      completed,
      queued,
      failed
    },
    levelStats,
    truthStats
  };
}

function truthLabel(level) {
  if (level === 'verified') return '已证实';
  if (level === 'partial') return '部分真实';
  if (level === 'hype') return '高炒作';
  return '待验证';
}

function shortDay(dayKey) {
  if (!dayKey || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) {
    return dayKey || '-';
  }

  return dayKey.slice(5);
}

function sortCasesForBoard(a, b) {
  const statusDiff = statusPriority(a.status) - statusPriority(b.status);
  if (statusDiff !== 0) {
    return statusDiff;
  }

  const levelDiff = levelPriority(a.level) - levelPriority(b.level);
  if (levelDiff !== 0) {
    return levelDiff;
  }

  return safeDateValue(b.created_at) - safeDateValue(a.created_at);
}

export function CaseList({ onSelectCase }) {
  const { cases, loading, error, listFilter, fetchCases, overview, fetchOverview } = useCaseStore((state) => ({
    cases: state.cases,
    loading: state.loading,
    error: state.error,
    listFilter: state.listFilter,
    fetchCases: state.fetchCases,
    overview: state.overview,
    fetchOverview: state.fetchOverview
  }));

  useEffect(() => {
    fetchCases();
    fetchOverview('7d').catch(() => {});

    const casesTimer = setInterval(() => {
      fetchCases();
    }, 12000);

    const overviewTimer = setInterval(() => {
      fetchOverview('7d').catch(() => {});
    }, 30000);

    return () => {
      clearInterval(casesTimer);
      clearInterval(overviewTimer);
    };
  }, [fetchCases, fetchOverview]);

  const boardCases = useMemo(() => [...cases].sort(sortCasesForBoard), [cases]);

  const fallback = useMemo(() => buildFallbackSummary(cases), [cases]);

  const snapshot = useMemo(() => {
    if (overview?.snapshot && typeof overview.snapshot === 'object') {
      return {
        total: toNumber(overview.snapshot.total),
        active: toNumber(overview.snapshot.active),
        archived: toNumber(overview.snapshot.archived),
        investigating: toNumber(overview.snapshot.investigating),
        completed: toNumber(overview.snapshot.completed),
        queued: toNumber(overview.snapshot.queued),
        failed: toNumber(overview.snapshot.failed)
      };
    }

    return fallback.snapshot;
  }, [fallback.snapshot, overview?.snapshot]);

  const levelStats = useMemo(() => normalizeDistribution(overview?.distribution?.level, fallback.levelStats), [fallback.levelStats, overview?.distribution?.level]);

  const truthStats = useMemo(() => normalizeDistribution(overview?.distribution?.truth, fallback.truthStats), [fallback.truthStats, overview?.distribution?.truth]);

  const sourceStats = useMemo(
    () => normalizeDistribution(overview?.distribution?.sourceType, { official: 0, media: 0, community: 0, benchmark: 0, unknown: 0 }),
    [overview?.distribution?.sourceType]
  );

  const trend = useMemo(() => {
    if (Array.isArray(overview?.trend) && overview.trend.length > 0) {
      return overview.trend.map((item) => ({
        day: String(item?.day || ''),
        created: toNumber(item?.created),
        completed: toNumber(item?.completed),
        autoCreated: toNumber(item?.autoCreated)
      }));
    }

    return buildFallbackTrend(cases, 7);
  }, [cases, overview?.trend]);

  const trendMax = useMemo(() => {
    let maxValue = 1;

    for (const item of trend) {
      maxValue = Math.max(maxValue, toNumber(item.created), toNumber(item.completed), toNumber(item.autoCreated));
    }

    return maxValue;
  }, [trend]);

  const highlightedCases = useMemo(
    () => [...boardCases].sort((a, b) => Number(b.hype_score ?? 0) - Number(a.hype_score ?? 0)).slice(0, 3),
    [boardCases]
  );

  const filterSummary = useMemo(() => {
    const statusText =
      listFilter.status === 'all'
        ? '全部状态'
        : listFilter.status === 'queued'
          ? '待调查'
          : listFilter.status === 'investigating'
            ? '调查中'
            : listFilter.status === 'completed'
              ? '已完成'
              : '失败';

    const archivedText =
      listFilter.archived === 'only'
        ? '仅已归档'
        : listFilter.archived === 'all'
          ? '包含归档'
          : '仅未归档';

    return `${statusText} · ${archivedText}`;
  }, [listFilter.archived, listFilter.status]);

  const summaryCards = useMemo(
    () => [
      {
        id: 'total',
        label: '总案件数',
        value: snapshot.total,
        hint: `活跃 ${snapshot.active} / 归档 ${snapshot.archived}`,
        accent: 'text-cyan-300 border-cyan-500/40'
      },
      {
        id: 'investigating',
        label: '调查中',
        value: snapshot.investigating,
        hint: '优先关注进行中案件',
        accent: 'text-sky-300 border-sky-500/40'
      },
      {
        id: 'completed',
        label: '已完成',
        value: snapshot.completed,
        hint: '可进入报告终端复盘',
        accent: 'text-emerald-300 border-emerald-500/40'
      },
      {
        id: 'backlog',
        label: '待调查 / 失败',
        value: `${snapshot.queued} / ${snapshot.failed}`,
        hint: '等待排期或需重跑',
        accent: 'text-amber-300 border-amber-500/40'
      },
      {
        id: 'sa-rate',
        label: 'S/A 占比',
        value: `${snapshot.total > 0 ? Math.round(((toNumber(levelStats.S) + toNumber(levelStats.A)) / snapshot.total) * 100) : 0}%`,
        hint: `S ${toNumber(levelStats.S)} / A ${toNumber(levelStats.A)}`,
        accent: 'text-fuchsia-300 border-fuchsia-500/40'
      },
      {
        id: 'verified-rate',
        label: '已证实占比',
        value: `${snapshot.total > 0 ? Math.round((toNumber(truthStats.verified) / snapshot.total) * 100) : 0}%`,
        hint: `待验证 ${toNumber(truthStats.unknown)}`,
        accent: 'text-teal-300 border-teal-500/40'
      }
    ],
    [levelStats.A, levelStats.S, snapshot.active, snapshot.archived, snapshot.completed, snapshot.failed, snapshot.investigating, snapshot.queued, snapshot.total, truthStats.unknown, truthStats.verified]
  );

  if (loading && cases.length === 0) {
    return (
      <div className="space-y-4 ui-enter">
        <section className="ui-card p-5">
          <div className="ui-skeleton h-6 w-56 rounded-lg" />
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="ui-skeleton h-20 rounded-xl" />
            <div className="ui-skeleton h-20 rounded-xl" />
            <div className="ui-skeleton h-20 rounded-xl" />
            <div className="ui-skeleton h-20 rounded-xl" />
          </div>
        </section>

        <section className="ui-card p-5">
          <div className="ui-skeleton h-5 w-40 rounded-md" />
          <div className="mt-3 space-y-3">
            <div className="ui-skeleton h-28 rounded-2xl" />
            <div className="ui-skeleton h-28 rounded-2xl" />
            <div className="ui-skeleton h-28 rounded-2xl" />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-6 ui-enter">
      <section className="ui-card ui-card-hover rounded-3xl border-cyan-500/30 bg-slate-900/60 p-5 shadow-soft">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-cyan-300/80">Command Snapshot</p>
            <h2 className="text-2xl font-bold text-slate-100">战情总览</h2>
            <p className="text-xs text-slate-400">数据来源：案件库实时统计 + 后端概览接口（可降级）</p>
          </div>

          <div className="rounded-xl border border-slate-700 bg-slate-900/85 px-3 py-2 text-xs text-slate-400">
            <p>筛选快照：{filterSummary}</p>
            <p>
              时间窗口：
              {overview?.range?.start && overview?.range?.end ? `${overview.range.start} ~ ${overview.range.end}` : '最近 7 天'}
            </p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {summaryCards.map((card) => (
            <article key={card.id} className={`ui-card ui-card-hover rounded-2xl border bg-slate-950/55 p-4 ${card.accent}`}>
              <p className="text-xs text-slate-400">{card.label}</p>
              <p className="mt-1 text-2xl font-bold">{card.value}</p>
              <p className="mt-1 text-[11px] text-slate-500">{card.hint}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-8">
          <div className="ui-card rounded-3xl border-slate-700 bg-slate-900/65 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-slate-100">主战场案件板</h3>
              <p className="text-xs text-slate-400">排序：调查中优先 → 高等级优先 → 最新优先</p>
            </div>
          </div>

          {boardCases.length === 0 ? (
            <div className="ui-card rounded-3xl border-slate-700 bg-slate-900/65 p-7 text-slate-300 shadow-soft">
              暂无案件，点击右上角“手动立案”开始调查。
            </div>
          ) : (
            <div className="grid gap-4">
              {boardCases.map((item) => {
                const statusMeta = getStatusMeta(item.status, item.archived_at);
                const truthMeta = getTruthMeta(item.truth_level);
                const keywords = parseKeywords(item.keywords).slice(0, 8);
                const hypeScore = Number(item.hype_score ?? 0);

                return (
                  <article key={item.id} className="ui-card ui-card-hover relative overflow-hidden rounded-3xl border-slate-700 bg-slate-900/75 p-5 shadow-soft">
                    <div className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-cyan-500/0 via-cyan-400/80 to-cyan-500/0" />

                    <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h4 className="text-lg font-bold text-slate-100">#{item.id} {item.title}</h4>
                        <p className="mt-1 text-xs text-slate-400">创建于 {formatDateTime(item.created_at)}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-full px-3 py-1 font-semibold ${statusMeta.className}`}>{statusMeta.label}</span>
                        <span className="rounded-full border border-slate-600 bg-slate-800 px-3 py-1 text-slate-200">级别：{item.level}</span>
                        <span className={`rounded-full px-3 py-1 ${truthMeta.className}`}>真相：{truthMeta.label}</span>
                      </div>
                    </div>

                    <p className="mb-3 text-sm leading-7 text-slate-300">{item.description || '暂无描述'}</p>

                    <div className="mb-3 rounded-2xl border border-slate-700 bg-slate-950/50 p-3">
                      <div className="mb-1 flex items-center justify-between text-xs text-slate-400">
                        <span>炒作指数</span>
                        <span>{hypeScore}/100</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full ${hypeScore >= 70 ? 'bg-rose-500' : hypeScore >= 40 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                          style={{ width: `${Math.max(0, Math.min(100, hypeScore))}%` }}
                        />
                      </div>
                    </div>

                    <div className="mb-4 flex flex-wrap gap-2 text-xs">
                      {keywords.length > 0 ? keywords.map((keyword) => (
                        <span key={`${item.id}-${keyword}`} className="rounded-full border border-cyan-600/35 bg-cyan-500/10 px-2 py-1 text-cyan-200">
                          {keyword}
                        </span>
                      )) : <span className="rounded-full border border-slate-700 px-2 py-1 text-slate-400">暂无关键词</span>}

                      {item.archived_at ? (
                        <span className="rounded-full border border-slate-600 bg-slate-800 px-2 py-1 text-slate-300">
                          已归档：{formatDateTime(item.archived_at)}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center justify-between">
                      <p className="text-xs text-slate-500">真相等级：{truthLabel(item.truth_level)}</p>
                      <button
                        type="button"
                        onClick={() => onSelectCase(item.id)}
                        className="ui-btn ui-btn-primary"
                      >
                        进入案件
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <aside className="space-y-4 xl:col-span-4">
          <section className="ui-card ui-card-hover rounded-3xl border-slate-700 bg-slate-900/70 p-4 shadow-soft">
            <h3 className="mb-3 text-sm font-semibold text-slate-100">近 7 日趋势雷达</h3>
            <div className="space-y-2 text-xs">
              {trend.map((item) => (
                <div key={item.day} className="rounded-xl border border-slate-700 bg-slate-950/55 p-2">
                  <div className="mb-1 flex items-center justify-between text-slate-400">
                    <span>{shortDay(item.day)}</span>
                    <span>建档 {item.created} / 结案 {item.completed} / 自动 {item.autoCreated}</span>
                  </div>

                  <div className="space-y-1">
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full bg-cyan-400" style={{ width: `${Math.round((item.created / trendMax) * 100)}%` }} />
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full bg-emerald-400" style={{ width: `${Math.round((item.completed / trendMax) * 100)}%` }} />
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full bg-amber-400" style={{ width: `${Math.round((item.autoCreated / trendMax) * 100)}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="ui-card ui-card-hover rounded-3xl border-slate-700 bg-slate-900/70 p-4 shadow-soft">
            <h3 className="mb-3 text-sm font-semibold text-slate-100">来源结构分布</h3>
            <div className="space-y-2 text-xs text-slate-300">
              <p className="rounded-lg bg-slate-800/80 px-3 py-2">等级分布：S {toNumber(levelStats.S)} / A {toNumber(levelStats.A)} / B {toNumber(levelStats.B)} / C {toNumber(levelStats.C)}</p>
              <p className="rounded-lg bg-slate-800/80 px-3 py-2">真相分布：已证实 {toNumber(truthStats.verified)} / 部分真实 {toNumber(truthStats.partial)} / 高炒作 {toNumber(truthStats.hype)} / 待验证 {toNumber(truthStats.unknown)}</p>
              <p className="rounded-lg bg-slate-800/80 px-3 py-2">线索来源：官方 {toNumber(sourceStats.official)} / 媒体 {toNumber(sourceStats.media)} / 社区 {toNumber(sourceStats.community)} / 评测 {toNumber(sourceStats.benchmark)}</p>
              <p className="rounded-lg bg-slate-800/80 px-3 py-2">当前筛选：{filterSummary}</p>
            </div>
          </section>

          <section className="ui-card ui-card-hover rounded-3xl border-slate-700 bg-slate-900/70 p-4 shadow-soft">
            <h3 className="mb-3 text-sm font-semibold text-slate-100">高热案件信号</h3>
            <p className="mb-2 text-xs text-slate-400">按炒作指数排序，帮助你快速查看当前传播最热的案件。</p>

            {highlightedCases.length > 0 ? (
              <div className="space-y-2">
                {highlightedCases.map((item) => (
                  <button
                    type="button"
                    key={`highlight-${item.id}`}
                    onClick={() => onSelectCase(item.id)}
                    className="ui-motion w-full rounded-xl border border-slate-700 bg-slate-800/80 p-3 text-left text-xs text-slate-300 hover:border-cyan-500/45 hover:bg-slate-800"
                  >
                    <p className="font-semibold text-slate-100">#{item.id} {item.title}</p>
                    <p className="mt-1">状态：{getStatusMeta(item.status, item.archived_at).label} · 炒作指数：{item.hype_score ?? 0}</p>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500">暂无重点案件。</p>
            )}
          </section>

          {error ? <p className="rounded-xl border border-rose-700 bg-rose-900/40 p-3 text-xs text-rose-200">{error}</p> : null}
        </aside>
      </section>
    </div>
  );
}


