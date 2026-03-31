import { useEffect, useMemo, useState } from 'react';
import { AutoCaseManager } from './components/AutoCaseManager';
import { CaseDetail } from './components/CaseDetail';
import { CaseList } from './components/CaseList';
import { CreateCase } from './components/CreateCase';
import { ReportView } from './components/ReportView';
import { useCaseStore } from './store/caseStore';

function navClass(active, disabled = false) {
  if (disabled) {
    return 'cursor-not-allowed border border-transparent bg-transparent text-slate-600';
  }

  if (active) {
    return 'border border-cyan-500/30 bg-cyan-500/10 text-cyan-200 shadow-[0_0_16px_rgba(34,211,238,0.12)]';
  }

  return 'border border-transparent bg-transparent text-slate-400 hover:border-slate-800 hover:bg-slate-900/70 hover:text-slate-200';
}

function viewLabel(view, selectedCaseId) {
  if (view === 'detail') {
    return selectedCaseId ? `调查简报 #${selectedCaseId}` : '调查简报';
  }

  if (view === 'report') {
    return selectedCaseId ? `研判报告 #${selectedCaseId}` : '研判报告';
  }

  if (view === 'auto') {
    return '规则管理';
  }

  return '总览';
}

export default function App() {
  const [view, setView] = useState('list');
  const [selectedCaseId, setSelectedCaseId] = useState(null);
  const [showCreate, setShowCreate] = useState(false);
  const [commandSearch, setCommandSearch] = useState('');

  const { currentCase, listFilter, setListFilter, fetchCases } = useCaseStore((state) => ({
    currentCase: state.currentCase,
    listFilter: state.listFilter,
    setListFilter: state.setListFilter,
    fetchCases: state.fetchCases
  }));

  useEffect(() => {
    setCommandSearch(listFilter.search || '');
  }, [listFilter.search]);

  const reportReady = currentCase?.id === selectedCaseId && currentCase?.status === 'completed';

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

    const keywordText = listFilter.search ? `关键词：${listFilter.search}` : '未设置关键词';
    return `${statusText} · ${archivedText} · ${keywordText}`;
  }, [listFilter.archived, listFilter.search, listFilter.status]);

  const applyFilter = (partial, immediate = true) => {
    const next = {
      ...listFilter,
      ...partial
    };

    setListFilter(next);

    if (immediate) {
      fetchCases(next);
    }
  };

  const submitSearch = () => {
    const nextSearch = commandSearch.trim();
    if (view !== 'list') {
      setView('list');
    }
    applyFilter({ search: nextSearch }, true);
  };

  const resetFilters = () => {
    const next = {
      archived: 'exclude',
      status: 'all',
      search: ''
    };

    setCommandSearch('');
    setListFilter(next);
    fetchCases(next);
  };

  const openCase = (caseId) => {
    setSelectedCaseId(caseId);
    setView('detail');
  };

  const openReport = (caseId) => {
    setSelectedCaseId(caseId);
    setView('report');
  };

  return (
    <div className="relative min-h-screen bg-transparent text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-slate-950/92 backdrop-blur-xl">
        <div className="mx-auto flex w-full max-w-[1480px] items-center justify-between gap-4 px-4 py-3">
          <div className="flex min-w-0 items-center gap-6">
            <button type="button" onClick={() => setView('list')} className="text-left">
              <p className="font-['JetBrains_Mono',monospace] text-lg tracking-[0.3em] text-cyan-300">MYCROFT</p>
              <p className="text-[11px] uppercase tracking-[0.28em] text-slate-500">多智能体研判中枢</p>
            </button>

            <nav className="hidden items-center gap-2 lg:flex">
              <button type="button" onClick={() => setView('list')} className={`rounded-lg px-3 py-2 text-sm transition ${navClass(view === 'list')}`}>
                总览
              </button>
              <button type="button" onClick={() => setView(selectedCaseId ? 'detail' : 'list')} className={`rounded-lg px-3 py-2 text-sm transition ${navClass(view === 'detail', !selectedCaseId)}`}>
                协作流
              </button>
              <button type="button" onClick={() => selectedCaseId && setView('report')} className={`rounded-lg px-3 py-2 text-sm transition ${navClass(view === 'report', !selectedCaseId)}`}>
                报告中心
              </button>
              <button type="button" onClick={() => setView('auto')} className={`rounded-lg px-3 py-2 text-sm transition ${navClass(view === 'auto')}`}>
                规则管理
              </button>
            </nav>
          </div>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-3">
            <div className="hidden min-w-[280px] max-w-[360px] flex-1 items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/80 px-3 py-2 md:flex">
              <input
                value={commandSearch}
                onChange={(event) => setCommandSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    submitSearch();
                  }
                }}
                placeholder="搜索调查任务/报告/线索 ID..."
                className="w-full border-0 bg-transparent text-sm text-slate-200 outline-none placeholder:text-slate-600"
              />
              <button type="button" onClick={submitSearch} className="rounded-md border border-slate-700 px-2 py-1 text-xs text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-200">
                搜索
              </button>
            </div>

            <button type="button" onClick={() => setView('auto')} className="ui-btn ui-btn-secondary hidden sm:inline-flex">
              自动监听
            </button>
            <button type="button" onClick={() => setShowCreate(true)} className="ui-btn ui-btn-primary">
              新建调查
            </button>
            <div className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-900 font-['JetBrains_Mono',monospace] text-[11px] text-slate-300">
              OP
            </div>
          </div>
        </div>

        <div className="mx-auto flex w-full max-w-[1480px] flex-wrap items-center gap-2 px-4 pb-3 text-xs">
          <span className="rounded-full border border-cyan-500/25 bg-cyan-500/10 px-3 py-1 text-cyan-200">
            {viewLabel(view, selectedCaseId)}
          </span>
          <span className="rounded-full border border-slate-800 bg-slate-900/85 px-3 py-1 text-slate-400">当前筛选：{filterSummary}</span>
          <span className="rounded-full border border-slate-800 bg-slate-900/85 px-3 py-1 text-slate-500">工作模式：调查编排</span>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1480px] px-4 py-6">
        {view === 'list' ? (
          <CaseList
            onSelectCase={openCase}
            onOpenReport={openReport}
            onOpenCreate={() => setShowCreate(true)}
            onOpenAuto={() => setView('auto')}
            listFilter={listFilter}
            commandSearch={commandSearch}
            setCommandSearch={setCommandSearch}
            onSubmitSearch={submitSearch}
            onResetFilters={resetFilters}
            onApplyFilter={applyFilter}
          />
        ) : null}

        {view === 'auto' ? (
          <div className="space-y-4">
            <button type="button" onClick={() => setView('list')} className="ui-btn ui-btn-secondary">
              返回总览
            </button>
            <AutoCaseManager />
          </div>
        ) : null}

        {view === 'detail' && selectedCaseId ? (
          <div className="space-y-4">
            <div className="flex gap-3">
              <button type="button" onClick={() => setView('list')} className="ui-btn ui-btn-secondary">
                返回总览
              </button>

              <button
                type="button"
                onClick={() => reportReady && setView('report')}
                disabled={!reportReady}
                className="ui-btn ui-btn-primary disabled:cursor-not-allowed disabled:opacity-50"
              >
                {reportReady ? '查看报告' : '报告生成中'}
              </button>
            </div>

            <CaseDetail
              caseId={selectedCaseId}
              onOpenReport={() => reportReady && setView('report')}
            />
          </div>
        ) : null}

        {view === 'report' && selectedCaseId ? (
          <ReportView caseId={selectedCaseId} onBack={() => setView('detail')} />
        ) : null}
      </main>

      {showCreate ? (
        <CreateCase
          onClose={() => setShowCreate(false)}
          onCreated={(caseId) => {
            setSelectedCaseId(caseId);
            setView('detail');
          }}
        />
      ) : null}
    </div>
  );
}

