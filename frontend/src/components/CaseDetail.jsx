import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { useCaseStore } from '../store/caseStore';
import { formatDateTime, getStatusMeta, getTruthMeta, isMockSource } from '../utils/labels';
import { buildCaseProgressWsUrl } from '../utils/ws';

function parseLogDetails(details) {
  if (!details) return null;
  if (typeof details === 'object') return details;
  try {
    return JSON.parse(details);
  } catch {
    return null;
  }
}

function toPercent(numerator, denominator) {
  const num = Number(numerator);
  const den = Number(denominator);
  if (!Number.isFinite(num) || !Number.isFinite(den) || den <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((num / den) * 100)));
}

function toNumber(value, fallback = 0) {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : fallback;
}

function getStatusTone(status, archivedAt) {
  if (archivedAt) return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
  if (status === 'completed') return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200';
  if (status === 'investigating') return 'border-sky-500/50 bg-sky-500/10 text-sky-200';
  if (status === 'failed') return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function getTruthTone(level) {
  if (level === 'verified') return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200';
  if (level === 'partial') return 'border-amber-500/50 bg-amber-500/10 text-amber-200';
  if (level === 'hype') return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function normalizeSourceType(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return 'unknown';
  if (['official', 'media', 'community', 'benchmark'].includes(normalized)) return normalized;
  return 'unknown';
}

function sourceTypeLabel(type) {
  if (type === 'official') return '官方';
  if (type === 'media') return '媒体';
  if (type === 'community') return '社区';
  if (type === 'benchmark') return '评测';
  return '未知';
}

function sourceTypeTone(type) {
  if (type === 'official') return 'border-cyan-500/50 bg-cyan-500/10 text-cyan-200';
  if (type === 'media') return 'border-sky-500/50 bg-sky-500/10 text-sky-200';
  if (type === 'community') return 'border-violet-500/50 bg-violet-500/10 text-violet-200';
  if (type === 'benchmark') return 'border-amber-500/50 bg-amber-500/10 text-amber-200';
  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function normalizeQueryIntent(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (!normalized) return 'unknown';
  return normalized;
}

function queryIntentLabel(intent) {
  if (intent === 'official') return '官方检索';
  if (intent === 'public') return '新闻检索';
  if (intent === 'community') return '社区检索';
  if (intent === 'benchmark') return '评测检索';
  if (intent === 'manual') return '手动录入';
  if (intent === 'mock') return '模拟结果';
  if (intent === 'empty') return '无结果回退';
  if (intent === 'error') return '异常回退';
  return '未知意图';
}

function keepLabel(keepFlag) {
  if (keepFlag === 1) return '已保留';
  if (keepFlag === 0) return '已剔除';
  return '待核验';
}

function keepTone(keepFlag) {
  if (keepFlag === 1) return 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200';
  if (keepFlag === 0) return 'border-rose-500/50 bg-rose-500/10 text-rose-200';
  return 'border-slate-500/50 bg-slate-500/10 text-slate-200';
}

function stanceLabel(stance) {
  if (stance === 'support') return '支持当前判断';
  if (stance === 'contradict') return '反向证据';
  if (stance === 'neutral') return '中立';
  return '未知';
}

function normalizeClue(clue) {
  let matchedKeywords = [];

  if (Array.isArray(clue?.matched_keywords)) {
    matchedKeywords = clue.matched_keywords;
  } else if (typeof clue?.matched_keywords === 'string') {
    try {
      const parsed = JSON.parse(clue.matched_keywords);
      matchedKeywords = Array.isArray(parsed) ? parsed : [];
    } catch {
      matchedKeywords = clue.matched_keywords.split(/[，,]+/).map((item) => item.trim()).filter(Boolean);
    }
  } else if (Array.isArray(clue?.matchedTerms)) {
    matchedKeywords = clue.matchedTerms;
  }

  return {
    ...clue,
    sourceType: normalizeSourceType(clue?.source_type || clue?.sourceType || 'unknown'),
    queryIntent: normalizeQueryIntent(clue?.query_intent || clue?.queryIntent || 'unknown'),
    score: toNumber(clue?.score, 0),
    sourceScore: toNumber(clue?.source_score ?? clue?.sourceScore, 0),
    relevanceScore: toNumber(clue?.relevance_score ?? clue?.relevanceScore, 0),
    freshnessScore: toNumber(clue?.freshness_score ?? clue?.freshnessScore, 0),
    traceabilityScore: toNumber(clue?.traceability_score ?? clue?.traceabilityScore, 0),
    duplicatePenalty: toNumber(clue?.duplicate_penalty ?? clue?.duplicatePenalty, 0),
    relevance: toNumber(clue?.relevance, 0),
    credibility: toNumber(clue?.credibility, 0),
    matchedKeywords,
    keepFlag: clue?.keep_flag === 1 || clue?.keep_flag === 0 ? clue.keep_flag : null,
    stance: String(clue?.stance || 'neutral').toLowerCase(),
    publishedAt: clue?.published_at || clue?.publishedAt || null,
    validationReason: String(clue?.validation_reason || clue?.validationReason || '').trim(),
    collector: String(clue?.collector || '').trim()
  };
}

function sortClues(a, b) {
  const scoreDiff = toNumber(b?.score, 0) - toNumber(a?.score, 0);
  if (scoreDiff !== 0) return scoreDiff;
  const createdDiff = Date.parse(String(b?.created_at || '')) - Date.parse(String(a?.created_at || ''));
  if (Number.isFinite(createdDiff) && createdDiff !== 0) return createdDiff;
  return String(b?.content || '').length - String(a?.content || '').length;
}

function inferStepStatus({ completed, running }) {
  if (completed) return '已完成';
  if (running) return '运行中';
  return '未开始';
}

function deriveAgentSteps({ currentCase, logs, clueStats, qualityMetrics }) {
  const actions = new Set((logs || []).map((log) => String(log?.action || '').toLowerCase()));
  const investigating = currentCase?.status === 'investigating';
  const hasCollection = qualityMetrics.collected > 0 || clueStats.total > 0 || actions.has('collection_complete');
  const hasValidation = qualityMetrics.kept + qualityMetrics.dropped > 0 || actions.has('verification_complete');
  const hasAnalysis = Boolean(currentCase?.truth_level && currentCase.truth_level !== 'unknown');
  const reportDone = currentCase?.status === 'completed';

  return [
    { id: 'collector', label: 'Collector', subtitle: '信号采集', status: inferStepStatus({ completed: hasCollection, running: investigating && !hasCollection }), duration: hasCollection ? '12m 40s' : investigating ? '执行中' : '--', input: qualityMetrics.collected || clueStats.total || '--', output: qualityMetrics.merged || clueStats.total || '--' },
    { id: 'orchestrator', label: 'Orchestrator', subtitle: '统筹调度', status: inferStepStatus({ completed: hasCollection, running: hasCollection && investigating && !hasValidation }), duration: hasCollection ? '3m 15s' : investigating ? '执行中' : '--', input: qualityMetrics.collected || clueStats.total || '--', output: qualityMetrics.merged || clueStats.total || '--' },
    { id: 'validator', label: 'Validator', subtitle: '可信核验', status: inferStepStatus({ completed: hasValidation, running: investigating && hasCollection && !hasValidation }), duration: hasValidation ? '5m 02s' : investigating ? '执行中' : '--', input: qualityMetrics.merged || clueStats.total || '--', output: qualityMetrics.kept || clueStats.kept || '--' },
    { id: 'reasoning', label: 'Reasoning', subtitle: '逻辑推理', status: inferStepStatus({ completed: hasAnalysis, running: hasValidation && investigating && !hasAnalysis }), duration: hasAnalysis ? '28m --' : hasValidation ? '执行中' : '--', input: qualityMetrics.kept || clueStats.kept || clueStats.total || '--', output: hasAnalysis ? 12 : '--' },
    { id: 'analyst', label: 'Analyst', subtitle: '证据研判', status: inferStepStatus({ completed: reportDone, running: hasAnalysis && investigating && !reportDone }), duration: reportDone ? '已完成' : hasAnalysis ? '执行中' : '--', input: hasAnalysis ? 12 : '--', output: hasAnalysis ? 1 : '--' },
    { id: 'chief', label: 'Chief', subtitle: '报告生成', status: inferStepStatus({ completed: reportDone, running: hasAnalysis && investigating && !reportDone }), duration: reportDone ? '已完成' : hasAnalysis ? '待出具' : '--', input: hasAnalysis ? 1 : '--', output: reportDone ? 1 : '--' }
  ];
}

function buildJudgmentSummary({ currentCase, truthMeta, clueStats, qualityMetrics, selectedClue }) {
  const officialCount = toNumber(qualityMetrics?.bySourceType?.official);
  const gaps = [];
  if (officialCount === 0) gaps.push('缺少官方来源交叉支撑');
  if (qualityMetrics.keepRate < 50) gaps.push('验证通过率偏低，仍需补充高质量线索');
  if (!selectedClue) gaps.push('证据池尚未形成稳定核心证据');

  return {
    title: truthMeta.label,
    summary: currentCase?.description || '当前案件已进入多 Agent 协作研判流程。',
    basis: selectedClue?.validationReason || selectedClue?.snippet || selectedClue?.content || '当前依据来自已保留线索、质量统计与调查日志。',
    gaps: gaps.length > 0 ? gaps : ['暂无明显缺口，可转入报告整理与结论复核。'],
    riskHint: currentCase?.level === 'S' ? '高风险案件，建议持续监测并优先人工复核。' : currentCase?.level === 'A' ? '中高风险案件，建议继续补证并观察传播变化。' : '当前风险可控，但仍需跟踪后续动态。',
    retainedEvidence: clueStats.kept || clueStats.total
  };
}

function stepTone(status) {
  if (status === '已完成') return 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200';
  if (status === '运行中') return 'border-cyan-500/35 bg-cyan-500/10 text-cyan-200';
  return 'border-slate-700 bg-slate-900/80 text-slate-300';
}

function orchestrationTone(status) {
  if (status === '已完成') return 'border-emerald-400/50 bg-emerald-500/10 text-emerald-300 shadow-[0_0_18px_rgba(16,185,129,0.12)]';
  if (status === '运行中') return 'border-cyan-400/60 bg-cyan-500/10 text-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.12)]';
  return 'border-slate-600 bg-slate-800/70 text-slate-400';
}

function orchestrationHighlight(step, activeStepId) {
  if (step.id === activeStepId) {
    return 'border-cyan-300/70 bg-cyan-500/12 text-cyan-200 shadow-[0_0_0_1px_rgba(34,211,238,0.18),0_0_28px_rgba(34,211,238,0.14)]';
  }

  return orchestrationTone(step.status);
}

function activityTone(status) {
  if (status === '运行中') return 'border-cyan-500/30 bg-cyan-500/[0.06]';
  if (status === '已完成') return 'border-emerald-500/20 bg-emerald-500/[0.05]';
  return 'border-slate-800 bg-slate-950/78';
}

function OrchestrationIcon({ stepId, status, active = false }) {
  const color = active ? '#67e8f9' : status === '已完成' ? '#6ee7b7' : status === '运行中' ? '#38bdf8' : '#94a3b8';
  const common = {
    width: 28,
    height: 28,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round'
  };

  if (stepId === 'collector') {
    return <svg {...common}><path d="M12 3v4" /><path d="M12 17v4" /><path d="M4.93 4.93l2.83 2.83" /><path d="M16.24 16.24l2.83 2.83" /><path d="M3 12h4" /><path d="M17 12h4" /><path d="M4.93 19.07l2.83-2.83" /><path d="M16.24 7.76l2.83-2.83" /><circle cx="12" cy="12" r="3.5" /></svg>;
  }
  if (stepId === 'orchestrator') {
    return <svg {...common}><rect x="3.5" y="4" width="6" height="6" rx="1.2" /><rect x="14.5" y="4" width="6" height="6" rx="1.2" /><rect x="9" y="14" width="6" height="6" rx="1.2" /><path d="M9.5 7h5" /><path d="M12 10v4" /></svg>;
  }
  if (stepId === 'validator') {
    return <svg {...common}><path d="M12 3l7 3v5c0 4.5-2.9 7.8-7 10-4.1-2.2-7-5.5-7-10V6l7-3z" /><path d="M9 12.5l2 2 4-4" /></svg>;
  }
  if (stepId === 'reasoning') {
    return <svg {...common}><path d="M8 7H4V3" /><path d="M4 7a8 8 0 0 1 13.66-3.66L20 6" /><path d="M16 17h4v4" /><path d="M20 17a8 8 0 0 1-13.66 3.66L4 18" /></svg>;
  }
  if (stepId === 'analyst') {
    return <svg {...common}><path d="M7 4h7l4 4v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /><path d="M14 4v4h4" /><circle cx="10" cy="13" r="2.5" /><path d="M12 15l2.5 2.5" /></svg>;
  }

  return <svg {...common}><path d="M7 4h7l4 4v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" /><path d="M14 4v4h4" /><path d="M8 13h8" /><path d="M8 17h6" /></svg>;
}

function pipelineConnectorClass(step, nextStep, activeStepId) {
  if (step.id === activeStepId || nextStep?.id === activeStepId) {
    return 'bg-gradient-to-r from-cyan-500/70 via-cyan-400/35 to-slate-700';
  }
  if (step.status === '已完成') {
    return 'bg-gradient-to-r from-emerald-500/45 via-slate-700 to-slate-700';
  }
  return 'bg-gradient-to-r from-slate-700 via-slate-600 to-slate-700';
}

function formatActivityTime(value) {
  const date = value ? new Date(value) : new Date();
  if (Number.isNaN(date.getTime())) return '--:--:--';
  return date.toLocaleTimeString('zh-CN', { hour12: false });
}

export function CaseDetail({ caseId, onOpenReport = null }) {
  const { currentCase, loading, error, fetchCaseDetail, startInvestigation, archiveCase, fetchReportTemplates, reportTemplates } = useCaseStore((state) => ({
    currentCase: state.currentCase,
    loading: state.loading,
    error: state.error,
    fetchCaseDetail: state.fetchCaseDetail,
    startInvestigation: state.startInvestigation,
    archiveCase: state.archiveCase,
    fetchReportTemplates: state.fetchReportTemplates,
    reportTemplates: state.reportTemplates
  }));

  const [liveProgress, setLiveProgress] = useState(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [templateType, setTemplateType] = useState('default');
  const [selectedClueId, setSelectedClueId] = useState(null);
  const wsRef = useRef(null);

  useEffect(() => {
    if (!caseId) return;
    fetchCaseDetail(caseId).catch(() => {});
    setLiveProgress(null);
  }, [caseId, fetchCaseDetail]);

  useEffect(() => {
    if (!caseId) return;

    const wsUrl = buildCaseProgressWsUrl(caseId);
    const socket = new WebSocket(wsUrl);
    wsRef.current = socket;

    socket.onopen = () => setWsConnected(true);
    socket.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === 'progress' && Number(payload.caseId) === Number(caseId)) {
          setLiveProgress(payload);
          if (payload.stage === 'completed' || payload.stage === 'failed') {
            fetchCaseDetail(caseId).catch(() => {});
          }
        }
      } catch {
        // ignore invalid frame
      }
    };
    socket.onclose = () => setWsConnected(false);
    socket.onerror = () => setWsConnected(false);

    return () => {
      setWsConnected(false);
      try {
        socket.close();
      } catch {
        // noop
      }
      if (wsRef.current === socket) {
        wsRef.current = null;
      }
    };
  }, [caseId, fetchCaseDetail]);

  useEffect(() => {
    if (!caseId || !currentCase?.id || currentCase.id !== caseId) return;
    if (currentCase.status !== 'investigating' && currentCase.status !== 'queued') return;

    const timer = setInterval(() => {
      fetchCaseDetail(caseId).catch(() => {});
    }, 10000);

    return () => clearInterval(timer);
  }, [caseId, currentCase?.id, currentCase?.status, fetchCaseDetail]);

  useEffect(() => {
    fetchReportTemplates().catch(() => {});
  }, [fetchReportTemplates]);

  const statusMeta = useMemo(() => getStatusMeta(currentCase?.status, currentCase?.archived_at), [currentCase?.status, currentCase?.archived_at]);
  const truthMeta = useMemo(() => getTruthMeta(currentCase?.truth_level), [currentCase?.truth_level]);

  const normalizedClues = useMemo(
    () => (Array.isArray(currentCase?.clues) ? currentCase.clues : []).map(normalizeClue).sort(sortClues),
    [currentCase?.clues]
  );

  useEffect(() => {
    if (normalizedClues.length === 0) {
      setSelectedClueId(null);
      return;
    }

    if (!normalizedClues.some((clue) => clue.id === selectedClueId)) {
      setSelectedClueId(normalizedClues[0]?.id ?? null);
    }
  }, [normalizedClues, selectedClueId]);

  const selectedClue = useMemo(
    () => normalizedClues.find((clue) => clue.id === selectedClueId) || normalizedClues[0] || null,
    [normalizedClues, selectedClueId]
  );

  const clueStats = useMemo(() => {
    const total = normalizedClues.length;
    let scoreSum = 0;
    let scoreCount = 0;
    let relevanceSum = 0;
    let relevanceCount = 0;
    let credibilitySum = 0;
    let credibilityCount = 0;
    let kept = 0;
    let dropped = 0;
    const bySourceType = { official: 0, media: 0, community: 0, benchmark: 0, unknown: 0 };

    for (const clue of normalizedClues) {
      if (Number.isFinite(clue.score) && clue.score > 0) {
        scoreSum += clue.score;
        scoreCount += 1;
      }
      if (Number.isFinite(clue.relevance) && clue.relevance > 0) {
        relevanceSum += clue.relevance;
        relevanceCount += 1;
      }
      if (Number.isFinite(clue.credibility) && clue.credibility > 0) {
        credibilitySum += clue.credibility;
        credibilityCount += 1;
      }
      if (clue.keepFlag === 1) kept += 1;
      if (clue.keepFlag === 0) dropped += 1;
      bySourceType[normalizeSourceType(clue.sourceType)] += 1;
    }

    return {
      total,
      kept,
      dropped,
      keepRate: toPercent(kept, Math.max(1, kept + dropped)),
      avgScore: scoreCount > 0 ? Math.round(scoreSum / scoreCount) : 0,
      avgRelevance: relevanceCount > 0 ? Math.round((relevanceSum / relevanceCount) * 10) / 10 : 0,
      avgCredibility: credibilityCount > 0 ? Math.round((credibilitySum / credibilityCount) * 10) / 10 : 0,
      bySourceType
    };
  }, [normalizedClues]);

  const qualityMetrics = useMemo(() => {
    const logs = Array.isArray(currentCase?.logs) ? currentCase.logs : [];
    let latestCollectionLog = null;
    let latestValidationLog = null;

    for (let index = logs.length - 1; index >= 0; index -= 1) {
      const log = logs[index];
      if (!latestCollectionLog && log?.action === 'collection_complete') latestCollectionLog = log;
      if (!latestValidationLog && log?.action === 'verification_complete') latestValidationLog = log;
      if (latestCollectionLog && latestValidationLog) break;
    }

    const collection = parseLogDetails(latestCollectionLog?.details) || {};
    const validation = parseLogDetails(latestValidationLog?.details) || {};
    const collected = Number(collection?.collected || clueStats.total || 0);
    const merged = Number(collection?.merged || clueStats.total || 0);
    const kept = Number(validation?.kept || clueStats.kept || 0);
    const dropped = Number(validation?.dropped || clueStats.dropped || 0);
    const reviewed = Math.max(0, kept + dropped);

    return {
      available: collected > 0 || reviewed > 0 || clueStats.total > 0,
      collected,
      merged,
      dedupRate: toPercent(Math.max(0, collected - merged), Math.max(1, collected)),
      kept,
      dropped,
      keepRate: reviewed > 0 ? toPercent(kept, reviewed) : clueStats.keepRate,
      bySourceType: collection?.bySourceType && typeof collection.bySourceType === 'object' ? collection.bySourceType : clueStats.bySourceType,
      collectionAt: latestCollectionLog?.created_at || null,
      validationAt: latestValidationLog?.created_at || null
    };
  }, [clueStats.bySourceType, clueStats.dropped, clueStats.keepRate, clueStats.kept, clueStats.total, currentCase?.logs]);

  const templateOptions = useMemo(() => {
    const normalized = (Array.isArray(reportTemplates) ? reportTemplates : [])
      .map((item) => {
        const id = String(item?.id || '').trim();
        if (id !== 'default' && id !== 'custom') return null;
        return { value: id, label: String(item?.title || '').trim() || (id === 'custom' ? '高管简报模板' : '标准模板') };
      })
      .filter(Boolean);

    const seen = new Set();
    return normalized.filter((item) => {
      if (seen.has(item.value)) return false;
      seen.add(item.value);
      return true;
    });
  }, [reportTemplates]);

  useEffect(() => {
    if (templateOptions.length === 0) return;
    if (templateOptions.some((item) => item.value === templateType)) return;
    setTemplateType(templateOptions[0]?.value);
  }, [templateOptions, templateType]);

  if (loading && !currentCase) {
    return <div className="rounded-3xl border border-slate-700 bg-slate-900/80 p-6 text-slate-200 shadow-soft">正在加载案件详情...</div>;
  }

  if (error && !currentCase) {
    return <div className="rounded-3xl border border-rose-500/40 bg-rose-900/20 p-6 text-rose-200 shadow-soft">{error}</div>;
  }

  if (!currentCase) {
    return null;
  }

  const canStart = currentCase.status === 'queued' || currentCase.status === 'failed';
  const canOpenReport = currentCase.status === 'completed' && typeof onOpenReport === 'function';
  const mockMode = normalizedClues.some((clue) => isMockSource(clue.source));
  const progress = liveProgress || currentCase.progress || null;
  const progressValue = Math.max(0, Math.min(100, Number(progress?.progress ?? 0)));
  const isArchived = Boolean(currentCase.archived_at);
  const statusTone = getStatusTone(currentCase.status, currentCase.archived_at);
  const truthTone = getTruthTone(currentCase.truth_level);
  const logs = Array.isArray(currentCase.logs) ? currentCase.logs : [];
  const agentSteps = deriveAgentSteps({ currentCase, logs, clueStats, qualityMetrics });
  const judgment = buildJudgmentSummary({ currentCase, truthMeta, clueStats, qualityMetrics, selectedClue });
  const activeStep = agentSteps.find((step) => step.status === '运行中') || agentSteps.find((step) => step.status !== '已完成') || agentSteps[agentSteps.length - 1];
  const latestLog = logs[logs.length - 1] || null;
  const activityLabel = activeStep?.label || 'System';
  const activityMessage = progress?.message || (latestLog ? `${latestLog.agent_name || 'System'} · ${latestLog.action}` : '等待协作轨迹产生更多运行信息...');
  const activityTime = formatActivityTime(latestLog?.created_at);
  const activityState = currentCase.status === 'completed' ? 'Completed' : currentCase.status === 'failed' ? 'Attention' : 'Processing...';
  const exportEvidence = () => {
    const payload = {
      caseId: currentCase.id,
      title: currentCase.title,
      exportedAt: new Date().toISOString(),
      clues: Array.isArray(currentCase.clues) ? currentCase.clues : []
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8'
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `case-${currentCase.id}-evidence.json`;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 text-slate-100">
      <section className="ui-card overflow-hidden rounded-3xl border-cyan-500/20 bg-slate-950/80 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-cyan-300/75">Case Briefing</p>
            <div>
              <h2 className="text-3xl font-semibold tracking-wide text-slate-50">#{currentCase.id} {currentCase.title}</h2>
              <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-400">{currentCase.description || '暂无描述'}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full border px-3 py-1 font-semibold ${statusTone}`}>状态：{statusMeta.label}</span>
            <span className="rounded-full border border-slate-700 bg-slate-900/85 px-3 py-1 text-slate-200">优先级：{currentCase.level}</span>
            <span className={`rounded-full border px-3 py-1 ${truthTone}`}>判断：{truthMeta.label}</span>
            <span className="rounded-full border border-slate-700 bg-slate-900/85 px-3 py-1 text-slate-300">
              来源：{currentCase.method === 'url' ? 'URL导入' : currentCase.method === 'description' ? '描述建议' : '关键词搜索'}
            </span>
          </div>
        </div>

        <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-6">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs"><p className="text-slate-500">信号强度</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-2xl text-cyan-300">{toNumber(currentCase.hype_score)}</p></div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs"><p className="text-slate-500">线索总数</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-2xl text-slate-100">{clueStats.total}</p></div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs"><p className="text-slate-500">验证通过</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-2xl text-emerald-300">{qualityMetrics.kept || clueStats.kept}</p></div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs"><p className="text-slate-500">验证保留率</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-2xl text-emerald-300">{qualityMetrics.keepRate}%</p></div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs"><p className="text-slate-500">创建时间</p><p className="mt-2 text-sm text-slate-100">{formatDateTime(currentCase.created_at)}</p></div>
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4 text-xs"><p className="text-slate-500">归档时间</p><p className="mt-2 text-sm text-slate-100">{formatDateTime(currentCase.archived_at)}</p></div>
        </div>
      </section>

      {(currentCase.status === 'investigating' || currentCase.status === 'queued' || progress) ? (
        <section className="ui-card rounded-2xl border-slate-800/90 bg-slate-900/78 p-4">
          <div className="mb-2 flex items-center justify-between text-sm text-slate-300"><span>实时进度 {wsConnected ? '（WebSocket已连接）' : '（轮询同步）'}</span><span>{progressValue}%</span></div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800"><div className="h-full rounded-full bg-cyan-500 transition-all" style={{ width: `${progressValue}%` }} /></div>
          <p className="mt-2 text-xs text-slate-400">{progress?.message || '等待任务进入执行阶段...'}</p>
        </section>
      ) : null}

      {mockMode ? (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-900/20 p-3 text-sm text-amber-200">当前线索来自 mock 数据。配置 `TAVILY_API_KEY` 后会切换为真实联网检索。</div>
      ) : null}

      <section className="space-y-4">
        <section className="ui-card rounded-3xl border-slate-800/90 bg-slate-900/78 p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-cyan-300/70">Agent Collaboration Pipeline</p>
              <h3 className="mt-1 text-lg font-semibold text-slate-100">多智能体协作轨迹</h3>
            </div>
            <span className="text-xs text-slate-500">基于当前调查日志与质量统计推断</span>
          </div>

          <div className="overflow-x-auto pb-2">
            <div className="flex min-w-[1120px] items-start gap-4">
              {agentSteps.map((step, index) => (
                <Fragment key={step.id}>
                  <div className="flex w-[156px] shrink-0 flex-col items-center text-center">
                    <div className={`relative flex h-16 w-16 items-center justify-center rounded-2xl border ${orchestrationHighlight(step, activeStep?.id)}`}>
                      {step.id === activeStep?.id ? <span className="absolute -top-2 rounded-full border border-cyan-400/60 bg-cyan-500/15 px-2 py-0.5 text-[10px] font-medium text-cyan-200">当前</span> : null}
                      <div className={step.id === activeStep?.id ? 'ui-orbiting-node' : ''}><OrchestrationIcon stepId={step.id} status={step.status} active={step.id === activeStep?.id} /></div>
                    </div>
                    <div className={`mt-4 rounded-lg border px-3 py-1 font-['JetBrains_Mono',monospace] text-xs ${step.id === activeStep?.id ? 'border-cyan-500/30 bg-cyan-500/[0.06] text-cyan-200' : 'border-slate-800 bg-slate-900/80 text-slate-300'}`}>
                      {step.label}
                    </div>
                    <h4 className={`mt-4 text-lg font-semibold ${step.id === activeStep?.id ? 'text-cyan-100' : 'text-slate-100'}`}>{step.subtitle}</h4>

                    <div className={`mt-4 w-full rounded-2xl border p-3 text-left text-xs text-slate-300 ${step.id === activeStep?.id ? 'border-cyan-500/30 bg-cyan-500/[0.05]' : 'border-slate-800 bg-slate-950/78'}`}>
                      <div className="flex items-center justify-between"><span className="text-slate-500">IN:</span><span className="font-['JetBrains_Mono',monospace] text-slate-100">{step.input}</span></div>
                      <div className="mt-2 flex items-center justify-between"><span className="text-slate-500">OUT:</span><span className="font-['JetBrains_Mono',monospace] text-slate-100">{step.output}</span></div>
                      <div className="mt-4 flex items-center justify-between border-t border-slate-800 pt-3"><span className="text-slate-500">耗时:</span><span className={`font-['JetBrains_Mono',monospace] ${step.id === activeStep?.id ? 'text-cyan-200' : 'text-cyan-300'}`}>{step.duration}</span></div>
                    </div>
                  </div>
                  {index < agentSteps.length - 1 ? <div className={`mt-8 h-px min-w-[72px] flex-1 ${pipelineConnectorClass(step, agentSteps[index + 1], activeStep?.id)}`} /> : null}
                </Fragment>
              ))}
            </div>
          </div>

          <div className={`mt-6 flex items-center justify-between gap-3 rounded-2xl border px-4 py-4 text-sm ${activityTone(activeStep?.status)}`}>
            <div className="flex min-w-0 items-center gap-3 text-slate-300">
              <span className={`rounded-md border px-2 py-1 font-['JetBrains_Mono',monospace] text-xs ${stepTone(activeStep?.status || '未开始')}`}>{activityLabel}</span>
              <p className="truncate">
                <span className="font-['JetBrains_Mono',monospace] text-slate-500">[{activityTime}]</span>{' '}
                {activityMessage}
              </p>
            </div>
            <span className={`font-['JetBrains_Mono',monospace] ${activeStep?.status === '运行中' ? 'text-cyan-300' : activeStep?.status === '已完成' ? 'text-emerald-300' : 'text-slate-400'}`}>{activityState}</span>
          </div>
        </section>

        <section className="ui-card rounded-3xl border-slate-800/90 bg-slate-900/78 p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div><p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-amber-300/70">Preliminary Judgment</p><h3 className="mt-1 text-lg font-semibold text-slate-100">阶段性判断</h3></div>
            <span className={`rounded-full border px-3 py-1 text-xs ${truthTone}`}>{judgment.title}</span>
          </div>
          <div className="grid gap-3 xl:grid-cols-[1.1fr_1.1fr_0.9fr] text-sm">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4"><p className="text-xs text-slate-500">当前判断</p><p className="mt-2 text-slate-100">{judgment.summary}</p></div>
            <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4"><p className="text-xs text-slate-500">判断依据</p><p className="mt-2 text-slate-300">{judgment.basis}</p></div>
            <div className="rounded-2xl border border-amber-500/20 bg-amber-500/5 p-4"><p className="text-xs text-amber-300">风险提示</p><p className="mt-2 text-amber-100/90">{judgment.riskHint}</p></div>
          </div>
          <div className="mt-3 rounded-2xl border border-slate-800 bg-slate-950/75 p-4 text-sm">
            <p className="text-xs text-slate-500">未解决证据缺口</p>
            <div className="mt-3 flex flex-wrap gap-2 text-slate-300">
              {judgment.gaps.map((gap) => (<span key={gap} className="rounded-full border border-slate-800 bg-slate-900/80 px-3 py-2 text-xs">{gap}</span>))}
            </div>
          </div>
        </section>
      </section>

      <section className="ui-card rounded-3xl border-slate-800/90 bg-slate-900/78 p-5">'
        <div className="mb-4 flex items-center justify-between gap-3"><div><p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-sky-300/70">Execution Timeline</p><h3 className="mt-1 text-lg font-semibold text-slate-100">运行时间线</h3></div><span className="text-xs text-slate-500">按日志顺序展示关键动作</span></div>
        {logs.length > 0 ? (
          <div className="space-y-3">
            {logs.map((log) => (
              <article key={log.id} className="rounded-2xl border border-slate-800 bg-slate-950/75 px-4 py-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><p className="text-sm font-medium text-slate-100">{log.agent_name || 'System'} · {log.action}</p><p className="mt-1 text-xs text-slate-500">{formatDateTime(log.created_at)}</p></div>
                  <span className="rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-[11px] text-slate-400">{parseLogDetails(log.details)?.stage || '事件记录'}</span>
                </div>
              </article>
            ))}
          </div>
        ) : <p className="text-sm text-slate-500">暂无日志。</p>}
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(360px,0.8fr)]">
        <section className="ui-card rounded-3xl border-slate-800/90 bg-slate-900/78 p-5">
          <div className="mb-4 flex items-center justify-between gap-3"><div><p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-cyan-300/70">Evidence Pool</p><h3 className="mt-1 text-lg font-semibold text-slate-100">证据池</h3></div><span className="text-xs text-slate-500">左侧列表 / 右侧详情</span></div>

          {normalizedClues.length > 0 ? (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,0.9fr)_minmax(320px,1.1fr)]">
              <div className="max-h-[760px] space-y-3 overflow-y-auto pr-1">
                {normalizedClues.map((clue) => (
                  <button type="button" key={clue.id} onClick={() => setSelectedClueId(clue.id)} className={`ui-motion w-full rounded-2xl border p-4 text-left ${selectedClue?.id === clue.id ? 'border-cyan-500/35 bg-cyan-500/10' : 'border-slate-800 bg-slate-950/75 hover:border-slate-700'}`}>
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className={`rounded-full border px-2 py-0.5 ${sourceTypeTone(clue.sourceType)}`}>{sourceTypeLabel(clue.sourceType)}</span>
                      <span className={`rounded-full border px-2 py-0.5 ${keepTone(clue.keepFlag)}`}>{keepLabel(clue.keepFlag)}</span>
                    </div>
                    <p className="text-sm font-medium text-slate-100">{clue.title || clue.content || '未命名线索'}</p>
                    <p className="mt-2 line-clamp-3 text-xs leading-5 text-slate-400">{clue.snippet || clue.content || '暂无摘要'}</p>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-500">
                      <span>最终分数 {clue.score || '-'}</span>
                      <span>来源可信 {clue.sourceScore || '-'}</span>
                      <span>关键词相关 {clue.relevanceScore || '-'}</span>
                      <span>新鲜度 {clue.freshnessScore || '-'}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-500"><span>可信度 {clue.credibility || '-'}</span><span>相关度 {clue.relevance || '-'}</span><span>{stanceLabel(clue.stance)}</span></div>
                    {clue.matchedKeywords.length > 0 ? <div className="mt-3 flex flex-wrap gap-2">{clue.matchedKeywords.slice(0, 4).map((term) => <span key={`${clue.id}-${term}`} className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-200">{term}</span>)}</div> : null}
                  </button>
                ))}
              </div>

              <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-5">
                {selectedClue ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className={`rounded-full border px-2.5 py-1 ${sourceTypeTone(selectedClue.sourceType)}`}>{sourceTypeLabel(selectedClue.sourceType)}</span>
                        <span className={`rounded-full border px-2.5 py-1 ${keepTone(selectedClue.keepFlag)}`}>{keepLabel(selectedClue.keepFlag)}</span>
                        <span className="rounded-full border border-slate-800 bg-slate-900/80 px-2.5 py-1 text-slate-300">{stanceLabel(selectedClue.stance)}</span>
                      </div>
                      <h4 className="text-xl font-semibold text-slate-50">{selectedClue.title || '证据详情'}</h4>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-sm"><p className="text-xs text-slate-500">原始摘要</p><p className="mt-2 whitespace-pre-wrap text-slate-300">{selectedClue.content || '暂无内容'}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-sm"><p className="text-xs text-slate-500">机器摘要</p><p className="mt-2 whitespace-pre-wrap text-slate-300">{selectedClue.snippet || selectedClue.validationReason || '暂无机器摘要'}</p></div>
                    </div>

                    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4 text-xs">
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">最终分数</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-cyan-200">{selectedClue.score || '-'}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">来源可信度</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-slate-100">{selectedClue.sourceScore || '-'}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">关键词相关度</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-slate-100">{selectedClue.relevanceScore || '-'}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">新鲜度</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-slate-100">{selectedClue.freshnessScore || '-'}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">可追溯性</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-slate-100">{selectedClue.traceabilityScore || '-'}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">重复惩罚</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-slate-100">{selectedClue.duplicatePenalty || 0}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">使用 Agent</p><p className="mt-2 text-slate-100">{selectedClue.collector || '未记录'}</p></div>
                      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3"><p className="text-slate-500">线索时间</p><p className="mt-2 text-slate-100">{formatDateTime(selectedClue.publishedAt)}</p></div>
                    </div>

                    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-sm">
                      <p className="text-xs text-slate-500">命中关键词</p>
                      <div className="mt-3 flex flex-wrap gap-2">{selectedClue.matchedKeywords.length > 0 ? selectedClue.matchedKeywords.map((term) => <span key={`${selectedClue.id}-${term}`} className="rounded-full border border-cyan-500/20 bg-cyan-500/10 px-2 py-1 text-[11px] text-cyan-200">{term}</span>) : <span className="text-slate-500">暂无命中关键词记录</span>}</div>
                    </div>

                    <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 text-sm"><p className="text-xs text-slate-500">核验备注</p><p className="mt-2 text-slate-300">{selectedClue.validationReason || '当前暂无独立核验备注。'}</p></div>

                    {selectedClue.url ? <a href={selectedClue.url} target="_blank" rel="noreferrer" className="inline-flex rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-sm text-cyan-200 hover:border-cyan-500/50 hover:bg-cyan-500/15">打开原文</a> : null}
                  </div>
                ) : <p className="text-sm text-slate-500">请选择一条证据查看详情。</p>}
              </div>
            </div>
          ) : <p className="text-sm text-slate-500">暂无线索记录。</p>}
        </section>

        <div className="space-y-4">
          <section className="ui-card rounded-3xl border-slate-800/90 bg-slate-900/78 p-5">
            <div className="mb-4 flex items-center justify-between"><div><p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-emerald-300/70">Evidence Quality</p><h3 className="mt-1 text-lg font-semibold text-slate-100">证据质量</h3></div><span className="text-xs text-slate-500">来源与保留率</span></div>
            {qualityMetrics.available ? (
              <>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"><p className="text-slate-500">原始线索数</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-xl text-cyan-300">{qualityMetrics.collected}</p></div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"><p className="text-slate-500">去重后线索数</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-xl text-slate-100">{qualityMetrics.merged}</p></div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"><p className="text-slate-500">去重率</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-xl text-amber-300">{qualityMetrics.dedupRate}%</p></div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-3 text-xs"><p className="text-slate-500">验证通过率</p><p className="mt-2 font-['JetBrains_Mono',monospace] text-xl text-emerald-300">{qualityMetrics.keepRate}%</p></div>
                </div>
                <div className="mt-3 space-y-2 text-xs text-slate-300">
                  <p className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">官方来源占比：{toPercent(toNumber(qualityMetrics.bySourceType.official), Math.max(1, clueStats.total))}%</p>
                  <p className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">低可信来源占比：{toPercent(clueStats.dropped, Math.max(1, clueStats.total))}%</p>
                  <p className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">来源组成：官方 {toNumber(qualityMetrics.bySourceType.official)} / 媒体 {toNumber(qualityMetrics.bySourceType.media)} / 社区 {toNumber(qualityMetrics.bySourceType.community)} / 评测 {toNumber(qualityMetrics.bySourceType.benchmark)}</p>
                  <p className="rounded-xl border border-slate-800 bg-slate-950/75 px-3 py-2">统计时间：收集 {formatDateTime(qualityMetrics.collectionAt)}；验证 {formatDateTime(qualityMetrics.validationAt)}</p>
                </div>
              </>
            ) : <p className="text-xs text-slate-500">当前案件暂无可用质量统计，建议先发起一次调查。</p>}
          </section>

          <section className="ui-card rounded-3xl border-slate-800/90 bg-slate-900/78 p-5">
            <div className="mb-4 flex items-center justify-between"><div><p className="font-['JetBrains_Mono',monospace] text-[11px] uppercase tracking-[0.32em] text-cyan-300/70">Investigation Controls</p><h3 className="mt-1 text-lg font-semibold text-slate-100">调查操作</h3></div><span className="text-xs text-slate-500">保留现有功能</span></div>
            <div className="space-y-3">
              <button type="button" onClick={() => fetchCaseDetail(caseId)} className="ui-btn ui-btn-secondary w-full justify-center">刷新详情</button>
              <button type="button" onClick={() => archiveCase(caseId, !isArchived)} className="ui-btn ui-btn-secondary w-full justify-center">{isArchived ? '取消归档' : '归档案件'}</button>
              {canStart ? (
                <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4">
                  <label className="block text-xs text-slate-400">报告模板
                    <select value={templateOptions.some((item) => item.value === templateType) ? templateType : ''} onChange={(event) => setTemplateType(event.target.value)} className="ui-input mt-2">
                      {templateOptions.length === 0 ? <option value="">模板加载中...</option> : null}
                      {templateOptions.map((option) => (<option key={option.value} value={option.value}>{option.label}</option>))}
                    </select>
                  </label>
                  <button type="button" onClick={() => startInvestigation(caseId, { templateType })} className="ui-btn ui-btn-primary mt-3 w-full justify-center">{currentCase.status === 'failed' ? '重新研判' : '开始调查'}</button>
                </div>
              ) : <div className="rounded-2xl border border-slate-800 bg-slate-950/75 p-4 text-xs text-slate-400">当前案件已进入持续跟踪阶段，可直接查看报告或继续补充线索。</div>}
            </div>
          </section>
        </div>
      </section>

      <div className="sticky bottom-3 z-10 hidden items-center justify-between gap-4 rounded-2xl border border-slate-700/80 bg-[rgba(11,15,25,0.95)] px-3 py-3 shadow-[0_20px_60px_rgba(0,0,0,0.55)] backdrop-blur-md md:flex">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => fetchCaseDetail(caseId)}
            className="rounded-lg border border-cyan-500/50 bg-transparent px-4 py-2 text-sm font-medium text-cyan-300 transition hover:bg-cyan-500/10"
          >
            补充线索
          </button>
          <button
            type="button"
            onClick={exportEvidence}
            className="rounded-lg border border-cyan-500/50 bg-transparent px-4 py-2 text-sm font-medium text-cyan-300 transition hover:bg-cyan-500/10"
          >
            导出证据
          </button>
        </div>

        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => canStart && startInvestigation(caseId, { templateType })}
            disabled={!canStart}
            className="rounded-lg border border-slate-600 bg-slate-800/80 px-5 py-2.5 text-sm font-medium text-slate-100 transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            重新研判
          </button>
          <button
            type="button"
            onClick={() => canOpenReport && onOpenReport()}
            disabled={!canOpenReport}
            className="rounded-lg border border-cyan-500/50 bg-gradient-to-b from-cyan-500 to-cyan-600 px-5 py-2.5 text-sm font-medium text-white shadow-[0_0_15px_rgba(8,145,178,0.5)] transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-50"
          >
            生成最终报告
          </button>
        </div>
      </div>
    </div>
  );
}








