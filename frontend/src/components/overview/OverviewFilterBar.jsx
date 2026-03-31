export function OverviewFilterBar({
  commandSearch,
  setCommandSearch,
  listFilter,
  onStatusChange,
  onArchivedChange,
  onSubmitSearch,
  onReset
}) {
  return (
    <section className="ui-card rounded-2xl border-slate-800/90 bg-slate-900/78 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-slate-500">
            Filters
          </p>
          <h3 className="text-sm font-semibold text-slate-100">调查任务筛选</h3>
        </div>

        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onReset} className="ui-btn ui-btn-secondary">
            重置
          </button>
          <button type="button" onClick={onSubmitSearch} className="ui-btn ui-btn-primary">
            应用筛选
          </button>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_repeat(2,minmax(0,0.6fr))]">
        <label className="space-y-2 text-xs text-slate-400">
          搜索调查标题、关键词或描述
          <input
            value={commandSearch}
            onChange={(event) => setCommandSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                onSubmitSearch();
              }
            }}
            placeholder="搜索调查标题、关键词、来源或标签"
            className="ui-input"
          />
        </label>

        <label className="space-y-2 text-xs text-slate-400">
          状态
          <select
            value={listFilter.status}
            onChange={(event) => onStatusChange(event.target.value)}
            className="ui-input"
          >
            <option value="all">全部状态</option>
            <option value="queued">待调查</option>
            <option value="investigating">调查中</option>
            <option value="completed">已完成</option>
            <option value="failed">失败</option>
          </select>
        </label>

        <label className="space-y-2 text-xs text-slate-400">
          归档范围
          <select
            value={listFilter.archived}
            onChange={(event) => onArchivedChange(event.target.value)}
            className="ui-input"
          >
            <option value="exclude">仅未归档</option>
            <option value="only">仅已归档</option>
            <option value="all">全部（含归档）</option>
          </select>
        </label>
      </div>
    </section>
  );
}
