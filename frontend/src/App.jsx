import { useEffect, useMemo, useState } from 'react';
import { CaseList } from './components/CaseList';
import { CreateCase } from './components/CreateCase';
import { CaseDetail } from './components/CaseDetail';
import { ReportView } from './components/ReportView';
import { AutoCaseManager } from './components/AutoCaseManager';
import { useCaseStore } from './store/caseStore';

function viewTitle(view, selectedCaseId) {
  if (view === 'auto') {
    return '自动立案控制台';
  }

  if (view === 'detail') {
    return selectedCaseId ? `案件 #${selectedCaseId}` : '案件详情';
  }

  if (view === 'report') {
    return selectedCaseId ? `报告终端 #${selectedCaseId}` : '报告终端';
  }

  return '案件战情首页';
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
    applyFilter({ search: commandSearch.trim() }, true);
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

  const toListView = () => {
    setView('list');
  };

  return (
    <div className="relative min-h-screen bg-transparent text-slate-100">
      <header className="sticky top-0 z-30 border-b border-cyan-500/25 bg-slate-950/92 backdrop-blur-md">
        <div className="mx-auto w-full max-w-[1480px] px-4 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={toListView}
              className="ui-card ui-card-hover rounded-2xl border-cyan-400/35 bg-slate-900/75 px-4 py-2 text-left shadow-soft"
            >
              <p className="text-xs uppercase tracking-[0.22em] text-cyan-300/80">War Room</p>
              <h1 className="text-lg font-bold tracking-wide text-cyan-100">AI侦探社</h1>
            </button>

            {view === 'list' ? (
              <div className="flex min-w-[300px] flex-1 flex-wrap items-center gap-2 rounded-2xl border border-slate-700/80 bg-slate-900/72 p-2">
                <input
                  value={commandSearch}
                  onChange={(event) => setCommandSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') {
                      submitSearch();
                    }
                  }}
                  placeholder="搜索案件标题、关键词、描述..."
                  className="ui-input min-w-[180px] flex-1"
                />

                <select
                  value={listFilter.status}
                  onChange={(event) => applyFilter({ status: event.target.value }, true)}
                  className="ui-input w-auto min-w-[128px]"
                >
                  <option value="all">全部状态</option>
                  <option value="queued">待调查</option>
                  <option value="investigating">调查中</option>
                  <option value="completed">已完成</option>
                  <option value="failed">失败</option>
                </select>

                <select
                  value={listFilter.archived}
                  onChange={(event) => applyFilter({ archived: event.target.value }, true)}
                  className="ui-input w-auto min-w-[128px]"
                >
                  <option value="exclude">仅未归档</option>
                  <option value="only">仅已归档</option>
                  <option value="all">全部（含归档）</option>
                </select>

                <button
                  type="button"
                  onClick={submitSearch}
                  className="ui-btn ui-btn-primary"
                >
                  应用
                </button>

                <button
                  type="button"
                  onClick={resetFilters}
                  className="ui-btn ui-btn-secondary"
                >
                  重置
                </button>
              </div>
            ) : (
              <div className="min-w-[220px] flex-1 rounded-2xl border border-slate-700 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
                当前筛选：{filterSummary}
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toListView}
                className={`ui-btn ${view === 'list' ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
              >
                首页
              </button>

              <button
                type="button"
                onClick={() => setView('auto')}
                className={`ui-btn ${view === 'auto' ? 'ui-btn-primary' : 'ui-btn-secondary'}`}
              >
                自动立案管理
              </button>

              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="ui-btn ui-btn-primary"
              >
                + 手动立案
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-full border border-cyan-500/35 bg-cyan-500/10 px-3 py-1 text-cyan-200">{viewTitle(view, selectedCaseId)}</span>
            <span className="rounded-full border border-slate-700 bg-slate-900/80 px-3 py-1 text-slate-400">情报模式：实时追踪</span>
            <span className="rounded-full border border-slate-700 bg-slate-900/80 px-3 py-1 text-slate-400">范围：全网公开信号</span>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1480px] px-4 py-6">
        {view === 'list' ? (
          <CaseList
            onSelectCase={(caseId) => {
              setSelectedCaseId(caseId);
              setView('detail');
            }}
          />
        ) : null}

        {view === 'auto' ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={toListView}
              className="ui-btn ui-btn-secondary"
            >
              返回案件列表
            </button>
            <AutoCaseManager />
          </div>
        ) : null}

        {view === 'detail' && selectedCaseId ? (
          <div className="space-y-4">
            <div className="flex gap-3">
              <button
                type="button"
                onClick={toListView}
                className="ui-btn ui-btn-secondary"
              >
                返回列表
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

            <CaseDetail caseId={selectedCaseId} />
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


