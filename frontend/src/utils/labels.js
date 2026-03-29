export function getStatusMeta(status, archivedAt = null) {
  if (archivedAt) {
    return { label: '已归档', className: 'bg-slate-200 text-slate-700' };
  }

  if (status === 'completed') {
    return { label: '已完成', className: 'bg-green-100 text-green-700' };
  }

  if (status === 'investigating') {
    return { label: '调查中', className: 'bg-blue-100 text-blue-700' };
  }

  if (status === 'failed') {
    return { label: '失败', className: 'bg-red-100 text-red-700' };
  }

  return { label: '待调查', className: 'bg-slate-100 text-slate-700' };
}

export function getTruthMeta(level) {
  if (level === 'verified') {
    return { label: '已证实', className: 'bg-emerald-100 text-emerald-700' };
  }

  if (level === 'partial') {
    return { label: '部分真实', className: 'bg-amber-100 text-amber-700' };
  }

  if (level === 'hype') {
    return { label: '高炒作', className: 'bg-rose-100 text-rose-700' };
  }

  return { label: '待验证', className: 'bg-slate-100 text-slate-700' };
}

export function formatDateTime(value) {
  if (!value) {
    return '-';
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return date.toLocaleString('zh-CN');
}

export function isMockSource(source) {
  return String(source || '').toLowerCase().includes('mock');
}
