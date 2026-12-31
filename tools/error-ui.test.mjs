import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage, responseError } from '../ACP-Studio/web/errors.mjs';

const STATIC_CODES = [
  ['STALE_STATE', '状态已变化，请刷新后重试'],
  ['STALE_INPUT', '输入版本已变化'],
  ['STALE_REVIEW', '任务验收依据已变化，请重新核对'],
  ['STALE_SUBMISSION', '当前提交已变化，请重新核对'],
  ['STALE_BUILD', '页面版本已变化，请刷新后重试'],
  ['STALE_CONTRACT', '约定或验收输入已变化'],
  ['SESSION_REQUIRED', '请从启动入口重新连接'],
  ['SESSION_TAKEN', '本次启动已绑定另一个浏览器。可在启动窗口停止后重新打开。'],
  ['READ_ONLY', '只读入口不接受操作'],
  ['REQUIRED', '请补全必填内容并检查长度'],
  ['INVALID_REQUEST', '请求字段无效，请检查格式'],
  ['RUNNER_FAILED', '执行器退出异常'],
  ['SERVICE_FAILED', '服务未完成操作，请检查本机数据目录'],
  ['DUPLICATE_ROLE', '成员名称或目录重复'],
  ['DUPLICATE_TASK', '分工重复，请区分任务目标'],
  ['INVALID_RULE', '检查配置无效'],
  ['MISSING_TASK', '任务不存在'],
  ['PROJECT_STOPPED', '项目当前不允许执行，请刷新状态']
];

const EN_TEXTS = new Set();

test('static codes: zh-CN default keeps exact Chinese and reason/code', () => {
  for (const [code, zh] of STATIC_CODES) {
    const err = errorMessage({ error: 'raw', code, params: {} });
    assert.equal(err.reason, code);
    assert.equal(err.message, zh);
    assert.equal(err.code, 0);
  }
});

test('static codes: en gives friendly English differing per code and non-Chinese', () => {
  for (const [code] of STATIC_CODES) {
    const err = errorMessage({ error: 'raw', code, params: {} }, 'en');
    assert.equal(err.reason, code);
    assert.ok(err.message.length > 0);
    assert.ok(!/[\u4e00-\u9fff]/.test(err.message), `${code} must be plain English`);
    EN_TEXTS.add(err.message);
  }
  assert.equal(EN_TEXTS.size, STATIC_CODES.length);
});

test('CHECK_FAILED with valid index 1..16 renders params', () => {
  for (let i = 1; i <= 16; i++) {
    const zh = errorMessage({ error: 'x', code: 'CHECK_FAILED', params: { index: i } });
    assert.equal(zh.reason, 'CHECK_FAILED');
    assert.equal(zh.message, `第 ${i} 条检查未通过，请查看文件并退回修正`);
    const en = errorMessage({ error: 'x', code: 'CHECK_FAILED', params: { index: i } }, 'en');
    assert.ok(en.message.includes(String(i)));
    assert.ok(!/[\u4e00-\u9fff]/.test(en.message));
  }
});

test('CHECK_FAILED rejects out-of-range, non-integer, string, extra, missing index', () => {
  const bad = [
    { index: 0 }, { index: 17 }, { index: 1.5 }, { index: '3' }, { index: NaN },
    { index: 2, extra: 1 }, {}, { index: null }, { index: true }
  ];
  for (const params of bad) {
    const err = errorMessage({ error: '原始错误文本', code: 'CHECK_FAILED', params });
    assert.equal(err.reason, 'UNKNOWN');
    assert.equal(err.message, '原始错误文本');
  }
});

test('static codes reject non-empty params', () => {
  const err = errorMessage({ error: 'keep me', code: 'MISSING_TASK', params: { index: 1 } });
  assert.equal(err.reason, 'UNKNOWN');
  assert.equal(err.message, 'keep me');
});

test('params must be a non-array object', () => {
  for (const params of [undefined, null, [], 'x', 3, [{ index: 1 }]]) {
    const err = errorMessage({ error: 'exact string', code: 'STALE_STATE', params });
    assert.equal(err.reason, 'UNKNOWN');
    assert.equal(err.message, 'exact string');
  }
});

test('unknown code preserves exact original string, no substring guessing', () => {
  const err = errorMessage({ error: '  状态已变化，请刷新后重试  ', code: 'STALE_STATEISH', params: {} });
  assert.equal(err.reason, 'UNKNOWN');
  assert.equal(err.message, '  状态已变化，请刷新后重试  ');
});

test('non-string or blank error field goes to fallback, not UNKNOWN verbatim', () => {
  for (const error of ['', '   ', 42, null, undefined]) {
    const err = errorMessage({ error, code: 'STALE_STATE', params: {} });
    assert.equal(err.reason, 'UNKNOWN');
    assert.notEqual(err.message, '状态已变化，请刷新后重试');
  }
});

test('inherited fields are not accepted (only own properties)', () => {
  const proto = { error: 'e', code: 'STALE_STATE', params: {} };
  const payload = Object.create(proto);
  const err = errorMessage(payload);
  assert.equal(err.reason, 'UNKNOWN');
  assert.ok(err.message.length > 0);

  const paramsProto = { index: 1 };
  const inheritedParams = Object.create(paramsProto);
  const err2 = errorMessage({ error: 'm', code: 'CHECK_FAILED', params: inheritedParams });
  assert.equal(err2.reason, 'UNKNOWN');
  assert.equal(err2.message, 'm');

  const withOwn = Object.assign(Object.create(null), { error: 'm', code: 'STALE_INPUT', params: {} });
  assert.equal(errorMessage(withOwn).reason, 'STALE_INPUT');
});

test('fallbacks: status 0 network, 401 launcher (no login), 403, 409, 5xx', () => {
  const net = errorMessage(null, 'en', 0);
  assert.equal(net.reason, 'UNKNOWN');
  assert.equal(net.code, 0);
  assert.ok(/service/i.test(net.message));

  const unauth = errorMessage(null, 'en', 401);
  assert.ok(/launcher/i.test(unauth.message));
  assert.ok(/no login/i.test(unauth.message));

  const zh401 = errorMessage(undefined, 'zh-CN', 401);
  assert.ok(zh401.message.includes('启动入口'));
  assert.ok(zh401.message.includes('无需登录'));

  assert.ok(errorMessage(null, 'en', 403).message.length > 0);
  assert.ok(/conflict/i.test(errorMessage(null, 'en', 409).message));
  assert.ok(/later/i.test(errorMessage(null, 'en', 503).message));
  assert.ok(/later/i.test(errorMessage({}, 'en', 500).message));
  assert.ok(errorMessage(null, 'zh-CN', 500).message.length > 0);
});

test('valid code still wins over status; empty status with valid payload works', () => {
  const err = errorMessage({ error: 'e', code: 'READ_ONLY', params: {} }, 'zh-CN', 500);
  assert.equal(err.reason, 'READ_ONLY');
  assert.equal(err.code, 500);
  const noStatus = errorMessage({ error: 'e', code: 'READ_ONLY', params: {} });
  assert.equal(noStatus.code, 0);
  assert.equal(noStatus.reason, 'READ_ONLY');
});

function mockResponse(status, body) {
  return {
    status,
    async text() {
      if (body instanceof Error) throw body;
      return body;
    }
  };
}

test('responseError parses JSON once and uses response.status', async () => {
  let calls = 0;
  const res = {
    status: 409,
    async text() {
      calls++;
      return JSON.stringify({ error: 'e', code: 'STALE_SUBMISSION', params: {} });
    }
  };
  const err = await responseError(res, 'en');
  assert.equal(calls, 1);
  assert.equal(err.reason, 'STALE_SUBMISSION');
  assert.equal(err.code, 409);
  assert.ok(!/[\u4e00-\u9fff]/.test(err.message));
});

test('responseError with malformed JSON falls back by status, no retries', async () => {
  let calls = 0;
  const res = {
    status: 500,
    async text() {
      calls++;
      return '{not json';
    }
  };
  const err = await responseError(res, 'en');
  assert.equal(calls, 1);
  assert.equal(err.reason, 'UNKNOWN');
  assert.equal(err.code, 500);
  assert.ok(/later/i.test(err.message));
});

test('responseError: unreadable body and missing status default to 0 network fallback', async () => {
  const e1 = await responseError(mockResponse(0, new Error('boom')), 'en');
  assert.equal(e1.code, 0);
  assert.equal(e1.reason, 'UNKNOWN');
  const e2 = await responseError({ async text() { return '{}'; } }, 'zh-CN');
  assert.equal(e2.code, 0);
  assert.ok(e2.message.length > 0);
});

test('responseError: unknown code keeps verbatim error and http status', async () => {
  const err = await responseError(
    mockResponse(400, JSON.stringify({ error: '原始文本', code: 'NOPE', params: {} })),
    'en'
  );
  assert.equal(err.reason, 'UNKNOWN');
  assert.equal(err.code, 400);
  assert.equal(err.message, '原始文本');
});

test('errors carry stable .reason and numeric .code, plain friendly text, no HTML', () => {
  const samples = [
    errorMessage({ error: 'e', code: 'SESSION_TAKEN', params: {} }, 'en'),
    errorMessage({ error: 'e', code: 'CHECK_FAILED', params: { index: 7 } }, 'zh-CN')
  ];
  for (const err of samples) {
    assert.ok(err instanceof Error);
    assert.equal(typeof err.reason, 'string');
    assert.equal(typeof err.code, 'number');
    assert.ok(!/[<>]/.test(err.message));
  }
});

test('older servers may send a plain error without code or params', async () => {
  const message = '  未知提示 <file>  ';
  const response = {status: 409, text: async () => JSON.stringify({error: message})};
  const err = await responseError(response, 'en');
  assert.equal(err.message, message);
  assert.equal(err.reason, 'UNKNOWN');
  assert.equal(err.code, 409);
});
