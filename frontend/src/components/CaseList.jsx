import { useEffect, useMemo } from 'react';
import { useCaseStore } from '../store/caseStore';
import { OverviewFilterBar } from './overview/OverviewFilterBar';
import { OverviewHeader } from './overview/OverviewHeader';
import { OverviewKpiGrid } from './overview/OverviewKpiGrid';
import { OverviewOpsPanel } from './overview/OverviewOpsPanel';
import { OverviewTaskCard } from './overview/OverviewTaskCard';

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
      map.get(createdKey).created += 1;
    }

    const completedKey = toDateKey(item?.completed_at);
    if (completedKey && map.has(completedKey)) {
      map.get(completedKey).completed += 1;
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

export function CaseList({
  onSelectCase,
  onOpenCreate,
  onOpenAuto,
  listFilter = { archived: 'exclude', status: 'all', search: '' },
  commandSearch,
  setCommandSearch,
  onSubmitSearch,
  onResetFilters,
  onApplyFilter,
  onOpenReport
}) {
  const { cases, loading, error, fetchCases, overview, fetchOverview, deleteCase } = useCaseStore((state) => ({
    cases: state.cases,
    loading: state.loading,
    error: state.error,
    fetchCases: state.fetchCases,
    overview: state.overview,
    fetchOverview: state.fetchOverview,
    deleteCase: state.deleteCase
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

  const levelStats = useMemo(
    () => normalizeDistribution(overview?.distribution?.level, fallback.levelStats),
    [fallback.levelStats, overview?.distribution?.level]
  );

  const truthStats = useMemo(
    () => normalizeDistribution(overview?.distribution?.truth, fallback.truthStats),
    [fallback.truthStats, overview?.distribution?.truth]
  );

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

  const autoCreatedTotal = useMemo(
    () => trend.reduce((sum, item) => sum + toNumber(item.autoCreated), 0),
    [trend]
  );

  const createdTotal = useMemo(
    () => trend.reduce((sum, item) => sum + toNumber(item.created), 0),
    [trend]
  );

  const summaryCards = useMemo(() => {
    const highPriorityRate = snapshot.total > 0 ? Math.round(((toNumber(levelStats.S) + toNumber(levelStats.A)) / snapshot.total) * 100) : 0;
    const verifiedRate = snapshot.total > 0 ? Math.round((toNumber(truthStats.verified) / snapshot.total) * 100) : 0;
    const autoDiscoveryRate = createdTotal > 0 ? Math.round((autoCreatedTotal / createdTotal) * 100) : 0;

    return [
      { id: 'active', label: '活跃调查', value: snapshot.active, hint: `总量 ${snapshot.total} / 归档 ${snapshot.archived}`, tone: 'cyan' },
      { id: 'investigating', label: '进行中', value: snapshot.investigating, hint: '优先处理当前活跃案件', tone: 'cyan' },
      { id: 'completed', label: '已完成', value: snapshot.completed, hint: '可进入报告中心复盘', tone: 'emerald' },
      { id: 'queued', label: '待处理', value: snapshot.queued, hint: `失败 ${snapshot.failed} 需重跑`, tone: 'amber' },
      { id: 'archived', label: '已归档', value: snapshot.archived, hint: '已沉淀到历史库', tone: 'slate' },
      { id: 'priority', label: '高优先级占比', value: `${highPriorityRate}%`, hint: `S ${toNumber(levelStats.S)} / A ${toNumber(levelStats.A)}`, tone: 'rose' },
      { id: 'verified', label: '证实率', value: `${verifiedRate}%`, hint: `待验证 ${toNumber(truthStats.unknown)}`, tone: 'emerald' },
      { id: 'auto', label: '自动发现占比', value: `${autoDiscoveryRate}%`, hint: `近 7 日自动建档 ${autoCreatedTotal}`, tone: 'amber' }
    ];
  }, [autoCreatedTotal, createdTotal, levelStats.A, levelStats.S, snapshot.active, snapshot.archived, snapshot.completed, snapshot.failed, snapshot.investigating, snapshot.queued, snapshot.total, truthStats.unknown, truthStats.verified]);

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
      <OverviewHeader onAuto={onOpenAuto} onCreate={onOpenCreate} />

      <OverviewKpiGrid cards={summaryCards} />

      <OverviewFilterBar
        commandSearch={commandSearch}
        setCommandSearch={setCommandSearch}
        listFilter={listFilter}
        onStatusChange={(status) => onApplyFilter?.({ status }, true)}
        onArchivedChange={(archived) => onApplyFilter?.({ archived }, true)}
        onSubmitSearch={onSubmitSearch}
        onReset={onResetFilters}
      />

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.55fr)_minmax(320px,0.9fr)]">
        <div className="space-y-4">
          <section className="ui-card rounded-2xl border-slate-800/90 bg-slate-900/78 p-5">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-cyan-300/70">
                  Priority Queue
                </p>
                <h3 className="mt-1 text-xl font-semibold text-slate-100">重点调查任务</h3>
              </div>
              <p className="text-xs text-slate-500">按进行状态、优先级与最近更新时间排序</p>
            </div>
          </section>

          {boardCases.length === 0 ? (
            <div className="ui-card rounded-2xl border-slate-800/90 bg-slate-900/78 p-7 text-slate-300 shadow-soft">
              暂无案件，点击右上角“手动立案”开始调查。
            </div>
          ) : (
            <div className="space-y-4">
              {boardCases.map((item) => (
                <OverviewTaskCard
                  key={item.id}
                  item={item}
                  onSelectCase={onSelectCase}
                  onOpenReport={onOpenReport}
                  onDeleteCase={deleteCase}
                />
              ))}
            </div>
          )}
        </div>

        <OverviewOpsPanel
          snapshot={snapshot}
          trend={trend}
          trendMax={trendMax}
          highlightedCases={highlightedCases}
          truthStats={truthStats}
          sourceStats={sourceStats}
          onSelectCase={onSelectCase}
        />
      </section>

      {error ? <p className="rounded-xl border border-rose-700 bg-rose-900/40 p-3 text-xs text-rose-200">{error}</p> : null}
    </div>
  );
}



