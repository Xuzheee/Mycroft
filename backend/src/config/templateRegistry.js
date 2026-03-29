import { CUSTOM_TEMPLATE } from './customTemplate.js';
import { REPORT_TEMPLATE } from './reportTemplate.js';
import { assertTemplateCollection } from '../utils/templateValidator.js';

const RAW_TEMPLATES = [REPORT_TEMPLATE, CUSTOM_TEMPLATE].filter(Boolean);

export const REPORT_TEMPLATES = Object.freeze(
  [...assertTemplateCollection(RAW_TEMPLATES, 'reportTemplates')]
);

const TEMPLATE_BY_ID = new Map();

for (const template of REPORT_TEMPLATES) {
  TEMPLATE_BY_ID.set(template.id.trim(), template);
}

if (!TEMPLATE_BY_ID.has('default')) {
  throw new Error('模板配置校验失败：缺少 id=default 的基础模板');
}

export function getReportTemplate(templateId = 'default') {
  const key = String(templateId || '').trim();

  if (key && TEMPLATE_BY_ID.has(key)) {
    return TEMPLATE_BY_ID.get(key);
  }

  return TEMPLATE_BY_ID.get('default');
}
