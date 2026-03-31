export function OverviewHeader({ onAuto, onCreate }) {
  return (
    <section className="ui-card overflow-hidden rounded-[1.25rem] border-cyan-500/20 bg-slate-950/75">
      <div className="relative p-6">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/80 to-transparent" />
        <div className="pointer-events-none absolute -left-12 top-0 h-32 w-32 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="pointer-events-none absolute right-4 top-4 h-24 w-24 rounded-full bg-sky-500/10 blur-3xl" />

        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.38em] text-cyan-300/75">
              Overview
            </p>
            <div className="space-y-1">
              <h2 className="text-3xl font-semibold tracking-wide text-slate-50">总览</h2>
              <p className="max-w-2xl text-sm text-slate-400">
                统一查看调查任务、系统运行状态与重点信号变化。
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={onAuto} className="ui-btn ui-btn-secondary">
              自动监听
            </button>
            <button type="button" onClick={onCreate} className="ui-btn ui-btn-primary">
              新建调查
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
