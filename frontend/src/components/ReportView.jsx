import { useCallback, useEffect, useMemo, useState } from 'react';
import { useCaseStore } from '../store/caseStore';
import { formatDateTime, getTruthMeta } from '../utils/labels';
import { ReasoningGraph } from './ReasoningGraph';

const REPORT_SECTIONS = [
  { id: 'summary', title: '执行摘要' },
  { id: 'background', title: '事件背景' },
  { id: 'technicalAnalysis', title: '技术分析' },
  { id: 'businessAnalysis', title: '商业分析' },
  { id: 'truthAnalysis', title: '真相揭秘' },
  { id: 'reasoning', title: '推理链' },
  { id: 'impact', title: '影响分析' },
  { id: 'conclusion', title: '结论' }
];

function Section({ id, title, content, variant = 'default', index = 0 }) {
  const sectionClassName =
    variant === 'featured'
      ? 'rounded-3xl border border-cyan-500/40 bg-gradient-to-br from-cyan-900/20 via-slate-900/82 to-slate-900/86 p-5 shadow-soft'
      : 'rounded-3xl border border-slate-700 bg-slate-900/72 p-5 shadow-soft';

  return (
    <section id={id} className={sectionClassName}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-slate-100">{title}</h3>
        <span className="rounded-full border border-slate-700 bg-slate-900/90 px-2 py-1 text-[11px] text-slate-400">#{index + 1}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm leading-7 text-slate-300">{content}</p>
    </section>
  );
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeReasoningItem(item, index) {
  if (typeof item === 'string') {
    const step = item.trim();

    if (!step) {
      return null;
    }

    return {
      step,
      certainty: null,
      evidence: '',
      key: `reasoning-text-${index}`
    };
  }

  if (!item || typeof item !== 'object') {
    return null;
  }

  const step = String(item.step || item.text || '').trim();
  if (!step) {
    return null;
  }

  const certainty = Number(item.certainty);
  const evidence = String(item.evidence || '').trim();

  return {
    step,
    certainty: Number.isFinite(certainty) ? Math.max(0, Math.min(100, Math.round(certainty))) : null,
    evidence,
    key: `reasoning-object-${index}-${step.slice(0, 24)}`
  };
}

function getReasoningDisplay(reasoning) {
  return (Array.isArray(reasoning) ? reasoning : [])
    .map((item, index) => normalizeReasoningItem(item, index))
    .filter(Boolean);
}

function formatReasoningLine(item) {
  if (!item) {
    return '';
  }

  const certaintyText = item.certainty !== null ? `（确定性：${item.certainty}%）` : '';
  const evidenceText = item.evidence ? `；证据：${item.evidence}` : '';
  return `${item.step}${certaintyText}${evidenceText}`;
}

function getConfidenceText(confidence) {
  const numeric = Number(confidence);
  if (!Number.isFinite(numeric)) {
    return '-';
  }

  return `${Math.max(0, Math.min(100, Math.round(numeric)))}%`;
}

function truthLevelHint(level) {
  if (level === 'verified') {
    return '多源线索交叉支持，结论可信度高，可作为决策主依据。';
  }

  if (level === 'partial') {
    return '部分线索一致但仍有空白，建议结合后续监测持续校准。';
  }

  if (level === 'hype') {
    return '传播热度高于证据质量，需谨慎解读并优先补证。';
  }

  return '当前证据不足，建议继续收集关键来源后再下结论。';
}

function extractHighlights(report) {
  const buckets = [report?.summary, report?.truthAnalysis, report?.conclusion];
  const seen = new Set();
  const highlights = [];

  for (const bucket of buckets) {
    const sentences = String(bucket || '')
      .split(/[。！？!?.;；\n]+/)
      .map((item) => item.trim())
      .filter((item) => item.length >= 8);

    for (const sentence of sentences) {
      const key = sentence.toLowerCase();
      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      highlights.push(sentence);

      if (highlights.length >= 4) {
        return highlights;
      }
    }
  }

  return highlights;
}

function pickActiveSection() {
  let fallback = REPORT_SECTIONS[0].id;

  for (const section of REPORT_SECTIONS) {
    const target = document.getElementById(section.id);
    if (!target) {
      continue;
    }

    const top = target.getBoundingClientRect().top;
    if (top <= 170) {
      fallback = section.id;
    }
  }

  return fallback;
}

function statCardClass(theme) {
  if (theme === 'cyan') return 'border-cyan-500/35 text-cyan-200';
  if (theme === 'amber') return 'border-amber-500/35 text-amber-200';
  if (theme === 'emerald') return 'border-emerald-500/35 text-emerald-200';
  if (theme === 'violet') return 'border-violet-500/35 text-violet-200';
  return 'border-slate-600 text-slate-200';
}

export function ReportView({ caseId, onBack = null }) {
  const currentCase = useCaseStore((state) => state.currentCase);
  const cases = useCaseStore((state) => state.cases);
  const fetchReport = useCaseStore((state) => state.fetchReport);
  const fetchReportMarkdown = useCaseStore((state) => state.fetchReportMarkdown);
  const fetchReasoningGraph = useCaseStore((state) => state.fetchReasoningGraph);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [report, setReport] = useState(null);

  const [graph, setGraph] = useState(null);
  const [graphLoading, setGraphLoading] = useState(false);
  const [graphError, setGraphError] = useState('');
  const [reasoningView, setReasoningView] = useState('graph');
  const [activeSection, setActiveSection] = useState('summary');

  const loadReasoningGraph = useCallback(
    async (options = { silent: false }) => {
      if (!options.silent) {
        setGraphLoading(true);
      }

      setGraphError('');

      try {
        const data = await fetchReasoningGraph(caseId);
        setGraph(data);

        if (!Array.isArray(data?.nodes) || data.nodes.length === 0) {
          setReasoningView('list');
        }
      } catch {
        setGraphError('推理图加载失败，已回退到列表视图。');
        setReasoningView('list');
      } finally {
        if (!options.silent) {
          setGraphLoading(false);
        }
      }
    },
    [caseId, fetchReasoningGraph]
  );

  const loadReport = useCallback(
    async (options = { silent: false }) => {
      if (!options.silent) {
        setLoading(true);
      }

      setError('');

      try {
        const data = await fetchReport(caseId);
        setReport(data);
        loadReasoningGraph({ silent: true }).catch(() => {});
      } catch {
        setError('报告尚未生成，请稍后重试。');
      } finally {
        if (!options.silent) {
          setLoading(false);
        }
      }
    },
    [caseId, fetchReport, loadReasoningGraph]
  );

  useEffect(() => {
    setReport(null);
    setError('');
    setLoading(true);

    setGraph(null);
    setGraphError('');
    setGraphLoading(false);
    setReasoningView('graph');
    setActiveSection('summary');

    let disposed = false;

    const init = async () => {
      if (!disposed) {
        await loadReport();
      }
    };

    init();

    return () => {
      disposed = true;
    };
  }, [caseId, loadReport]);

  useEffect(() => {
    if (report) {
      return;
    }

    const timer = setInterval(() => {
      loadReport({ silent: true });
    }, 10000);

    return () => {
      clearInterval(timer);
    };
  }, [report, loadReport]);

  useEffect(() => {
    if (!report) {
      return;
    }

    const syncActiveSection = () => {
      setActiveSection(pickActiveSection());
    };

    syncActiveSection();
    window.addEventListener('scroll', syncActiveSection, { passive: true });

    return () => {
      window.removeEventListener('scroll', syncActiveSection);
    };
  }, [report, reasoningView]);

  const truthMeta = useMemo(() => getTruthMeta(report?.truthLevel), [report?.truthLevel]);
  const reasoningItems = useMemo(() => getReasoningDisplay(report?.reasoning), [report?.reasoning]);
  const confidenceText = useMemo(() => getConfidenceText(report?.confidence), [report?.confidence]);
  const highlights = useMemo(() => extractHighlights(report), [report]);

  const keyConclusion = useMemo(() => {
    if (highlights.length > 0) {
      return highlights[0];
    }

    const candidate = String(report?.conclusion || '')
      .split(/[。！？!?.;；\n]+/)
      .map((item) => item.trim())
      .find((item) => item.length >= 8);

    return candidate || '当前暂无可提炼关键结论，请结合各章节继续研判。';
  }, [highlights, report?.conclusion]);

  const caseTitle = useMemo(() => {
    const reportTitle = String(report?.meta?.caseTitle || '').trim();
    if (reportTitle) {
      return reportTitle;
    }

    if (currentCase && String(currentCase.id) === String(caseId)) {
      return String(currentCase.title || '').trim();
    }

    const matchedCase = Array.isArray(cases) ? cases.find((item) => String(item.id) === String(caseId)) : null;
    return String(matchedCase?.title || '').trim();
  }, [caseId, cases, currentCase, report?.meta?.caseTitle]);

  const generatedAt = report?.meta?.generatedAt || '';
  const templateId = report?.templateId || '-';
  const templateTitle = report?.meta?.templateTitle || '-';

  const activeIndex = useMemo(() => REPORT_SECTIONS.findIndex((item) => item.id === activeSection), [activeSection]);
  const readProgress = useMemo(() => {
    if (activeIndex < 0) {
      return 0;
    }

    return Math.round(((activeIndex + 1) / REPORT_SECTIONS.length) * 100);
  }, [activeIndex]);

  const exportMarkdown = useCallback(async () => {
    if (!caseId) {
      return;
    }

    const content = await fetchReportMarkdown(caseId);
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `case-${caseId}-report.md`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  }, [caseId, fetchReportMarkdown]);

  const exportPdf = useCallback(() => {
    if (!report) {
      return;
    }

    const popup = window.open('', '_blank');
    if (!popup) {
      return;
    }

    const reasoningText = reasoningItems.map((item) => `- ${formatReasoningLine(item)}`).join('\n');

    const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>案件报告</title>
  <style>
    body { font-family: 'Microsoft YaHei', sans-serif; padding: 28px; color: #0f172a; line-height: 1.6; }
    h1, h2 { margin: 0 0 12px; }
    h2 { margin-top: 20px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
    .meta { margin: 10px 0 16px; color: #334155; font-size: 14px; }
    .block { white-space: pre-wrap; }
  </style>
</head>
<body>
  <h1>调查报告</h1>
  <div class="meta">案件ID：${escapeHtml(caseId)} ｜ 模板：${escapeHtml(templateTitle)} (${escapeHtml(templateId)}) ｜ 生成时间：${escapeHtml(formatDateTime(generatedAt))}</div>
  <div class="meta">炒作指数：${escapeHtml(report.hypeScore)} / 100 ｜ 真相等级：${escapeHtml(truthMeta.label)} ｜ 可信度：${escapeHtml(confidenceText)}</div>
  <h2>执行摘要</h2><div class="block">${escapeHtml(report.summary)}</div>
  <h2>事件背景</h2><div class="block">${escapeHtml(report.background)}</div>
  <h2>技术分析</h2><div class="block">${escapeHtml(report.technicalAnalysis)}</div>
  <h2>商业分析</h2><div class="block">${escapeHtml(report.businessAnalysis)}</div>
  <h2>真相揭秘</h2><div class="block">${escapeHtml(report.truthAnalysis)}</div>
  <h2>推理链</h2><div class="block">${escapeHtml(reasoningText)}</div>
  <h2>影响分析</h2><div class="block">${escapeHtml(report.impact)}</div>
  <h2>结论</h2><div class="block">${escapeHtml(report.conclusion)}</div>
</body>
</html>`;

    popup.document.open();
    popup.document.write(html);
    popup.document.close();
    popup.focus();
    popup.print();
  }, [caseId, confidenceText, generatedAt, reasoningItems, report, templateId, templateTitle, truthMeta.label]);

  const printReport = useCallback(() => {
    window.print();
  }, []);

  const jumpToSection = useCallback((sectionId) => {
    const target = document.getElementById(sectionId);
    if (!target) {
      return;
    }

    setActiveSection(sectionId);
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  if (loading && !report) {
    return <div className="rounded-3xl border border-slate-700 bg-slate-900/70 p-6 text-slate-200 shadow-soft">正在加载报告...</div>;
  }

  if (error && !report) {
    return (
      <div className="rounded-3xl border border-amber-700 bg-amber-900/30 p-6 text-amber-200 shadow-soft">
        <p>{error}</p>
        <button
          type="button"
          onClick={() => loadReport()}
          className="mt-3 rounded-xl bg-amber-500 px-3 py-2 text-sm font-semibold text-slate-900"
        >
          立即重试
        </button>
      </div>
    );
  }

  if (!report) {
    return null;
  }

  return (
    <div className="space-y-5">
      <header className="rounded-3xl border border-cyan-500/35 bg-slate-900/82 p-5 shadow-soft">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-cyan-300/80">Analysis Terminal</p>
            <h2 className="text-2xl font-bold text-slate-100">{caseTitle || '未命名案件'} · 报告终端</h2>
            <p className="mt-1 text-xs text-slate-400">案件 #{caseId} · 模板 {templateTitle} ({templateId}) · 生成于 {formatDateTime(generatedAt)}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {typeof onBack === 'function' ? (
              <button type="button" onClick={onBack} className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200">
                返回案件详情
              </button>
            ) : null}
            <button type="button" onClick={exportMarkdown} className="rounded-xl bg-cyan-600 px-3 py-2 text-sm font-semibold text-white">
              导出 Markdown
            </button>
            <button type="button" onClick={exportPdf} className="rounded-xl bg-slate-700 px-3 py-2 text-sm text-slate-100">
              导出 PDF
            </button>
            <button type="button" onClick={printReport} className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200">
              打印
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <div className={`rounded-2xl border bg-slate-950/55 p-3 text-xs ${statCardClass('cyan')}`}>
            <p className="text-slate-400">真相等级</p>
            <p className={`mt-1 inline-flex rounded-full px-2 py-1 text-xs ${truthMeta.className}`}>{truthMeta.label}</p>
          </div>
          <div className={`rounded-2xl border bg-slate-950/55 p-3 text-xs ${statCardClass('amber')}`}>
            <p className="text-slate-400">炒作指数</p>
            <p className="mt-1 text-lg font-semibold">{report.hypeScore}/100</p>
          </div>
          <div className={`rounded-2xl border bg-slate-950/55 p-3 text-xs ${statCardClass('emerald')}`}>
            <p className="text-slate-400">可信度</p>
            <p className="mt-1 text-lg font-semibold">{confidenceText}</p>
          </div>
          <div className={`rounded-2xl border bg-slate-950/55 p-3 text-xs ${statCardClass('violet')}`}>
            <p className="text-slate-400">推理步骤</p>
            <p className="mt-1 text-lg font-semibold">{reasoningItems.length}</p>
          </div>
          <div className="rounded-2xl border border-slate-700 bg-slate-950/55 p-3 text-xs text-slate-200">
            <p className="text-slate-400">阅读进度</p>
            <p className="mt-1 text-lg font-semibold">{readProgress}%</p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl border border-cyan-500/35 bg-cyan-500/8 p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2 text-xs text-cyan-200">
            <span className="rounded-full border border-cyan-500/45 bg-cyan-500/12 px-2 py-1">关键结论</span>
            <span className="text-slate-300">建议先读这一段，再进入各章节细节</span>
          </div>
          <p className="text-sm text-slate-100">{keyConclusion}</p>
        </div>
      </header>

      <div className="grid gap-5 xl:grid-cols-[230px_minmax(0,1fr)_320px]">
        <aside className="rounded-3xl border border-slate-700 bg-slate-900/75 p-4 shadow-soft xl:sticky xl:top-24 xl:h-fit">
          <h3 className="mb-3 text-sm font-semibold text-slate-100">章节导航</h3>
          <div className="space-y-2 text-sm">
            {REPORT_SECTIONS.map((section, index) => (
              <button
                type="button"
                key={section.id}
                onClick={() => jumpToSection(section.id)}
                className={`w-full rounded-xl border px-3 py-2 text-left transition-colors ${
                  activeSection === section.id
                    ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200'
                    : 'border-slate-700 bg-slate-800/70 text-slate-200 hover:border-cyan-500/40'
                }`}
              >
                <span className="mr-2 text-xs text-slate-400">{index + 1}.</span>
                {section.title}
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-slate-700 bg-slate-950/55 p-3 text-xs">
            <div className="mb-1 flex items-center justify-between text-slate-400">
              <span>阅读进度</span>
              <span>{readProgress}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-800">
              <div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${readProgress}%` }} />
            </div>
          </div>
        </aside>

        <main className="space-y-4">
          <Section id="summary" title="执行摘要" content={report.summary} variant="featured" index={0} />
          <Section id="background" title="事件背景" content={report.background} index={1} />
          <Section id="technicalAnalysis" title="技术分析" content={report.technicalAnalysis} index={2} />
          <Section id="businessAnalysis" title="商业分析" content={report.businessAnalysis} index={3} />
          <Section id="truthAnalysis" title="真相揭秘" content={report.truthAnalysis} index={4} />

          <section id="reasoning" className="rounded-3xl border border-slate-700 bg-slate-900/72 p-5 shadow-soft">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-lg font-bold text-slate-100">推理链</h3>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setReasoningView('graph')}
                  className={`rounded-xl px-3 py-1 ${reasoningView === 'graph' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'}`}
                >
                  图谱视图
                </button>
                <button
                  type="button"
                  onClick={() => setReasoningView('list')}
                  className={`rounded-xl px-3 py-1 ${reasoningView === 'list' ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-300'}`}
                >
                  列表视图
                </button>
              </div>
            </div>

            {reasoningView === 'graph' ? (
              <>
                {graphLoading ? <p className="mb-2 text-sm text-slate-400">推理图加载中...</p> : null}
                {graphError ? <p className="mb-2 text-sm text-amber-400">{graphError}</p> : null}
                {!graphLoading && graph && Array.isArray(graph.nodes) && graph.nodes.length > 0 ? (
                  <ReasoningGraph graph={graph} />
                ) : (
                  <div className="rounded-xl bg-slate-800/80 p-4 text-sm text-slate-400">暂无图谱数据，可切换到列表视图查看。</div>
                )}
              </>
            ) : (
              <div className="space-y-2">
                {reasoningItems.length > 0 ? reasoningItems.map((item, index) => (
                  <div key={item.key} className="rounded-xl border border-slate-700 bg-slate-950/55 px-3 py-2 text-sm text-slate-200">
                    <p className="font-semibold text-slate-100">步骤 {index + 1}</p>
                    <p className="mt-1">{item.step}</p>
                    {item.certainty !== null ? <p className="mt-1 text-xs text-slate-400">确定性：{item.certainty}%</p> : null}
                    {item.evidence ? <p className="mt-1 text-xs text-slate-400">证据：{item.evidence}</p> : null}
                  </div>
                )) : <p className="text-sm text-slate-400">暂无推理链数据。</p>}
              </div>
            )}
          </section>

          <Section id="impact" title="影响分析" content={report.impact} index={6} />
          <Section id="conclusion" title="结论" content={report.conclusion} variant="featured" index={7} />
        </main>

        <aside className="space-y-3 rounded-3xl border border-slate-700 bg-slate-900/75 p-4 shadow-soft xl:sticky xl:top-24 xl:h-fit">
          <h3 className="text-sm font-semibold text-slate-100">情报侧栏</h3>

          <div className="space-y-2 text-xs text-slate-300">
            <div className="rounded-xl bg-slate-800/80 px-3 py-2">模板：{templateTitle} ({templateId})</div>
            <div className="rounded-xl bg-slate-800/80 px-3 py-2">生成时间：{formatDateTime(generatedAt)}</div>
            <div className="rounded-xl bg-slate-800/80 px-3 py-2">可信度：{confidenceText}</div>
            <div className="rounded-xl bg-slate-800/80 px-3 py-2">炒作指数：{report.hypeScore}/100</div>
            <div className="rounded-xl bg-slate-800/80 px-3 py-2">等级提示：{truthLevelHint(report?.truthLevel)}</div>
          </div>

          <div className="space-y-2 text-xs">
            <p className="text-slate-400">结论速读</p>
            {highlights.length > 0 ? highlights.map((item, index) => (
              <div key={`highlight-${index + 1}`} className="rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2 text-slate-300">
                {item}
              </div>
            )) : <p className="rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2 text-slate-400">暂无可提炼的结论句。</p>}
          </div>

          <div className="space-y-2 text-xs">
            <p className="text-slate-400">后续增强位</p>
            <div className="rounded-xl border border-dashed border-slate-600 bg-slate-800/60 px-3 py-2 text-slate-400">
              预留：章节引用来源、关键发现卡片、图表摘要、证据映射。
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <button type="button" onClick={exportMarkdown} className="w-full rounded-xl bg-cyan-600 px-3 py-2 text-sm font-semibold text-white">
              导出 Markdown
            </button>
            <button type="button" onClick={exportPdf} className="w-full rounded-xl bg-slate-700 px-3 py-2 text-sm text-slate-100">
              导出 PDF
            </button>
            <button type="button" onClick={printReport} className="w-full rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200">
              打印
            </button>
            {typeof onBack === 'function' ? (
              <button type="button" onClick={onBack} className="w-full rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200">
                返回案件详情
              </button>
            ) : null}
          </div>
        </aside>
      </div>

      <div className="sticky bottom-3 z-10 hidden justify-end gap-2 rounded-2xl border border-slate-700 bg-slate-900/90 p-3 shadow-soft md:flex">
        {typeof onBack === 'function' ? (
          <button type="button" onClick={onBack} className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200">
            返回案件详情
          </button>
        ) : null}
        <button type="button" onClick={exportMarkdown} className="rounded-xl bg-cyan-600 px-3 py-2 text-sm font-semibold text-white">
          导出 Markdown
        </button>
        <button type="button" onClick={exportPdf} className="rounded-xl bg-slate-700 px-3 py-2 text-sm text-slate-100">
          导出 PDF
        </button>
        <button type="button" onClick={printReport} className="rounded-xl border border-slate-600 bg-slate-900 px-3 py-2 text-sm text-slate-200">
          打印
        </button>
      </div>
    </div>
  );
}
