import { useEffect, useMemo, useState } from 'react';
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

function getDefaultRange(days = 7) {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);

  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10)
  };
}

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

export function AutoCaseManager() {
  const { autoRules, fetchAutoRules, updateAutoRules, submitAutoSignal, error } = useCaseStore((state) => ({
    autoRules: state.autoRules,
    fetchAutoRules: state.fetchAutoRules,
    updateAutoRules: state.updateAutoRules,
    submitAutoSignal: state.submitAutoSignal,
    error: state.error
  }));

  const [rulesForm, setRulesForm] = useState({
    scoreThreshold: 70,
    minSources: 3,
    defaultLevel: 'A',
    autoStart: true
  });

  const defaultRange = useMemo(() => getDefaultRange(7), []);

  const [signalForm, setSignalForm] = useState({
    title: '自动立案测试信号',
    description: '用于验证自动立案链路',
    keywords: 'OpenAI, sora, 视频模型',
    score: 80,
    sources: 'news, x, reddit',
    level: 'A',
    start: defaultRange.start,
    end: defaultRange.end
  });

  const [resultText, setResultText] = useState('');
  const [resultTitle, setResultTitle] = useState('');
  const [resultTone, setResultTone] = useState('text-slate-200 border-slate-700 bg-slate-900');

  const [initLoading, setInitLoading] = useState(true);
  const [savingRules, setSavingRules] = useState(false);
  const [sendingSignal, setSendingSignal] = useState(false);

  useEffect(() => {
    let disposed = false;

    const init = async () => {
      try {
        await fetchAutoRules();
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
  }, [fetchAutoRules]);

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
      <section className="ui-card ui-card-hover p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-cyan-300/80">Auto Case Console</p>
            <h2 className="ui-title-glow text-2xl font-bold text-slate-100">自动立案控制台</h2>
            <p className="mt-1 text-sm text-slate-400">可视化调整阈值、演练触发信号，并实时观察自动立案链路。</p>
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
        <article className="ui-card ui-card-hover p-5 xl:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-100">触发规则</h3>
            <span className="text-xs text-slate-500">规则写入后立即生效</span>
          </div>

          <div className="space-y-4">
            <label className="block text-sm text-slate-300">
              分数阈值：<span className="font-semibold text-cyan-200">{toNumber(rulesForm.scoreThreshold, 70)}</span>
              <input
                type="range"
                min="0"
                max="100"
                value={rulesForm.scoreThreshold}
                onChange={(event) => setRulesForm((prev) => ({ ...prev, scoreThreshold: event.target.value }))}
                className="mt-2 w-full accent-cyan-500"
              />
            </label>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm text-slate-300">
                阈值（数字）
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={rulesForm.scoreThreshold}
                  onChange={(event) => setRulesForm((prev) => ({ ...prev, scoreThreshold: event.target.value }))}
                  className="ui-input mt-1"
                />
              </label>

              <label className="text-sm text-slate-300">
                最小来源数
                <input
                  type="number"
                  min="1"
                  value={rulesForm.minSources}
                  onChange={(event) => setRulesForm((prev) => ({ ...prev, minSources: event.target.value }))}
                  className="ui-input mt-1"
                />
              </label>

              <label className="text-sm text-slate-300">
                默认级别
                <select
                  value={rulesForm.defaultLevel}
                  onChange={(event) => setRulesForm((prev) => ({ ...prev, defaultLevel: event.target.value }))}
                  className="ui-input mt-1"
                >
                  <option value="S">S</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </label>

              <label className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950/55 px-3 py-2 text-sm text-slate-300">
                <input
                  type="checkbox"
                  checked={rulesForm.autoStart}
                  onChange={(event) => setRulesForm((prev) => ({ ...prev, autoStart: event.target.checked }))}
                  className="accent-cyan-500"
                />
                自动启动调查
              </label>
            </div>

            <div className="rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs text-slate-300">
              <p>预估触发规则：score {'>='} {toNumber(rulesForm.scoreThreshold, 70)} 且 sources {'>='} {toNumber(rulesForm.minSources, 3)}</p>
              <p>默认级别：{rulesForm.defaultLevel} · 自动启动：{rulesForm.autoStart ? '是' : '否'}</p>
            </div>

            <button
              type="button"
              onClick={saveRules}
              disabled={savingRules}
              className="ui-btn ui-btn-primary disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingRules ? '保存中...' : '保存规则'}
            </button>
          </div>
        </article>

        <article className="ui-card ui-card-hover p-5 xl:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-lg font-semibold text-slate-100">测试信号演练</h3>
            <span className="text-xs text-slate-500">先模拟，再发送，避免误触发</span>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="text-sm text-slate-300 md:col-span-2">
              标题
              <input
                value={signalForm.title}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, title: event.target.value }))}
                className="ui-input mt-1"
              />
            </label>

            <label className="text-sm text-slate-300 md:col-span-2">
              描述
              <textarea
                rows={3}
                value={signalForm.description}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, description: event.target.value }))}
                className="ui-input mt-1"
              />
            </label>

            <label className="text-sm text-slate-300">
              关键词（逗号分隔）
              <input
                value={signalForm.keywords}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, keywords: event.target.value }))}
                className="ui-input mt-1"
              />
            </label>

            <label className="text-sm text-slate-300">
              来源（逗号分隔）
              <input
                value={signalForm.sources}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, sources: event.target.value }))}
                className="ui-input mt-1"
              />
            </label>

            <label className="text-sm text-slate-300">
              热度分数
              <input
                type="number"
                min="0"
                max="100"
                value={signalForm.score}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, score: event.target.value }))}
                className="ui-input mt-1"
              />
            </label>

            <label className="text-sm text-slate-300">
              级别
              <select
                value={signalForm.level}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, level: event.target.value }))}
                className="ui-input mt-1"
              >
                <option value="S">S</option>
                <option value="A">A</option>
                <option value="B">B</option>
                <option value="C">C</option>
              </select>
            </label>

            <label className="text-sm text-slate-300">
              开始日期
              <input
                type="date"
                value={signalForm.start}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, start: event.target.value }))}
                className="ui-input mt-1"
              />
            </label>

            <label className="text-sm text-slate-300">
              结束日期
              <input
                type="date"
                value={signalForm.end}
                onChange={(event) => setSignalForm((prev) => ({ ...prev, end: event.target.value }))}
                className="ui-input mt-1"
              />
            </label>
          </div>

          <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs text-slate-300">
            <p>模拟评估：score {signalPreview.score} / 阈值 {signalPreview.threshold}；sources {signalPreview.sources.length} / 下限 {signalPreview.minSources}</p>
            <p className={signalPreview.wouldTrigger ? 'text-cyan-200' : 'text-amber-200'}>
              预判结果：{signalPreview.wouldTrigger ? '满足触发条件，发送后大概率自动立案。' : '暂不满足触发条件，发送后大概率仅记录信号。'}
            </p>
            <p>关键词：{signalPreview.keywords.join(' / ') || '-'}</p>
          </div>

          <button
            type="button"
            onClick={sendSignal}
            disabled={sendingSignal}
            className="ui-btn ui-btn-primary mt-4 disabled:cursor-not-allowed disabled:opacity-60"
          >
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
        <section className={`rounded-2xl border p-4 text-xs shadow-soft ${resultTone}`}>
          <h3 className="mb-2 font-semibold">{resultTitle || '返回结果'}</h3>
          <pre className="whitespace-pre-wrap text-slate-100">{resultText}</pre>
        </section>
      ) : null}
    </div>
  );
}

