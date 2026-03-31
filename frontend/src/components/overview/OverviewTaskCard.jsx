import { formatDateTime, getStatusMeta } from '../../utils/labels';

function riskMeta(level) {
  if (level === 'S') return { label: '高风险', className: 'border-rose-500/30 bg-rose-500/10 text-rose-200' };
  if (level === 'A') return { label: '中高风险', className: 'border-amber-500/30 bg-amber-500/10 text-amber-200' };
  if (level === 'B') return { label: '中风险', className: 'border-cyan-500/30 bg-cyan-500/10 text-cyan-200' };
  return { label: '低风险', className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' };
}

function truthMeta(level) {
  if (level === 'verified') return { label: '已证实', className: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200' };
  if (level === 'partial') return { label: '部分真实', className: 'border-amber-500/30 bg-amber-500/10 text-amber-200' };
  if (level === 'hype') return { label: '高炒作', className: 'border-rose-500/30 bg-rose-500/10 text-rose-200' };
  return { label: '待验证', className: 'border-slate-600 bg-slate-800/90 text-slate-300' };
}

function phaseLabel(status) {
  if (status === 'investigating') return '可信核验';
  if (status === 'completed') return '已完成';
  if (status === 'failed') return '待复核';
  return '信号采集';
}

function phaseClass(status) {
  if (status === 'investigating') return 'border-sky-500/30 bg-sky-500/10 text-sky-200';
  if (status === 'completed') return 'border-emerald-500/30 bg-emerald-500/10 text-emerald-200';
  if (status === 'failed') return 'border-rose-500/30 bg-rose-500/10 text-rose-200';
  return 'border-slate-600 bg-slate-800/90 text-slate-300';
}

function signalStrength(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? Math.max(0, Math.min(100, Math.round(numeric))) : 0;
}

function parseKeywords(raw) {
  if (Array.isArray(raw)) {
    return raw.filter(Boolean).map((item) => String(item).trim()).filter(Boolean);
  }

  if (typeof raw !== 'string') {
    return [];
  }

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
    // noop
  }

  return trimmed.split(/[，,\s]+/).map((item) => item.trim()).filter(Boolean);
}

export function OverviewTaskCard({ item, onSelectCase, onOpenReport, onDeleteCase }) {
  const status = getStatusMeta(item.status, item.archived_at);
  const truth = truthMeta(item.truth_level);
  const risk = riskMeta(item.level);
  const keywords = parseKeywords(item.keywords).slice(0, 3);
  const strength = signalStrength(item.hype_score);
  const reportAvailable = item.status === 'completed';

  const handleDelete = () => {
    const confirmed = window.confirm(`确定要永久删除任务“${item.title}”吗？\n\n这会同时删除相关线索、日志和报告，且无法恢复。`);
    if (confirmed) {
      onDeleteCase?.(item.id);
    }
  };

  return (
    <article className="ui-card ui-card-hover relative overflow-hidden rounded-2xl border-slate-800/90 bg-slate-900/78 p-5">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/75 to-transparent" />

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-['JetBrains_Mono',monospace] text-cyan-300/75">TASK-{item.id}</span>
            {keywords.map((keyword) => (
              <span key={`${item.id}-${keyword}`} className="rounded-full border border-slate-700 bg-slate-950/80 px-2 py-1 text-[11px] text-slate-300">
                {keyword}
              </span>
            ))}
          </div>

          <div>
            <h3 className="text-lg font-semibold text-slate-100">{item.title}</h3>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">
              {item.description || '暂无描述'}
            </p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span className={`rounded-full border px-2.5 py-1 ${phaseClass(item.status)}`}>
              当前阶段：{phaseLabel(item.status)}
            </span>
            <span className={`rounded-full border px-2.5 py-1 ${truth.className}`}>
              研判状态：{truth.label}
            </span>
            <span className={`rounded-full border px-2.5 py-1 ${risk.className}`}>
              风险等级：{risk.label}
            </span>
            <span className="rounded-full border border-slate-700 bg-slate-950/80 px-2.5 py-1 text-slate-300">
              任务状态：{status.label}
            </span>
          </div>
        </div>

        <div className="w-full max-w-[280px] space-y-4 rounded-2xl border border-slate-800/90 bg-slate-950/80 p-4">
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <p className="text-slate-500">最近更新时间</p>
              <p className="mt-1 text-sm text-slate-200">{formatDateTime(item.archived_at || item.created_at)}</p>
            </div>
            <div className="text-right">
              <p className="text-slate-500">信号强度</p>
              <p className="mt-1 font-['JetBrains_Mono',monospace] text-lg text-cyan-300">{strength}</p>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
              <span>案件热度</span>
              <span>{strength}/100</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${strength >= 70 ? 'bg-cyan-400' : strength >= 40 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                style={{ width: `${strength}%` }}
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-[11px] text-slate-500">
            列表页保留已接入的真实数据，详细线索数与验证数在调查简报页展示。
          </div>

          <div className="grid gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => reportAvailable && onOpenReport?.(item.id)}
                disabled={!reportAvailable}
                className="ui-btn ui-btn-secondary flex-1 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                {reportAvailable ? '查看报告' : '报告生成中'}
              </button>
              <button type="button" onClick={() => onSelectCase(item.id)} className="ui-btn ui-btn-primary flex-1 px-3 py-2 text-sm">
                进入调查
              </button>
            </div>
            <button type="button" onClick={handleDelete} className="rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-sm text-rose-200 transition hover:bg-rose-500/15">
              永久删除任务
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
