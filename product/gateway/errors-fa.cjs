// LAB_ONLY: Persian error-code registry for the HomeNet OS gateway backend.
//
// Pure data + formatting helpers only: no I/O, no device access, no logging.
// Callers throw/return a stable machine code; the panel shows `messageFa`.
// HTTP statuses mirror the existing core-host replies (400 validation,
// 403 role, 409 state conflict, 503 active-config/guest unavailable).
//
// Secret-leakage rule: formatError() NEVER echoes an unknown error's raw
// message or stack (either may embed credentials), and any caller-supplied
// `details` are deep-sanitised: secret-looking keys are dropped and
// credential-looking substrings in strings are redacted.
'use strict';

const ERRORS_SCHEMA = 1;
const UNKNOWN = 'UNKNOWN';
const REDACTED = '[REDACTED]';
const MAX_DETAIL_DEPTH = 4;
const MAX_DETAIL_STRING = 200;
const MAX_DETAIL_ITEMS = 32;

// code -> [httpStatus, retryable, messageFa, messageEn]
// retryable = retrying the SAME request unchanged may succeed later.
// Validation/role errors are never retryable; transient unavailability is.
const DEFINITIONS = [
  // --- Domain codes emitted by core-host / config-backup / backup ---
  ['ACTIVE_CONFIG_UNAVAILABLE', 503, true,
    'پیکربندی فعال در دسترس نیست؛ کمی بعد دوباره تلاش کنید.',
    'Active configuration is unavailable; retry shortly.'],
  ['EXPECTED_REVISION_REQUIRED', 400, false,
    'شمارهٔ نسخهٔ مورد انتظار (expectedRevision) لازم است.',
    'expectedRevision is required.'],
  ['GUEST_PROTOCOL_ERROR', 503, true,
    'خطای پروتکل مهمان رخ داد؛ کمی بعد دوباره تلاش کنید.',
    'Guest protocol error; retry shortly.'],
  ['INVALID_ACTIVE_CONFIG', 409, false,
    'پیکربندی فعال معتبر نیست و عملیات انجام نشد.',
    'Active configuration is invalid; operation not applied.'],
  ['INVALID_CONFIRM_SECONDS', 400, false,
    'مدت تأیید (confirmSeconds) باید عدد صحیح بین ۰ تا ۳۶۰۰ باشد.',
    'confirmSeconds must be an integer between 0 and 3600.'],
  ['INVALID_TARGET', 400, false,
    'هدف مشخص‌شده معتبر نیست.',
    'The specified target is invalid.'],
  ['OPERATOR_REQUIRED', 403, false,
    'برای این عملیات دسترسی اپراتور یا مدیر لازم است.',
    'Operator or admin access is required for this operation.'],
  ['RESTORE_UNVERIFIED', 409, false,
    'بازیابی انجام شد اما تأیید نشد؛ وضعیت فعلی را بررسی کنید و کورکورانه تکرار نکنید.',
    'Restore was applied but could not be verified; inspect current state before retrying.'],
  ['TEMPLATE_ID_REQUIRED', 400, false,
    'شناسهٔ قالب (id) لازم است.',
    'Template id is required.'],
  ['UNEXPECTED_FIELD', 400, false,
    'فیلد غیرمنتظره‌ای در درخواست ارسال شده است.',
    'Request contains an unexpected field.'],
  ['INVALID_PERSISTENT_STATE', 422, false,
    'وضعیت ذخیره‌شده معتبر نیست و بازیابی انجام نشد.',
    'Persistent state is invalid; restore was not applied.'],
  ['LEDGER_UNAVAILABLE', 503, true,
    'دفتر ثبت مصرف در دسترس نیست؛ کمی بعد دوباره تلاش کنید.',
    'Accounting ledger is unavailable; retry shortly.'],
  ['PERSISTENT_LEDGER_UNAVAILABLE', 409, false,
    'دفتر ثبت پایدار در دسترس نیست و بازیابی انجام نشد.',
    'Persistent ledger is unavailable; restore was not applied.'],

  ['RUNTIME_UNAVAILABLE', 503, true,
    'موتور VPN در دسترس نیست؛ وضعیت را بررسی کنید.',
    'RUNTIME_UNAVAILABLE'],
  ['INVALID_HOMENET_VPN_RUNTIME', 503, true,
    'تنظیم اجرای موتور VPN معتبر نیست.',
    'INVALID_HOMENET_VPN_RUNTIME'],
  ['INVALID_HOMENET_VPN_BUDGET', 503, true,
    'بودجه منابع VPN معتبر نیست.',
    'INVALID_HOMENET_VPN_BUDGET'],
  ['INVALID_HOMENET_VPN_CONFIRMED_RAM_MB', 503, true,
    'مقدار RAM تأییدشده معتبر نیست.',
    'INVALID_HOMENET_VPN_CONFIRMED_RAM_MB'],
  ['INVALID_HOMENET_VPN_REFRESH_INTERVAL_MS', 503, true,
    'فاصله به‌روزرسانی اشتراک معتبر نیست.',
    'INVALID_HOMENET_VPN_REFRESH_INTERVAL_MS'],
  ['INVALID_HOMENET_VPN_SOURCES', 503, true,
    'منابع اشتراک VPN معتبر نیستند.',
    'INVALID_HOMENET_VPN_SOURCES'],
  ['INVALID_HOMENET_VPN_TUNNELS', 503, true,
    'تنظیم تونل‌های VPN معتبر نیست.',
    'INVALID_HOMENET_VPN_TUNNELS'],
  ['VPN_RUNTIME_STACK_INVALID', 503, true,
    'موتور VPN به‌درستی راه‌اندازی نشد.',
    'VPN_RUNTIME_STACK_INVALID'],
  ['VPN_SHUTDOWN_PARTIAL_FAILURE', 503, true,
    'خاموش‌کردن VPN کامل نشد؛ بخشی از فرایندها ممکن است هنوز فعال باشند.',
    'VPN_SHUTDOWN_PARTIAL_FAILURE'],
  ['RESOURCE_BUDGET_EXCEEDED', 503, true,
    'سقف بودجه منابع VPN پر شده است؛ تونل یا خروجی دیگری اضافه نمی‌شود.',
    'RESOURCE_BUDGET_EXCEEDED'],
  ['RESOURCE_BUDGET_PROCESS_LIMIT', 503, true,
    'سقف تعداد فرایندهای VPN پر شده است.',
    'RESOURCE_BUDGET_PROCESS_LIMIT'],
  ['RESOURCE_BUDGET_OUTBOUND_LIMIT', 503, true,
    'سقف تعداد خروجی‌های VPN پر شده است.',
    'RESOURCE_BUDGET_OUTBOUND_LIMIT'],
  ['RESOURCE_BUDGET_RSS_LIMIT', 503, true,
    'سقف مصرف حافظه VPN پر شده است.',
    'RESOURCE_BUDGET_RSS_LIMIT'],
  ['SCHEDULER_UNAVAILABLE', 503, true,
    'زمان‌بند به‌روزرسانی اشتراک در دسترس نیست.',
    'SCHEDULER_UNAVAILABLE'],
  ['INVALID_SCHEDULER_STATE', 503, true,
    'وضعیت ذخیره‌شده زمان‌بند معتبر نیست.',
    'INVALID_SCHEDULER_STATE'],
  ['FETCHER_REQUIRED', 503, true,
    'دریافت‌کننده اشتراک تنظیم نشده است.',
    'FETCHER_REQUIRED'],
  ['NO_VPN_BINARY_AVAILABLE', 503, true,
    'باینری موتور VPN پیدا نشد.',
    'NO_VPN_BINARY_AVAILABLE'],
  // --- Common HTTP errors ---
  ['BAD_REQUEST', 400, false,
    'درخواست نامعتبر است.', 'Bad request.'],
  ['UNAUTHORIZED', 401, false,
    'احراز هویت لازم است؛ وارد شوید.', 'Authentication is required.'],
  ['AUTH_REQUIRED', 401, false,
    'احراز هویت لازم است؛ وارد شوید.', 'Authentication is required.'],
  ['FORBIDDEN', 403, false,
    'اجازهٔ انجام این عملیات را ندارید.', 'You are not allowed to perform this operation.'],
  ['ADMIN_REQUIRED', 403, false,
    'برای این عملیات دسترسی مدیر لازم است.', 'Admin access is required for this operation.'],
  ['NOT_FOUND', 404, false,
    'مورد درخواستی یافت نشد.', 'The requested item was not found.'],
  ['UNKNOWN_OPERATION', 404, false,
    'عملیات درخواستی شناخته‌شده نیست.', 'Unknown operation.'],
  ['CONFLICT', 409, false,
    'درخواست با وضعیت فعلی تعارض دارد.', 'Request conflicts with the current state.'],
  ['REVISION_CONFLICT', 409, false,
    'نسخه تغییر کرده است؛ صفحه را تازه‌سازی و دوباره بررسی کنید.',
    'Revision has changed; refresh and review before retrying.'],
  ['OPERATION_IN_PROGRESS', 409, true,
    'عملیات دیگری در حال انجام است؛ کمی بعد دوباره تلاش کنید.',
    'Another operation is in progress; retry shortly.'],
  ['PAYLOAD_TOO_LARGE', 413, false,
    'حجم درخواست بیش از حد مجاز است.', 'Request payload is too large.'],
  ['UNSUPPORTED_MEDIA_TYPE', 415, false,
    'نوع محتوای درخواست پشتیبانی نمی‌شود.', 'Unsupported media type.'],
  ['JSON_REQUIRED', 415, false,
    'بدنهٔ درخواست باید JSON باشد.', 'Request body must be JSON.'],
  ['VALIDATION_FAILED', 422, false,
    'داده‌های ارسالی معتبر نیستند.', 'Submitted data failed validation.'],
  ['UNPROCESSABLE_ENTITY', 422, false,
    'داده‌های ارسالی قابل پردازش نیستند.', 'Submitted data could not be processed.'],
  ['TOO_MANY_REQUESTS', 429, true,
    'درخواست‌های زیادی ارسال شده است؛ کمی صبر کنید و دوباره تلاش کنید.',
    'Too many requests; wait and retry.'],
  ['INTERNAL_ERROR', 500, false,
    'خطای داخلی رخ داد.', 'Internal error.'],
  ['SERVICE_UNAVAILABLE', 503, true,
    'سرویس موقتاً در دسترس نیست؛ کمی بعد دوباره تلاش کنید.',
    'Service is temporarily unavailable; retry shortly.'],
  ['OPERATION_TIMEOUT', 503, true,
    'عملیات در مهلت مقرر تمام نشد؛ کمی بعد دوباره تلاش کنید.',
    'Operation timed out; retry shortly.'],
];

const ERRORS = Object.freeze(Object.fromEntries(DEFINITIONS.map(
  ([code, httpStatus, retryable, messageFa, messageEn]) => [code, Object.freeze({
    code, httpStatus, status: httpStatus, retryable, messageFa, messageEn,
  })],
)));

// First code registered for each HTTP status (for errorForStatus()).
const STATUS_TO_CODE = Object.freeze(Object.fromEntries(
  [400, 401, 403, 404, 409, 413, 415, 422, 429, 500, 503].map((status) => {
    const preferred = {
      400: 'BAD_REQUEST', 401: 'UNAUTHORIZED', 403: 'FORBIDDEN',
      404: 'NOT_FOUND', 409: 'CONFLICT', 413: 'PAYLOAD_TOO_LARGE',
      415: 'UNSUPPORTED_MEDIA_TYPE', 422: 'VALIDATION_FAILED',
      429: 'TOO_MANY_REQUESTS', 500: 'INTERNAL_ERROR', 503: 'SERVICE_UNAVAILABLE',
    }[status];
    return [status, preferred];
  }),
));

const SECRET_KEY = /(pass(word|wd)?|psk|secret|token|auth|cookie|session|private[_-]?key|api[_-]?key|credential|otp|pin$)/i;

// Redact credential-looking substrings inside an otherwise safe string:
// key=value / key: value pairs, Bearer tokens, URL userinfo, and
// subscription-style URIs (vless://, vmess://, trojan://, ss://, ...).
function redactString(value) {
  return value
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s'"]+/gi, (uri) => {
      const scheme = uri.slice(0, uri.indexOf('://'));
      return /^(https?)$/i.test(scheme) && !uri.includes('@')
        ? uri
        : `${scheme}://${REDACTED}`;
    })
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, `Bearer ${REDACTED}`)
    .replace(
      /\b(password|passwd|psk|secret|token|auth_token|api_key|private_key|cookie|session_id)\s*[:=]\s*[^\s,;]+/gi,
      `$1=${REDACTED}`,
    );
}

function sanitizeDetails(value, depth = 0) {
  if (depth > MAX_DETAIL_DEPTH) return REDACTED;
  if (typeof value === 'string') {
    const redacted = redactString(value);
    return redacted.length > MAX_DETAIL_STRING
      ? `${redacted.slice(0, MAX_DETAIL_STRING)}…`
      : redacted;
  }
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'boolean' || value === null) return value;
  if (Array.isArray(value)) {
    return value.slice(0, MAX_DETAIL_ITEMS).map((item) => sanitizeDetails(item, depth + 1));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).slice(0, MAX_DETAIL_ITEMS)) {
      if (SECRET_KEY.test(key)) continue; // drop, never mask-and-keep
      // Guard against prototype-polluting keys in echoed details.
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      out[key] = sanitizeDetails(value[key], depth + 1);
    }
    return out;
  }
  return undefined; // functions/symbols/bigints/undefined are not echoed
}

// Accept "CODE" or "CODE:SUB1,SUB2" (config-backup style). Sub-codes are
// kept only if they are plain SCREAMING_SNAKE tokens, so nothing free-form
// (and therefore nothing secret) can ride along.
function parseCode(raw) {
  if (typeof raw !== 'string') return { code: null, subCodes: [] };
  const [head, ...rest] = raw.trim().split(':');
  const code = head.toUpperCase();
  if (!Object.hasOwn(ERRORS, code)) return { code: null, subCodes: [] };
  const subCodes = rest.join(':').split(',')
    .map((s) => s.trim().toUpperCase())
    .filter((s) => /^[A-Z][A-Z0-9_]{0,63}$/.test(s))
    .slice(0, MAX_DETAIL_ITEMS);
  return { code, subCodes };
}

function isKnownError(code) { return parseCode(code).code !== null; }
function getError(code) {
  const { code: known } = parseCode(code);
  return known ? ERRORS[known] : null;
}
function listErrors() { return Object.values(ERRORS).map((e) => ({ ...e })); }
function httpStatusFor(code, fallback = 500) {
  const entry = getError(code);
  return entry ? entry.httpStatus : fallback;
}
function isRetryable(code) {
  const entry = getError(code);
  return entry ? entry.retryable : false;
}
function errorForStatus(status) {
  const code = STATUS_TO_CODE[status];
  return code ? ERRORS[code] : null;
}

// Error object carrying the registry fields. `message` stays the stable
// code (safe to log/compare); the Persian text lives in `messageFa`.
function createError(code, details) {
  const parsed = parseCode(code);
  const entry = parsed.code ? ERRORS[parsed.code] : ERRORS.INTERNAL_ERROR;
  const err = new Error(entry.code);
  err.name = 'HomeNetError';
  err.code = entry.code;
  err.httpStatus = entry.httpStatus;
  err.status = entry.httpStatus;
  err.retryable = entry.retryable;
  err.messageFa = entry.messageFa;
  err.messageEn = entry.messageEn;
  if (parsed.subCodes.length) err.subCodes = parsed.subCodes;
  if (details !== undefined) err.details = sanitizeDetails(details);
  return err;
}

// Normalise anything thrown/returned into a wire-safe payload:
//   { ok:false, error, code, httpStatus, status, retryable,
//     messageFa, message, messageEn, subCodes?, details? }
// Unknown input collapses to INTERNAL_ERROR with the generic Persian
// message — the original message/stack/details are never echoed.
function formatError(input, options = {}) {
  const opts = options && typeof options === 'object' ? options : {};
  let rawCode = null;
  let details = opts.details;
  if (typeof input === 'string') {
    rawCode = input;
  } else if (input && typeof input === 'object') {
    rawCode = typeof input.code === 'string' ? input.code
      : typeof input.error === 'string' ? input.error
        : typeof input.message === 'string' ? input.message : null;
    if (details === undefined && input.details !== undefined) details = input.details;
    if (details === undefined && typeof input.field === 'string') {
      details = { field: input.field };
    }
  }
  const parsed = parseCode(rawCode);
  const entry = parsed.code ? ERRORS[parsed.code] : ERRORS.INTERNAL_ERROR;
  const out = {
    ok: false,
    error: entry.code,
    code: entry.code,
    httpStatus: entry.httpStatus,
    status: entry.httpStatus,
    retryable: entry.retryable,
    messageFa: entry.messageFa,
    message: entry.messageFa,
    messageEn: entry.messageEn,
  };
  const subCodes = parsed.subCodes.length ? parsed.subCodes
    : (input && Array.isArray(input.subCodes)
      ? input.subCodes.filter((s) => typeof s === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(s))
      : []);
  if (subCodes.length) out.subCodes = subCodes.slice(0, MAX_DETAIL_ITEMS);
  if (parsed.code && details !== undefined) {
    const clean = sanitizeDetails(details);
    if (clean !== undefined) out.details = clean;
  }
  return out;
}

module.exports = {
  ERRORS_SCHEMA,
  UNKNOWN,
  REDACTED,
  ERRORS,
  STATUS_TO_CODE,
  isKnownError,
  getError,
  listErrors,
  httpStatusFor,
  isRetryable,
  errorForStatus,
  createError,
  formatError,
  sanitizeDetails,
  redactString,
};
