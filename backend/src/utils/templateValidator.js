const ALLOWED_PARSERS = new Set(['text', 'json']);

function hasOwnProperty(target, key) {
  return Object.prototype.hasOwnProperty.call(target, key);
}

function toLabel(base, field) {
  return `${base}.${field}`;
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function isNonNegativeInteger(value) {
  return Number.isInteger(value) && value >= 0;
}

function validateWordCount(wordCount, sectionLabel, errors) {
  const label = toLabel(sectionLabel, 'wordCount');

  if (wordCount === undefined || wordCount === null) {
    return;
  }

  if (!isObject(wordCount)) {
    errors.push(`${label} 必须是对象`);
    return;
  }

  if (!hasOwnProperty(wordCount, 'min') || !hasOwnProperty(wordCount, 'max')) {
    errors.push(`${label} 必须包含 min 和 max`);
    return;
  }

  const min = Number(wordCount.min);
  const max = Number(wordCount.max);

  if (!Number.isFinite(min) || min <= 0) {
    errors.push(`${label}.min 必须是大于 0 的数字`);
  }

  if (!Number.isFinite(max) || max <= 0) {
    errors.push(`${label}.max 必须是大于 0 的数字`);
  }

  if (Number.isFinite(min) && Number.isFinite(max) && min > max) {
    errors.push(`${label}.min 不能大于 ${label}.max`);
  }
}

function validateSection(section, index, sectionIds, templateLabel, errors) {
  const label = `${templateLabel}.sections[${index}]`;

  if (!isObject(section)) {
    errors.push(`${label} 必须是对象`);
    return;
  }

  const sectionId = typeof section.id === 'string' ? section.id.trim() : '';
  if (!sectionId) {
    errors.push(`${toLabel(label, 'id')} 不能为空字符串`);
  } else if (sectionIds.has(sectionId)) {
    errors.push(`${toLabel(label, 'id')} 重复：${sectionId}`);
  } else {
    sectionIds.add(sectionId);
  }

  const sectionTitle = typeof section.title === 'string' ? section.title.trim() : '';
  if (!sectionTitle) {
    errors.push(`${toLabel(label, 'title')} 不能为空字符串`);
  }

  const prompt = typeof section.prompt === 'string' ? section.prompt.trim() : '';
  if (!prompt) {
    errors.push(`${toLabel(label, 'prompt')} 不能为空字符串`);
  }

  if (section.required !== undefined && typeof section.required !== 'boolean') {
    errors.push(`${toLabel(label, 'required')} 必须是布尔值`);
  }

  const parser = typeof section.parser === 'string' ? section.parser.trim() : 'text';
  if (!ALLOWED_PARSERS.has(parser)) {
    errors.push(`${toLabel(label, 'parser')} 仅支持 text/json`);
  }

  if (section.retries !== undefined) {
    const retries = Number(section.retries);
    if (!isNonNegativeInteger(retries)) {
      errors.push(`${toLabel(label, 'retries')} 必须是大于等于 0 的整数`);
    }
  }

  if (section.hardLimit !== undefined) {
    const hardLimit = Number(section.hardLimit);
    if (!isPositiveInteger(hardLimit)) {
      errors.push(`${toLabel(label, 'hardLimit')} 必须是大于 0 的整数`);
    }
  }

  validateWordCount(section.wordCount, label, errors);
}

export function validateTemplateSchema(template, templateLabel = 'template') {
  const errors = [];

  if (!isObject(template)) {
    return {
      valid: false,
      errors: [`${templateLabel} 必须是对象`]
    };
  }

  const id = typeof template.id === 'string' ? template.id.trim() : '';
  if (!id) {
    errors.push(`${toLabel(templateLabel, 'id')} 不能为空字符串`);
  } else if (!/^[a-z0-9_-]+$/.test(id)) {
    errors.push(`${toLabel(templateLabel, 'id')} 只能包含小写字母、数字、下划线和连字符`);
  }

  const title = typeof template.title === 'string' ? template.title.trim() : '';
  if (!title) {
    errors.push(`${toLabel(templateLabel, 'title')} 不能为空字符串`);
  }

  if (!Array.isArray(template.sections) || template.sections.length === 0) {
    errors.push(`${toLabel(templateLabel, 'sections')} 必须是非空数组`);
  } else {
    const sectionIds = new Set();
    template.sections.forEach((section, index) => {
      validateSection(section, index, sectionIds, templateLabel, errors);
    });
  }

  return {
    valid: errors.length === 0,
    errors
  };
}

export function assertTemplateSchema(template, templateLabel = 'template') {
  const result = validateTemplateSchema(template, templateLabel);

  if (!result.valid) {
    throw new Error(`模板配置校验失败（${templateLabel}）：${result.errors.join('；')}`);
  }

  return template;
}

export function assertTemplateCollection(templates, collectionLabel = 'templates') {
  if (!Array.isArray(templates) || templates.length === 0) {
    throw new Error(`模板配置校验失败（${collectionLabel}）：模板集合不能为空`);
  }

  const idSet = new Set();

  for (let index = 0; index < templates.length; index += 1) {
    const template = assertTemplateSchema(templates[index], `${collectionLabel}[${index}]`);
    const templateId = template.id.trim();

    if (idSet.has(templateId)) {
      throw new Error(`模板配置校验失败（${collectionLabel}）：模板 id 重复 ${templateId}`);
    }

    idSet.add(templateId);
  }

  return templates;
}
