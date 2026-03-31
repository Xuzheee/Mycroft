import { useEffect, useMemo, useState } from 'react';
import { useCaseStore } from '../store/caseStore';

const DRAFT_KEY = 'ai-detective:create-case-draft:v2';

function getDefaultCustomRange() {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - 7);

  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10)
  };
}

function computeTimeRange(preset, customRange) {
  if (preset === 'custom') {
    return {
      start: customRange.start,
      end: customRange.end
    };
  }

  const end = new Date();
  const start = new Date();

  if (preset === 'past30days') {
    start.setDate(start.getDate() - 30);
  } else {
    start.setDate(start.getDate() - 7);
  }

  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10)
  };
}

function parseKeywordsText(value) {
  return String(value || '')
    .split(/[，,\s]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function mergeKeywords(...groups) {
  const seen = new Set();
  const output = [];

  for (const group of groups) {
    for (const rawValue of group || []) {
      const value = String(rawValue || '').trim();
      if (!value) {
        continue;
      }

      const key = value.toLowerCase();
      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      output.push(value);
    }
  }

  return output;
}

function uniqueStrings(values) {
  const seen = new Set();
  const output = [];

  for (const rawValue of values || []) {
    const value = String(rawValue || '').trim();
    if (!value) {
      continue;
    }

    const key = value.toLowerCase();
    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    output.push(value);
  }

  return output;
}

function safeParseDraft(raw) {
  if (!raw) {
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function sourceTypeLabel(value) {
  if (value === 'official') return '官方';
  if (value === 'media') return '媒体';
  if (value === 'community') return '社区';
  if (value === 'benchmark') return '评测';
  if (value === 'unknown') return '未知';
  return value || '未知';
}

function queryIntentLabel(value) {
  if (value === 'official') return '官方意图';
  if (value === 'public') return '新闻意图';
  if (value === 'community') return '社区意图';
  if (value === 'benchmark') return '评测意图';
  if (value === 'mock') return 'Mock';
  if (value === 'empty') return '空结果';
  if (value === 'error') return '错误回退';
  if (value === 'unknown') return '未知';
  return value || '未知';
}

function StepBadge({ active, done, index, label }) {
  const className = done
    ? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
    : active
      ? 'border border-cyan-500/40 bg-cyan-500/20 text-cyan-200'
      : 'border border-slate-700 bg-slate-900 text-slate-500';

  return (
    <div className="flex items-center gap-2">
      <div className={`rounded-full px-2 py-1 text-xs font-semibold ${className}`}>{index}</div>
      <span className="text-[11px] uppercase tracking-[0.14em] text-slate-500">{label}</span>
    </div>
  );
}

export function CreateCase({ onClose, onCreated }) {
  const {
    createCase,
    startInvestigation,
    manualKeywordSearch,
    manualDescriptionSuggest,
    manualUrlAnalyze,
    fetchReportTemplates,
    reportTemplates
  } = useCaseStore((state) => ({
    createCase: state.createCase,
    startInvestigation: state.startInvestigation,
    manualKeywordSearch: state.manualKeywordSearch,
    manualDescriptionSuggest: state.manualDescriptionSuggest,
    manualUrlAnalyze: state.manualUrlAnalyze,
    fetchReportTemplates: state.fetchReportTemplates,
    reportTemplates: state.reportTemplates
  }));

  const [step, setStep] = useState(1);
  const [method, setMethod] = useState('keyword');
  const [timePreset, setTimePreset] = useState('past7days');
  const [customRange, setCustomRange] = useState(getDefaultCustomRange());

  const [keywordQuery, setKeywordQuery] = useState('');
  const [descriptionInput, setDescriptionInput] = useState('');
  const [urlInput, setUrlInput] = useState('');

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [keywordsText, setKeywordsText] = useState('');

  const [keywordResults, setKeywordResults] = useState([]);
  const [directionResults, setDirectionResults] = useState([]);
  const [urlResult, setUrlResult] = useState(null);
  const [templateType, setTemplateType] = useState('default');
  const [keywordSourceFilter, setKeywordSourceFilter] = useState('all');
  const [keywordIntentFilter, setKeywordIntentFilter] = useState('all');

  const [analysisError, setAnalysisError] = useState('');
  const [localError, setLocalError] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const timeRange = useMemo(() => computeTimeRange(timePreset, customRange), [timePreset, customRange]);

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
          label: title || (id === 'custom' ? '高管简报模板（更强调决策）' : '标准模板（默认）')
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

  const selectedTemplateLabel = useMemo(() => {
    const target = templateOptions.find((item) => item.value === templateType);
    return target?.label || '未选择模板';
  }, [templateOptions, templateType]);

  useEffect(() => {
    fetchReportTemplates().catch(() => {});
  }, [fetchReportTemplates]);

  useEffect(() => {
    if (templateOptions.length === 0) {
      return;
    }

    if (templateOptions.some((item) => item.value === templateType)) {
      return;
    }

    setTemplateType(templateOptions[0]?.value);
  }, [templateOptions, templateType]);

  useEffect(() => {
    const draft = safeParseDraft(window.localStorage.getItem(DRAFT_KEY));
    if (!draft || typeof draft !== 'object') {
      return;
    }

    setStep(draft.step || 1);
    setMethod(draft.method || 'keyword');
    setTimePreset(draft.timePreset || 'past7days');
    setCustomRange(draft.customRange || getDefaultCustomRange());
    setKeywordQuery(draft.keywordQuery || '');
    setDescriptionInput(draft.descriptionInput || '');
    setUrlInput(draft.urlInput || '');
    setTitle(draft.title || '');
    setDescription(draft.description || '');
    setKeywordsText(draft.keywordsText || '');
    setKeywordResults(Array.isArray(draft.keywordResults) ? draft.keywordResults : []);
    setDirectionResults(Array.isArray(draft.directionResults) ? draft.directionResults : []);
    setUrlResult(draft.urlResult || null);
    setTemplateType(draft.templateType === 'custom' ? 'custom' : 'default');
    setKeywordSourceFilter(draft.keywordSourceFilter || 'all');
    setKeywordIntentFilter(draft.keywordIntentFilter || 'all');
  }, []);

  useEffect(() => {
    const draft = {
      step,
      method,
      timePreset,
      customRange,
      keywordQuery,
      descriptionInput,
      urlInput,
      title,
      description,
      keywordsText,
      keywordResults,
      directionResults,
      urlResult,
      templateType,
      keywordSourceFilter,
      keywordIntentFilter
    };

    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  }, [
    step,
    method,
    timePreset,
    customRange,
    keywordQuery,
    descriptionInput,
    urlInput,
    title,
    description,
    keywordsText,
    keywordResults,
    directionResults,
    urlResult,
    templateType,
    keywordSourceFilter,
    keywordIntentFilter
  ]);

  const selectedKeywordCount = keywordResults.filter((item) => item.checked).length;
  const selectedDirectionCount = directionResults.filter((item) => item.checked).length;
  const selectedScopeCount = (urlResult?.scopes || []).filter((item) => item.checked).length;

  const keywordMatcher = (item) => {
    const sourceType = item?.sourceType || 'unknown';
    const queryIntent = item?.queryIntent || 'unknown';
    const sourceMatched = keywordSourceFilter === 'all' || sourceType === keywordSourceFilter;
    const intentMatched = keywordIntentFilter === 'all' || queryIntent === keywordIntentFilter;
    return sourceMatched && intentMatched;
  };

  const keywordSourceOptions = useMemo(
    () => uniqueStrings((keywordResults || []).map((item) => item?.sourceType || 'unknown')),
    [keywordResults]
  );

  const keywordIntentOptions = useMemo(
    () => uniqueStrings((keywordResults || []).map((item) => item?.queryIntent || 'unknown')),
    [keywordResults]
  );

  const visibleKeywordResults = useMemo(
    () => (keywordResults || []).filter((item) => keywordMatcher(item)),
    [keywordResults, keywordSourceFilter, keywordIntentFilter]
  );

  const runAnalysis = async () => {
    setAnalysisError('');

    if (method === 'keyword') {
      const response = await manualKeywordSearch({
        query: keywordQuery,
        timeRange,
        limit: 20
      });

      const nextItems = (response.items || []).map((item) => ({
        ...item,
        checked: item.checked !== false
      }));

      setKeywordResults(nextItems);
      setKeywordSourceFilter('all');
      setKeywordIntentFilter('all');
      setTitle((prev) => prev || response.suggestedTitle || `${keywordQuery} 相关动态调查`);
      setDescription((prev) => prev || `关键词搜索立案：${keywordQuery}`);
      setKeywordsText((prev) => {
        if (prev) {
          return prev;
        }

        return (response.suggestedKeywords || []).join(', ');
      });
      return;
    }

    if (method === 'description') {
      const response = await manualDescriptionSuggest({
        description: descriptionInput,
        timeRange
      });

      const nextDirections = (response.directions || []).map((item) => ({
        ...item,
        checked: item.checked !== false
      }));

      setDirectionResults(nextDirections);
      setTitle((prev) => prev || response.suggestedTitle || '事件深度调查');
      setDescription((prev) => prev || descriptionInput);
      setKeywordsText((prev) => {
        if (prev) {
          return prev;
        }

        return (response.suggestedKeywords || []).join(', ');
      });
      return;
    }

    const response = await manualUrlAnalyze({
      url: urlInput,
      timeRange
    });

    const nextScopes = (response.scopes || []).map((item) => ({
      ...item,
      checked: item.checked !== false
    }));

    setUrlResult({
      ...response,
      scopes: nextScopes
    });

    setTitle((prev) => prev || response.suggestedTitle || 'URL事件深度调查');
    setDescription((prev) => prev || `URL导入立案：${response.url || urlInput}`);
    setKeywordsText((prev) => {
      if (prev) {
        return prev;
      }

      return (response.suggestedKeywords || []).join(', ');
    });
  };

  const validateStepOne = () => {
    if (method === 'keyword' && !keywordQuery.trim()) {
      return '请先输入关键词。';
    }

    if (method === 'description' && !descriptionInput.trim()) {
      return '请先输入事件描述。';
    }

    if (method === 'url' && !urlInput.trim()) {
      return '请先输入URL。';
    }

    if (!timeRange.start || !timeRange.end) {
      return '请先完善时间范围。';
    }

    return '';
  };

  const handleNextFromStepOne = async () => {
    const message = validateStepOne();
    if (message) {
      setLocalError(message);
      return;
    }

    setLocalError('');
    setAnalyzing(true);

    try {
      await runAnalysis();
      setStep(2);
    } catch {
      setAnalysisError('预分析失败，请稍后重试或检查后端服务。');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleNextFromStepTwo = () => {
    if (method === 'keyword' && selectedKeywordCount === 0) {
      setLocalError('请至少勾选一条关键词搜索结果。');
      return;
    }

    if (method === 'description' && selectedDirectionCount === 0) {
      setLocalError('请至少勾选一个调查方向。');
      return;
    }

    if (method === 'url' && selectedScopeCount === 0) {
      setLocalError('请至少勾选一个建议调查范围。');
      return;
    }

    setLocalError('');
    setStep(3);
  };

  const updateKeywordChecked = (id, checked) => {
    setKeywordResults((prev) => prev.map((item) => (item.id === id ? { ...item, checked } : item)));
  };

  const updateDirectionChecked = (id, checked) => {
    setDirectionResults((prev) => prev.map((item) => (item.id === id ? { ...item, checked } : item)));
  };

  const updateScopeChecked = (id, checked) => {
    setUrlResult((prev) => {
      if (!prev) {
        return prev;
      }

      return {
        ...prev,
        scopes: (prev.scopes || []).map((item) => (item.id === id ? { ...item, checked } : item))
      };
    });
  };

  const buildSeedClues = () => {
    if (method === 'keyword') {
      return keywordResults
        .filter((item) => item.checked)
        .map((item) => ({
          title: item.title || '',
          content: item.snippet || item.title,
          snippet: item.snippet || '',
          source: item.source || 'keyword-search',
          url: item.url || '',
          sourceType: item.sourceType || 'unknown',
          queryIntent: item.queryIntent || 'public',
          publishedAt: item.publishedAt || null,
          score: Number(item.score) || 0,
          type: 'support',
          credibility: 3
        }));
    }

    if (method === 'description') {
      return directionResults
        .filter((item) => item.checked)
        .map((item) => ({
          title: item.label,
          content: `建议调查方向：${item.label}`,
          snippet: item.hint || '',
          source: 'description-suggest',
          url: '',
          sourceType: 'unknown',
          queryIntent: 'manual',
          publishedAt: null,
          score: 20,
          type: 'background',
          credibility: 3
        }));
    }

    const scopes = (urlResult?.scopes || []).filter((item) => item.checked);
    const clues = scopes.map((item) => ({
      title: item.label,
      content: `URL建议调查范围：${item.label}`,
          snippet: item.label,
      source: 'url-analyze',
      url: urlResult?.url || urlInput,
      sourceType: 'unknown',
      queryIntent: 'manual',
      publishedAt: urlResult?.publishedAt || null,
      score: 24,
      type: 'background',
      credibility: 3
    }));

    if (urlResult?.pageTitle || urlResult?.topic) {
      clues.unshift({
        title: urlResult?.pageTitle || 'URL识别结果',
        content: `URL识别结果：${urlResult?.topic || ''}`.trim(),
          snippet: urlResult?.topic || '',
        source: urlResult?.subject || 'url-analyze',
        url: urlResult?.url || urlInput,
        sourceType: 'unknown',
        queryIntent: 'manual',
        publishedAt: urlResult?.publishedAt || null,
        score: 32,
        type: 'key',
        credibility: 4
      });
    }

    return clues;
  };

  const buildIntakeMeta = () => {
    if (method === 'keyword') {
      return {
        query: keywordQuery,
        selectedCount: selectedKeywordCount
      };
    }

    if (method === 'description') {
      return {
        description: descriptionInput,
        directions: directionResults.filter((item) => item.checked).map((item) => item.label)
      };
    }

    return {
      url: urlResult?.url || urlInput,
      pageType: urlResult?.pageType || '',
      subject: urlResult?.subject || '',
      topic: urlResult?.topic || '',
      scopes: (urlResult?.scopes || []).filter((item) => item.checked).map((item) => item.label)
    };
  };

  const handleCreate = async (event) => {
    event.preventDefault();

    if (!title.trim()) {
      setLocalError('请先填写案件标题。');
      return;
    }

    const keywords = mergeKeywords(parseKeywordsText(keywordsText));
    if (keywords.length === 0) {
      setLocalError('请至少填写一个关键词。');
      return;
    }

    setLocalError('');
    setSubmitting(true);

    try {
      const created = await createCase({
        title: title.trim(),
        description: description.trim(),
        keywords,
        timeRange,
        method,
        seedClues: buildSeedClues(),
        intakeMeta: buildIntakeMeta()
      });

      await startInvestigation(created.id, { templateType });
      window.localStorage.removeItem(DRAFT_KEY);
      onCreated?.(created.id);
      onClose();
    } catch {
      setLocalError('创建或启动调查失败，请检查后端是否运行。');
    } finally {
      setSubmitting(false);
    }
  };

  const stepProgress = Math.round((step / 3) * 100);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/78 p-4 backdrop-blur-sm">
      <form className="ui-card ui-enter max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-[1.75rem] border-slate-800/90 bg-slate-950/96 p-6 text-slate-100 shadow-[0_32px_80px_rgba(2,6,23,0.48)]" onSubmit={handleCreate}>
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="ui-eyebrow">Case Intake</p>
            <h2 className="ui-title-glow mt-2 text-2xl font-bold text-slate-100">手动立案（增强模式）</h2>
            <p className="text-sm text-slate-400">三步完成：输入线索 → 预分析勾选 → 确认立案。</p>
          </div>
          <button type="button" className="ui-btn ui-btn-secondary" onClick={onClose}>
            关闭
          </button>
        </div>

        <div className="mb-6 flex flex-wrap gap-3 rounded-2xl border border-slate-800 bg-slate-900/80 p-3">
          <StepBadge index="1" label="输入方式" active={step === 1} done={step > 1} />
          <StepBadge index="2" label="预分析" active={step === 2} done={step > 2} />
          <StepBadge index="3" label="确认立案" active={step === 3} done={false} />
        </div>

        <div className="mb-6 h-2 overflow-hidden rounded-full bg-slate-800">
          <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${stepProgress}%` }} />
        </div>

        {step === 1 ? (
          <div className="space-y-4">
            <label className="block text-sm font-semibold text-slate-300">立案方式</label>
            <select
              value={method}
              onChange={(event) => {
                setMethod(event.target.value);
                setAnalysisError('');
                setLocalError('');
              }}
              className="ui-input"
            >
              <option value="keyword">关键词搜索</option>
              <option value="description">事件描述</option>
              <option value="url">URL导入</option>
            </select>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="text-sm text-slate-300">
                时间范围
                <select
                  value={timePreset}
                  onChange={(event) => setTimePreset(event.target.value)}
                  className="ui-input mt-1"
                >
                  <option value="past7days">过去 7 天</option>
                  <option value="past30days">过去 30 天</option>
                  <option value="custom">自定义</option>
                </select>
              </label>

              {timePreset === 'custom' ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-sm text-slate-300">
                    开始日期
                    <input
                      type="date"
                      value={customRange.start}
                      onChange={(event) => setCustomRange((prev) => ({ ...prev, start: event.target.value }))}
                      className="ui-input mt-1"
                    />
                  </label>
                  <label className="text-sm text-slate-300">
                    结束日期
                    <input
                      type="date"
                      value={customRange.end}
                      onChange={(event) => setCustomRange((prev) => ({ ...prev, end: event.target.value }))}
                      className="ui-input mt-1"
                    />
                  </label>
                </div>
              ) : (
                <div className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-400">
                  当前范围：{timeRange.start} 至 {timeRange.end}
                </div>
              )}
            </div>

            {method === 'keyword' ? (
              <label className="block text-sm text-slate-300">
                输入关键词
                <input
                  value={keywordQuery}
                  onChange={(event) => setKeywordQuery(event.target.value)}
                  placeholder="例如：OpenAI GPT-5.4"
                  className="ui-input mt-1"
                />
              </label>
            ) : null}

            {method === 'description' ? (
              <label className="block text-sm text-slate-300">
                描述你想调查的事件
                <textarea
                  value={descriptionInput}
                  onChange={(event) => setDescriptionInput(event.target.value)}
                  rows={4}
                  placeholder="例如：我想了解某模型发布后的性能、价格和社区反馈变化"
                  className="ui-input mt-1"
                />
              </label>
            ) : null}

            {method === 'url' ? (
              <label className="block text-sm text-slate-300">
                粘贴相关 URL
                <input
                  value={urlInput}
                  onChange={(event) => setUrlInput(event.target.value)}
                  placeholder="https://openai.com/..."
                  className="ui-input mt-1"
                />
              </label>
            ) : null}

            {analyzing ? (
              <div className="rounded-xl border border-cyan-500/35 bg-slate-900/75 p-4">
                <p className="mb-3 text-xs text-cyan-200">正在进行预分析，请稍候...</p>
                <div className="space-y-2">
                  <div className="ui-skeleton h-4 w-2/3 rounded" />
                  <div className="ui-skeleton h-4 w-5/6 rounded" />
                  <div className="ui-skeleton h-20 rounded-xl" />
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {step === 2 ? (
          <div className="space-y-4">
            {method === 'keyword' ? (
              <>
                <div className="space-y-2">
                  <p className="text-sm text-slate-400">
                    搜索结果：共 {keywordResults.length} 条，可见 {visibleKeywordResults.length} 条，已选 {selectedKeywordCount} 条
                  </p>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="ui-btn ui-btn-secondary">
                      来源
                      <select
                        value={keywordSourceFilter}
                        onChange={(event) => setKeywordSourceFilter(event.target.value)}
                        className="ml-1 border-none bg-transparent text-xs text-slate-100 outline-none"
                      >
                        <option value="all">全部</option>
                        {keywordSourceOptions.map((value) => (
                          <option key={value} value={value}>{sourceTypeLabel(value)}</option>
                        ))}
                      </select>
                    </label>

                    <label className="ui-btn ui-btn-secondary">
                      意图
                      <select
                        value={keywordIntentFilter}
                        onChange={(event) => setKeywordIntentFilter(event.target.value)}
                        className="ml-1 border-none bg-transparent text-xs text-slate-100 outline-none"
                      >
                        <option value="all">全部</option>
                        {keywordIntentOptions.map((value) => (
                          <option key={value} value={value}>{queryIntentLabel(value)}</option>
                        ))}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        setKeywordResults((prev) =>
                          prev.map((item) => (keywordMatcher(item) ? { ...item, checked: true } : item))
                        )
                      }
                      className="ui-btn ui-btn-secondary"
                    >
                      全选可见
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setKeywordResults((prev) =>
                          prev.map((item) => (keywordMatcher(item) ? { ...item, checked: !item.checked } : item))
                        )
                      }
                      className="ui-btn ui-btn-secondary"
                    >
                      反选可见
                    </button>
                  </div>
                </div>

                <div className="max-h-72 space-y-2 overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 p-3">
                  {visibleKeywordResults.length === 0 ? (
                    <p className="text-xs text-slate-500">当前筛选条件下暂无结果。</p>
                  ) : visibleKeywordResults.map((item) => (
                    <label key={item.id} className="block rounded-lg border border-slate-700 bg-slate-950/80 p-3 text-sm">
                      <div className="mb-1 flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(item.checked)}
                          onChange={(event) => updateKeywordChecked(item.id, event.target.checked)}
                          className="mt-0.5"
                        />
                        <div>
                          <p className="font-medium text-slate-100">{item.title}</p>
                          <p className="text-xs text-slate-500">
                            {item.source || 'unknown'} · {sourceTypeLabel(item.sourceType)} · 意图 {queryIntentLabel(item.queryIntent)} · 评分 {item.score ?? 0}
                          </p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-400">{item.snippet || '暂无摘要'}</p>
                      <p className="mt-1 text-[11px] text-slate-500">发布时间：{item.publishedAt || '-'}</p>
                    </label>
                  ))}
                </div>
              </>
            ) : null}

            {method === 'description' ? (
              <>
                <p className="text-sm text-slate-400">AI建议的调查方向（可多选）：已选 {selectedDirectionCount} 项</p>
                <div className="space-y-2 rounded-lg border border-slate-700 bg-slate-900 p-3">
                  {directionResults.map((item) => (
                    <label key={item.id} className="block rounded-lg border border-slate-700 bg-slate-950/80 p-3 text-sm">
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(item.checked)}
                          onChange={(event) => updateDirectionChecked(item.id, event.target.checked)}
                          className="mt-0.5"
                        />
                        <div>
                          <p className="font-medium text-slate-100">{item.label}</p>
                          <p className="text-xs text-slate-500">{item.hint}</p>
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              </>
            ) : null}

            {method === 'url' && urlResult ? (
              <>
                <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-sm text-slate-300">
                  <p>类型：{urlResult.pageType || '-'}</p>
                  <p>主体：{urlResult.subject || '-'}</p>
                  <p>主题：{urlResult.topic || '-'}</p>
                  <p>发布时间：{urlResult.publishedAt || '-'}</p>
                </div>

                <p className="text-sm text-slate-400">建议调查范围（可多选）：已选 {selectedScopeCount} 项</p>
                <div className="space-y-2 rounded-lg border border-slate-700 bg-slate-900 p-3">
                  {(urlResult.scopes || []).map((item) => (
                    <label key={item.id} className="block rounded-lg border border-slate-700 bg-slate-950/80 p-3 text-sm text-slate-200">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={Boolean(item.checked)}
                          onChange={(event) => updateScopeChecked(item.id, event.target.checked)}
                        />
                        <span>{item.label}</span>
                      </div>
                    </label>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <label className="block text-sm text-slate-300">
              案件标题
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="ui-input mt-1"
              />
            </label>

            <label className="block text-sm text-slate-300">
              案件描述
              <textarea
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                rows={4}
                className="ui-input mt-1"
              />
            </label>

            <label className="block text-sm text-slate-300">
              关键词（逗号或空格分隔）
              <input
                value={keywordsText}
                onChange={(event) => setKeywordsText(event.target.value)}
                className="ui-input mt-1"
              />
            </label>

            <label className="block text-sm text-slate-300">
              报告模板
              <select
                value={templateOptions.some((item) => item.value === templateType) ? templateType : ''}
                onChange={(event) => setTemplateType(event.target.value)}
                className="ui-input mt-1"
              >
                {templateOptions.length === 0 ? <option value="">模板加载中...</option> : null}
                {templateOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>

            <div className="rounded-lg border border-slate-700 bg-slate-900 p-3 text-xs text-slate-400">
              <p>方式：{method}</p>
              <p>时间范围：{timeRange.start} 至 {timeRange.end}</p>
              <p>预置线索数：{buildSeedClues().length}</p>
              <p>报告模板：{selectedTemplateLabel}</p>
            </div>
          </div>
        ) : null}

        {analysisError ? <p className="mt-4 text-sm text-rose-400">{analysisError}</p> : null}
        {localError ? <p className="mt-4 text-sm text-rose-400">{localError}</p> : null}

        <div className="mt-6 flex items-center justify-between gap-3">
          <div className="flex gap-2">
            {step > 1 ? (
              <button type="button" onClick={() => setStep((prev) => Math.max(1, prev - 1))} className="ui-btn ui-btn-secondary">
                上一步
              </button>
            ) : null}
          </div>

          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="ui-btn ui-btn-secondary">
              取消
            </button>

            {step === 1 ? (
              <button
                type="button"
                onClick={handleNextFromStepOne}
                disabled={analyzing}
                className="ui-btn ui-btn-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {analyzing ? '分析中...' : '下一步：预分析'}
              </button>
            ) : null}

            {step === 2 ? (
              <button
                type="button"
                onClick={handleNextFromStepTwo}
                className="ui-btn ui-btn-primary"
              >
                下一步：确认立案
              </button>
            ) : null}

            {step === 3 ? (
              <button
                type="submit"
                disabled={submitting}
                className="ui-btn ui-btn-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                {submitting ? '处理中...' : '创建并启动调查'}
              </button>
            ) : null}
          </div>
        </div>
      </form>
    </div>
  );
}







