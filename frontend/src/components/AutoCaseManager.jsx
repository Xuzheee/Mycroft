import { useEffect, useMemo, useState } from 'react';
import { formatDateTime } from '../utils/labels';
import { useCaseStore } from '../store/caseStore';

function toKeywordsText(value) {
  return String(value || '')
    .split(/[，,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function toSourcesText(value) {
  return String(value || '')
    .split(/[，,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function TogglePill({ active, onClick, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-xs transition ${active ? 'border-cyan-500/35 bg-cyan-500/12 text-cyan-200' : 'border-slate-700 bg-slate-950/70 text-slate-400 hover:border-slate-600 hover:text-slate-200'}`}
    >
      {label}
    </button>
  );
}

function ReviewActionButton({ tone = 'secondary', onClick, disabled = false, children }) {
  const className =
    tone === 'primary'
      ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-100 hover:bg-cyan-500/20'
      : tone === 'danger'
        ? 'border-rose-500/35 bg-rose-500/10 text-rose-200 hover:bg-rose-500/15'
        : 'border-slate-700 bg-slate-950/70 text-slate-200 hover:border-slate-600';

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-lg border px-3 py-2 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
    >
      {children}
    </button>
  );
}

export function AutoCaseManager() {
  const {
    autoRules,
    fetchAutoRules,
    updateAutoRules,
    submitAutoSignal,
    discoverHotCases,
    fetchPendingReviewCases,
    reviewPendingCase,
    deleteCase,
    pendingReviewCases,
    error
  } = useCaseStore((state) => ({
    autoRules: state.autoRules,
    fetchAutoRules: state.fetchAutoRules,
    updateAutoRules: state.updateAutoRules,
    submitAutoSignal: state.submitAutoSignal,
    discoverHotCases: state.discoverHotCases,
    fetchPendingReviewCases: state.fetchPendingReviewCases,
    reviewPendingCase: state.reviewPendingCase,
    deleteCase: state.deleteCase,
    pendingReviewCases: state.pendingReviewCases,
    error: state.error
  }));

  const [rulesForm, setRulesForm] = useState({
    scoreThreshold: 70,
    minSources: 3,
    defaultLevel: 'A',
    autoStart: true
  });

  const [signalForm, setSignalForm] = useState({
    title: '自动立案测试信号',
    description: '用于验证自动立案链路',
    keywords: 'OpenAI, sora, 视频模型',
    score: 80,
    sources: 'news, x, reddit',
    level: 'A',
    start: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    end: new Date().toISOString().slice(0, 10)
  });

  const [discoveryForm, setDiscoveryForm] = useState({
    windowHours: 24,
    topics: ['AI', '大模型', 'Agent'],
    sourceTypes: ['official', 'media', 'benchmark', 'github', 'developer_forum'],
    minHeatScore: 70,
    minSourceCount: 3,
    limit: 10
  });

  const [resultText, setResultText] = useState('');
  const [resultTitle, setResultTitle] = useState('');
  const [resultTone, setResultTone] = useState('text-slate-200 border-slate-700 bg-slate-900');
  const [initLoading, setInitLoading] = useState(true);
  const [savingRules, setSavingRules] = useState(false);
  const [sendingSignal, setSendingSignal] = useState(false);
  const [discovering, setDiscovering] = useState(false);
  const [reviewingId, setReviewingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let disposed = false;

    const init = async () => {
      try {
        await Promise.allSettled([fetchAutoRules(), fetchPendingReviewCases()]);
      } finally {
        if (!disposed) {
          setInitLoading(false);
        }
      }
    };

    init();

    return () => {
      disposed = true;
    };
  }, [fetchAutoRules, fetchPendingReviewCases]);

  useEffect(() => {
    if (!autoRules) {
      return;
    }

    setRulesForm({
      scoreThreshold: autoRules.scoreThreshold,
      minSources: autoRules.minSources,
      defaultLevel: autoRules.defaultLevel,
      autoStart: autoRules.autoStart
    });
  }, [autoRules]);

  const signalPreview = useMemo(() => {
    const score = toNumber(signalForm.score, 0);
    const sources = toSourcesText(signalForm.sources);
    const keywords = toKeywordsText(signalForm.keywords);
    const threshold = toNumber(rulesForm.scoreThreshold, 70);
    const minSources = toNumber(rulesForm.minSources, 3);

    const passScore = score >= threshold;
    const passSources = sources.length >= minSources;
    const wouldTrigger = passScore && passSources;

    return {
      score,
      sources,
      keywords,
      threshold,
      minSources,
      passScore,
      passSources,
      wouldTrigger
    };
  }, [rulesForm.minSources, rulesForm.scoreThreshold, signalForm.keywords, signalForm.score, signalForm.sources]);

  const saveRules = async () => {
    setSavingRules(true);

    try {
      const payload = {
        scoreThreshold: toNumber(rulesForm.scoreThreshold, 70),
        minSources: toNumber(rulesForm.minSources, 3),
        defaultLevel: rulesForm.defaultLevel,
        autoStart: Boolean(rulesForm.autoStart)
      };

      const response = await updateAutoRules(payload);
      setResultTitle('规则更新成功');
      setResultTone('text-emerald-200 border-emerald-500/35 bg-emerald-900/20');
      setResultText(JSON.stringify(response.rules, null, 2));
    } finally {
      setSavingRules(false);
    }
  };

  const sendSignal = async () => {
    setSendingSignal(true);

    try {
      const payload = {
        title: signalForm.title,
        description: signalForm.description,
        keywords: toKeywordsText(signalForm.keywords),
        score: toNumber(signalForm.score, 0),
        sources: toSourcesText(signalForm.sources),
        level: signalForm.level,
        timeRange: {
          start: signalForm.start,
          end: signalForm.end
        }
      };

      const response = await submitAutoSignal(payload);

      if (response?.created) {
        setResultTitle(`触发成功 · 已自动立案 #${response.caseId}`);
        setResultTone('text-cyan-100 border-cyan-500/35 bg-cyan-900/20');
      } else {
        setResultTitle('信号已接收 · 未触发立案');
        setResultTone('text-amber-200 border-amber-500/35 bg-amber-900/20');
      }

      setResultText(JSON.stringify(response, null, 2));
    } finally {
      setSendingSignal(false);
    }
  };

  const submitDiscovery = async () => {
    setDiscovering(true);

    try {
      const response = await discoverHotCases({
        windowHours: discoveryForm.windowHours,
        topics: discoveryForm.topics,
        sourceTypes: discoveryForm.sourceTypes,
        minHeatScore: toNumber(discoveryForm.minHeatScore, 70),
        minSourceCount: toNumber(discoveryForm.minSourceCount, 3),
        limit: toNumber(discoveryForm.limit, 10)
      });

      setResultTitle(`热点发现完成 · 新建 ${response.created} 条 · 刷新 ${response.refreshed || 0} 条 · 跳过 ${response.skipped} 条`);
      setResultTone('text-cyan-100 border-cyan-500/35 bg-cyan-900/20');
      setResultText(JSON.stringify(response, null, 2));
    } finally {
      setDiscovering(false);
    }
  };

  const handleReview = async (caseId, action) => {
    setReviewingId(caseId);

    try {
      const response = await reviewPendingCase(caseId, action);
      setResultTitle(response.message || '待确认案件已处理');
      setResultTone(action === 'ignore' ? 'text-amber-200 border-amber-500/35 bg-amber-900/20' : 'text-emerald-200 border-emerald-500/35 bg-emerald-900/20');
      setResultText(JSON.stringify(response, null, 2));
    } finally {
      setReviewingId(null);
    }
  };

  const handleDeleteCase = async (caseId, title) => {
    const confirmed = window.confirm(`确定要永久删除任务“${title}”吗？\n\n这会同时删除相关线索、日志和报告，且无法恢复。`);
    if (!confirmed) {
      return;
    }

    setDeletingId(caseId);

    try {
      const response = await deleteCase(caseId);
      setResultTitle(response.message || '案件已永久删除');
      setResultTone('text-rose-200 border-rose-500/35 bg-rose-900/20');
      setResultText(JSON.stringify(response, null, 2));
    } finally {
      setDeletingId(null);
    }
  };

  const toggleDiscoveryOption = (field, value) => {
    setDiscoveryForm((prev) => {
      const set = new Set(prev[field]);
      if (set.has(value)) {
        set.delete(value);
      } else {
        set.add(value);
      }
      return {
        ...prev,
        [field]: [...set]
      };
    });
  };

  if (initLoading && !autoRules) {
    return (
      <div className="space-y-4 ui-enter">
        <section className="ui-card p-6">
          <div className="ui-skeleton h-6 w-48 rounded-lg" />
          <div className="mt-3 ui-skeleton h-4 w-80 rounded-md" />
        </section>
        <section className="ui-card p-5">
          <div className="ui-skeleton h-5 w-32 rounded-md" />
          <div className="mt-3 grid gap-2 md:grid-cols-2">
            <div className="ui-skeleton h-12 rounded-lg" />
            <div className="ui-skeleton h-12 rounded-lg" />
            <div className="ui-skeleton h-12 rounded-lg" />
            <div className="ui-skeleton h-12 rounded-lg" />
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 ui-enter">
      <section className="ui-card ui-card-hover overflow-hidden rounded-3xl border-slate-800/90 bg-slate-900/78 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="ui-eyebrow">Auto Case Console</p>
            <h2 className="ui-title-glow text-2xl font-bold text-slate-100">自动立案控制台</h2>
            <p className="mt-1 text-sm text-slate-400">在这里统一配置自动立案规则、发现热点并审核待确认案件。</p>
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            <span className="ui-chip">阈值 {toNumber(rulesForm.scoreThreshold, 70)}</span>
            <span className="ui-chip">最小来源 {toNumber(rulesForm.minSources, 3)}</span>
            <span className="ui-chip">默认级别 {rulesForm.defaultLevel}</span>
            <span className="ui-chip">自动启动 {rulesForm.autoStart ? '开' : '关'}</span>
          </div>
        </div>
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <article className="ui-card ui-card-hover rounded-3xl border-slate-800/90 bg-slate-900/78 p-5 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-100">触发规则</h3>
            <span className="text-xs text-slate-500">规则写入后立即生效</span>
          </div>

          <div className="space-y-4">
            <label className="block text-sm text-slate-300">
              分数阈值：<span className="font-semibold text-cyan-200">{toNumber(rulesForm.scoreThreshold, 70)}</span>
              <input type="range" min="0" max="100" value={rulesForm.scoreThreshold} onChange={(event) => setRulesForm((prev) => ({ ...prev, scoreThreshold: event.target.value }))} className="mt-2 w-full accent-cyan-500" />
            </label>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm text-slate-300">
                阈值（数字）
                <input type="number" min="0" max="100" value={rulesForm.scoreThreshold} onChange={(event) => setRulesForm((prev) => ({ ...prev, scoreThreshold: event.target.value }))} className="ui-input mt-1" />
              </label>

              <label className="text-sm text-slate-300">
                最小来源数
                <input type="number" min="1" value={rulesForm.minSources} onChange={(event) => setRulesForm((prev) => ({ ...prev, minSources: event.target.value }))} className="ui-input mt-1" />
              </label>

              <label className="text-sm text-slate-300">
                默认级别
                <select value={rulesForm.defaultLevel} onChange={(event) => setRulesForm((prev) => ({ ...prev, defaultLevel: event.target.value }))} className="ui-input mt-1">
                  <option value="S">S</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </label>

              <label className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/55 px-3 py-2 text-sm text-slate-300">
                <input type="checkbox" checked={rulesForm.autoStart} onChange={(event) => setRulesForm((prev) => ({ ...prev, autoStart: event.target.checked }))} className="accent-cyan-500" />
                自动启动调查
              </label>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs text-slate-300">
              <p>现有 signal 触发规则：score 或 sources 达到阈值即可能触发，建议后续统一成更严格规则。</p>
              <p>默认级别：{rulesForm.defaultLevel} · 自动启动：{rulesForm.autoStart ? '是' : '否'}</p>
            </div>

            <button type="button" onClick={saveRules} disabled={savingRules} className="ui-btn ui-btn-primary disabled:cursor-not-allowed disabled:opacity-60">
              {savingRules ? '保存中...' : '保存规则'}
            </button>
          </div>
        </article>

        <article className="ui-card ui-card-hover rounded-3xl border-slate-800/90 bg-slate-900/78 p-5 xl:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="ui-eyebrow">Hot Discovery</p>
              <h3 className="mt-2 text-lg font-semibold text-slate-100">24 小时热点发现</h3>
            </div>
            <span className="text-xs text-slate-500">直接生成待确认案件，不自动进入调查</span>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm text-slate-300">
              时间窗口
              <select value={discoveryForm.windowHours} onChange={(event) => setDiscoveryForm((prev) => ({ ...prev, windowHours: Number(event.target.value) }))} className="ui-input mt-1">
                <option value={6}>过去 6 小时</option>
                <option value={24}>过去 24 小时</option>
                <option value={72}>过去 72 小时</option>
              </select>
            </label>

            <label className="text-sm text-slate-300">
              结果上限
              <input type="number" min="1" max="20" value={discoveryForm.limit} onChange={(event) => setDiscoveryForm((prev) => ({ ...prev, limit: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300">
              最低热度阈值
              <input type="number" min="0" max="100" value={discoveryForm.minHeatScore} onChange={(event) => setDiscoveryForm((prev) => ({ ...prev, minHeatScore: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300">
              最低信源数
              <input type="number" min="1" max="20" value={discoveryForm.minSourceCount} onChange={(event) => setDiscoveryForm((prev) => ({ ...prev, minSourceCount: event.target.value }))} className="ui-input mt-1" />
            </label>
          </div>

          <div className="mt-4 space-y-3">
            <div>
              <p className="mb-2 text-sm text-slate-300">主题范围</p>
              <div className="flex flex-wrap gap-2">
                {['AI', '大模型', 'Agent'].map((topic) => (
                  <TogglePill
                    key={topic}
                    active={discoveryForm.topics.includes(topic)}
                    onClick={() => toggleDiscoveryOption('topics', topic)}
                    label={topic}
                  />
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm text-slate-300">信源范围</p>
              <div className="flex flex-wrap gap-2">
                {[
                  ['official', '官方公告'],
                  ['media', '主流媒体'],
                  ['benchmark', 'Benchmark'],
                  ['github', 'GitHub'],
                  ['developer_forum', '开发者论坛']
                ].map(([value, label]) => (
                  <TogglePill
                    key={value}
                    active={discoveryForm.sourceTypes.includes(value)}
                    onClick={() => toggleDiscoveryOption('sourceTypes', value)}
                    label={label}
                  />
                ))}
              </div>
            </div>
          </div>

          <button type="button" onClick={submitDiscovery} disabled={discovering} className="ui-btn ui-btn-primary mt-4 disabled:cursor-not-allowed disabled:opacity-60">
            {discovering ? '搜索中...' : '发现热点并生成待确认案件'}
          </button>
        </article>
      </section>

      <section className="ui-card ui-card-hover rounded-3xl border-slate-800/90 bg-slate-900/78 p-5">
        <div className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p className="ui-eyebrow">Pending Review</p>
            <h3 className="mt-2 text-lg font-semibold text-slate-100">待确认案件</h3>
          </div>
          <span className="text-xs text-slate-500">确认后才进入正式调查链</span>
        </div>

        {pendingReviewCases.length > 0 ? (
          <div className="space-y-3">
            {pendingReviewCases.map((item) => {
              const discoveryMeta = item.discovery_meta || {};
              return (
                <article key={item.id} className="ui-card ui-card-hover relative overflow-hidden rounded-2xl border-slate-800/90 bg-slate-900/78 p-5">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/75 to-transparent" />

                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-['JetBrains_Mono',monospace] text-cyan-300/75">TASK-{item.id}</span>
                        <span className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2.5 py-1 text-cyan-200">待确认</span>
                        <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-slate-300">{item.level}</span>
                        <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-slate-300">来源 {discoveryMeta.sourceCount || '-'}</span>
                        <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1 text-slate-300">热度 {discoveryMeta.heatScore || '-'}</span>
                      </div>

                      <div>
                        <h4 className="text-lg font-semibold text-slate-100">{item.title}</h4>
                        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">{item.description || '暂无描述'}</p>
                      </div>

                      <div className="flex flex-wrap gap-2 text-xs">
                        <span className="rounded-full border border-sky-500/30 bg-sky-500/10 px-2.5 py-1 text-sky-200">当前阶段：信号采集</span>
                        <span className="rounded-full border border-slate-600 bg-slate-800/90 px-2.5 py-1 text-slate-300">研判状态：待验证</span>
                        <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-amber-200">风险等级：{item.level === 'S' ? '高风险' : item.level === 'A' ? '中高风险' : item.level === 'B' ? '中风险' : '低风险'}</span>
                        <span className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2.5 py-1 text-cyan-200">任务状态：待确认</span>
                      </div>

                      {Array.isArray(item.keywords) && item.keywords.length > 0 ? (
                        <div className="flex flex-wrap gap-2 text-[11px]">
                          {item.keywords.slice(0, 6).map((keyword) => (
                            <span key={`${item.id}-${keyword}`} className="rounded-full border border-cyan-500/15 bg-cyan-500/8 px-2 py-1 text-cyan-200">
                              {keyword}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>

                    <div className="w-full max-w-[280px] space-y-4 rounded-2xl border border-slate-800/90 bg-slate-950/80 p-4">
                      <div className="grid grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-slate-500">最近更新时间</p>
                          <p className="mt-1 text-sm text-slate-200">{formatDateTime(item.created_at)}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-slate-500">信号强度</p>
                          <p className="mt-1 font-['JetBrains_Mono',monospace] text-lg text-cyan-300">{discoveryMeta.heatScore || 0}</p>
                        </div>
                      </div>

                      <div>
                        <div className="mb-2 flex items-center justify-between text-[11px] text-slate-500">
                          <span>案件热度</span>
                          <span>{discoveryMeta.heatScore || 0}/100</span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                          <div
                            className={`h-full rounded-full ${Number(discoveryMeta.heatScore || 0) >= 70 ? 'bg-cyan-400' : Number(discoveryMeta.heatScore || 0) >= 40 ? 'bg-amber-400' : 'bg-emerald-400'}`}
                            style={{ width: `${Math.max(0, Math.min(100, Number(discoveryMeta.heatScore || 0)))}%` }}
                          />
                        </div>
                      </div>

                      <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-3 py-2 text-[11px] text-slate-500">
                        确认后才会进入正式调查链，也可以直接永久删除该任务。
                      </div>

                      <div className="grid gap-2">
                        <div className="flex gap-2">
                          <ReviewActionButton tone="primary" disabled={reviewingId === item.id || deletingId === item.id} onClick={() => handleReview(item.id, 'approve_and_start')}>
                            确认并启动调查
                          </ReviewActionButton>
                          <ReviewActionButton disabled={reviewingId === item.id || deletingId === item.id} onClick={() => handleReview(item.id, 'approve_only')}>
                            仅保留案件
                          </ReviewActionButton>
                        </div>
                        <div className="flex gap-2">
                          <ReviewActionButton tone="danger" disabled={reviewingId === item.id || deletingId === item.id} onClick={() => handleReview(item.id, 'ignore')}>
                            忽略
                          </ReviewActionButton>
                          <button
                            type="button"
                            disabled={reviewingId === item.id || deletingId === item.id}
                            onClick={() => handleDeleteCase(item.id, item.title)}
                            className="flex-1 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-sm text-rose-200 transition hover:bg-rose-500/15 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {deletingId === item.id ? '删除中...' : '永久删除'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-slate-500">暂时没有待确认案件。你可以先执行一次热点发现。</p>
        )}
      </section>

      <section className="grid gap-5 xl:grid-cols-12">
        <article className="ui-card ui-card-hover rounded-3xl border-slate-800/90 bg-slate-900/78 p-5 xl:col-span-12">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-100">测试 signal 演练</h3>
            <span className="text-xs text-slate-500">保留旧能力，便于回归和调试</span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm text-slate-300 md:col-span-2">
              标题
              <input value={signalForm.title} onChange={(event) => setSignalForm((prev) => ({ ...prev, title: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300 md:col-span-2">
              描述
              <textarea rows={3} value={signalForm.description} onChange={(event) => setSignalForm((prev) => ({ ...prev, description: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300">
              关键词（逗号分隔）
              <input value={signalForm.keywords} onChange={(event) => setSignalForm((prev) => ({ ...prev, keywords: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300">
              来源（逗号分隔）
              <input value={signalForm.sources} onChange={(event) => setSignalForm((prev) => ({ ...prev, sources: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300">
              热度分数
              <input type="number" min="0" max="100" value={signalForm.score} onChange={(event) => setSignalForm((prev) => ({ ...prev, score: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300">
              级别
              <select value={signalForm.level} onChange={(event) => setSignalForm((prev) => ({ ...prev, level: event.target.value }))} className="ui-input mt-1">
                <option value="S">S</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
              </select>
            </label>

            <label className="text-sm text-slate-300">
              开始日期
              <input type="date" value={signalForm.start} onChange={(event) => setSignalForm((prev) => ({ ...prev, start: event.target.value }))} className="ui-input mt-1" />
            </label>

            <label className="text-sm text-slate-300">
              结束日期
              <input type="date" value={signalForm.end} onChange={(event) => setSignalForm((prev) => ({ ...prev, end: event.target.value }))} className="ui-input mt-1" />
            </label>
          </div>

          <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs text-slate-300">
            <p>模拟评估：score {signalPreview.score} / 阈值 {signalPreview.threshold}；sources {signalPreview.sources.length} / 下限 {signalPreview.minSources}</p>
            <p className={signalPreview.wouldTrigger ? 'text-cyan-200' : 'text-amber-200'}>
              预判结果：{signalPreview.wouldTrigger ? '满足触发条件，发送后大概率自动立案。' : '暂不满足触发条件，发送后大概率仅记录信号。'}
            </p>
            <p>关键词：{signalPreview.keywords.join(' / ') || '-'}</p>
          </div>

          <button type="button" onClick={sendSignal} disabled={sendingSignal} className="ui-btn ui-btn-primary mt-4 disabled:cursor-not-allowed disabled:opacity-60">
            {sendingSignal ? '发送中...' : '发送测试信号'}
          </button>
        </article>
      </section>

      {error ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-900/20 p-3 text-sm text-rose-200">
          {error}
        </div>
      ) : null}

      {resultText ? (
        <section className={`rounded-2xl border p-4 text-xs shadow-soft backdrop-blur-sm ${resultTone}`}>
          <h3 className="mb-2 font-semibold">{resultTitle || '返回结果'}</h3>
          <pre className="whitespace-pre-wrap text-slate-100">{resultText}</pre>
        </section>
      ) : null}
    </div>
  );
}





