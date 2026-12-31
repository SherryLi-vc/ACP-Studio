// ACP Studio web/errors.mjs
// Contract: {error:string, code:string, params:object}
// Pure ES module, no imports, no retries, no side effects.

const MESSAGES = {
  STALE_STATE: {
    zh: '状态已变化，请刷新后重试',
    en: 'This project changed. Refresh and try again.'
  },
  STALE_INPUT: {
    zh: '输入版本已变化',
    en: 'The input has been updated. Please review it.'
  },
  STALE_REVIEW: {
    zh: '任务验收依据已变化，请重新核对',
    en: 'Review the updated requirements before approving this task.'
  },
  STALE_SUBMISSION: {
    zh: '当前提交已变化，请重新核对',
    en: 'This submission has changed. Please check it again.'
  },
  STALE_BUILD: {
    zh: '页面版本已变化，请刷新后重试',
    en: 'The page has been updated. Please refresh and try again.'
  },
  STALE_CONTRACT: {
    zh: '约定或验收输入已变化',
    en: 'The agreement or review input has changed.'
  },
  SESSION_REQUIRED: {
    zh: '请从启动入口重新连接',
    en: 'Please reconnect from the launcher.'
  },
  SESSION_TAKEN: {
    zh: '本次启动已绑定另一个浏览器。可在启动窗口停止后重新打开。',
    en: 'This launch is already tied to another browser. Stop it in the launcher window and open it again.'
  },
  READ_ONLY: {
    zh: '只读入口不接受操作',
    en: 'This view is read-only. Actions are not allowed here.'
  },
  REQUIRED: {
    zh: '请补全必填内容并检查长度',
    en: 'Please fill in the required fields and check their length.'
  },
  INVALID_REQUEST: {
    zh: '请求字段无效，请检查格式',
    en: 'A request field is invalid. Please check the format.'
  },
  RUNNER_FAILED: {
    zh: '执行器退出异常',
    en: 'The runner quit unexpectedly.'
  },
  SERVICE_FAILED: {
    zh: '服务未完成操作，请检查本机数据目录',
    en: 'The service could not finish. Please check the local data folder.'
  },
  DUPLICATE_ROLE: {
    zh: '成员名称或目录重复',
    en: 'A member name or folder is duplicated.'
  },
  DUPLICATE_TASK: {
    zh: '分工重复，请区分任务目标',
    en: 'This task is duplicated. Please give it a different goal.'
  },
  INVALID_RULE: {
    zh: '检查配置无效',
    en: 'The check setup is invalid.'
  },
  MISSING_TASK: {
    zh: '任务不存在',
    en: 'The task does not exist.'
  },
  PROJECT_STOPPED: {
    zh: '项目当前不允许执行，请刷新状态',
    en: 'The project cannot run right now. Please refresh its status.'
  },
  CHECK_FAILED: {
    zh: '第 {index} 条检查未通过，请查看文件并退回修正',
    en: 'Check {index} did not pass. Please look at the file, then send it back for fixes.'
  }
};

const UNKNOWN = {
  zh: '请求未成功，请稍后重试',
  en: 'The request did not succeed. Please try again later.'
};

const FALLBACKS = {
  0: {
    zh: '无法连接服务，请检查本机服务是否已启动',
    en: 'Cannot reach the service. Please check that it is running.'
  },
  401: {
    zh: '连接已失效，请从启动入口重新连接（无需登录）',
    en: 'Your session expired. Please reconnect from the launcher (no login needed).'
  },
  403: {
    zh: '没有权限执行此操作',
    en: 'You are not allowed to do this.'
  },
  409: {
    zh: '状态冲突，请刷新后重试',
    en: 'There is a conflict. Please refresh and try again.'
  }
};

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function hasOnlyOwnKeys(obj, keys) {
  for (const key of keys) {
    if (!Object.prototype.hasOwnProperty.call(obj, key)) return false;
  }
  return Object.keys(obj).length === keys.length;
}

// Single validated resolver shared by errorMessage and responseError.
// Returns a stable reason code: a known code, 'UNKNOWN', or null (fallback path).
function resolveReason(payload) {
  if (!isPlainObject(payload)) return null;
  if (!Object.prototype.hasOwnProperty.call(payload, 'error') || typeof payload.error !== 'string' || payload.error.trim() === '') return null;
  if (!Object.prototype.hasOwnProperty.call(payload, 'code') || typeof payload.code !== 'string') return 'UNKNOWN';
  if (!Object.prototype.hasOwnProperty.call(payload, 'params')) return 'UNKNOWN';
  if (!Object.prototype.hasOwnProperty.call(MESSAGES, payload.code)) return 'UNKNOWN';

  const params = payload.params;
  if (!isPlainObject(params)) return 'UNKNOWN';

  if (payload.code === 'CHECK_FAILED') {
    if (!hasOnlyOwnKeys(params, ['index'])) return 'UNKNOWN';
    const index = params.index;
    if (typeof index !== 'number' || !Number.isInteger(index) || index < 1 || index > 16) {
      return 'UNKNOWN';
    }
    return 'CHECK_FAILED';
  }

  if (Object.keys(params).length !== 0) return 'UNKNOWN';
  return payload.code;
}

function pick(locale) {
  return locale === 'en' ? 'en' : 'zh';
}

function makeError(reason, message, status) {
  const err = new Error(message);
  err.reason = reason;
  err.code = status;
  return err;
}

export function errorMessage(payload, locale = 'zh-CN', status = 0) {
  const lang = pick(locale);
  const reason = resolveReason(payload);

  if (reason === 'UNKNOWN') {
    // Preserve the original nonblank error string verbatim, no guessing.
    return makeError('UNKNOWN', payload.error, status);
  }

  if (reason !== null) {
    const template = MESSAGES[reason][lang];
    const message =
      reason === 'CHECK_FAILED'
        ? template.replace('{index}', String(payload.params.index))
        : template;
    return makeError(reason, message, status);
  }

  // Fallback path for missing/invalid envelope.
  const fallback =
    FALLBACKS[status] !== undefined
      ? FALLBACKS[status]
      : status >= 500 && status <= 599
      ? { zh: '服务出了点问题，请稍后重试', en: 'The service hit a problem. Please try again later.' }
      : UNKNOWN;
  return makeError('UNKNOWN', fallback[lang], status);
}

export async function responseError(response, locale = 'zh-CN') {
  const status = typeof response === 'object' && response !== null && Number.isInteger(response.status)
    ? response.status
    : 0;
  let payload = null;
  try {
    const text = await response.text();
    payload = JSON.parse(text); // parsed once; malformed JSON falls back below
  } catch {
    payload = null;
  }
  return errorMessage(payload, locale, status);
}
