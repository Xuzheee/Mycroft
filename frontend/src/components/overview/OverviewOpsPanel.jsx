function progressWidth(value, total) {
  if (!total) {
    return 0;
  }

  return Math.max(4, Math.round((value / total) * 100));
}

export function OverviewOpsPanel({
  snapshot,
  trend,
  trendMax,
  highlightedCases,
  truthStats,
  sourceStats,
  onSelectCase
}) {
  const total = Math.max(
    snapshot.total || 0,
    snapshot.investigating || 0,
    snapshot.queued || 0,
    snapshot.completed || 0,
    snapshot.failed || 0
  );

  const statusRows = [
    { id: 'investigating', label: '调查中', value: snapshot.investigating, tone: 'bg-cyan-400' },
    { id: 'queued', label: '待调查', value: snapshot.queued, tone: 'bg-amber-400' },
    { id: 'completed', label: '已完成', value: snapshot.completed, tone: 'bg-emerald-400' },
    { id: 'failed', label: '异常/失败', value: snapshot.failed, tone: 'bg-rose-400' }
  ];

  return (
    <aside className="space-y-4">
      <section className="ui-card rounded-2xl border-slate-800/90 bg-slate-900/78 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-cyan-300/70">
              Operations
            </p>
            <h3 className="mt-1 text-sm font-semibold text-slate-100">系统运行概况</h3>
          </div>
          <span className="text-xs text-slate-500">实时视图</span>
        </div>

        <div className="space-y-3">
          {statusRows.map((row) => (
            <div key={row.id} className="rounded-xl border border-slate-800 bg-slate-950/75 p-3">
              <div className="mb-2 flex items-center justify-between text-xs">
                <span className="font-['JetBrains_Mono',monospace] text-slate-300">{row.label}</span>
                <span className="text-slate-500">{row.value}</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-slate-800">
                <div className={`h-full rounded-full ${row.tone}`} style={{ width: `${progressWidth(row.value, total)}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="mt-4 grid gap-2 text-xs text-slate-400">
          <p className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
            已证实 {truthStats.verified} / 部分真实 {truthStats.partial} / 待验证 {truthStats.unknown}
          </p>
          <p className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2">
            来源结构：官方 {sourceStats.official} / 媒体 {sourceStats.media} / 社区 {sourceStats.community}
          </p>
        </div>
      </section>

      <section className="ui-card rounded-2xl border-slate-800/90 bg-slate-900/78 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-amber-300/70">
              Signals
            </p>
            <h3 className="mt-1 text-sm font-semibold text-slate-100">近 7 日趋势</h3>
          </div>
          <span className="text-xs text-slate-500">案件动态</span>
        </div>

        <div className="space-y-2">
          {trend.map((item) => (
            <div key={item.day} className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
              <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                <span>{item.day}</span>
                <span>建档 {item.created} / 结案 {item.completed}</span>
              </div>
              <div className="space-y-1.5">
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-cyan-400" style={{ width: `${Math.round((item.created / trendMax) * 100)}%` }} />
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-emerald-400" style={{ width: `${Math.round((item.completed / trendMax) * 100)}%` }} />
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-amber-400" style={{ width: `${Math.round((item.autoCreated / trendMax) * 100)}%` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="ui-card rounded-2xl border-slate-800/90 bg-slate-900/78 p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-rose-300/70">
              Focus
            </p>
            <h3 className="mt-1 text-sm font-semibold text-slate-100">重点信号任务</h3>
          </div>
          <span className="text-xs text-slate-500">热度优先</span>
        </div>

        <div className="space-y-2">
          {highlightedCases.length > 0 ? (
            highlightedCases.map((item) => (
              <button
                type="button"
                key={`focus-${item.id}`}
                onClick={() => onSelectCase(item.id)}
                className="ui-motion w-full rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-left hover:border-cyan-500/40 hover:bg-slate-950"
              >
                <p className="font-medium text-slate-100">{item.title}</p>
                <p className="mt-1 text-[11px] text-slate-500">
                  案件 #{item.id} · 信号强度 {item.hype_score ?? 0}
                </p>
              </button>
            ))
          ) : (
            <p className="text-sm text-slate-500">暂无重点任务。</p>
          )}
        </div>
      </section>
    </aside>
  );
}
