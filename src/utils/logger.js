// Console logger that redacts sensitive fields. Pass data as objects, not pre-built strings,
// so that fields can be recognised by name.
const HIDDEN = '[REDACTED]';

// Matched against the field name in lower case without - or _.
const CONTAINS = /password|passwd|secret|token|authorization|cookie|apikey|signature|cvv|cardnumber|redisurl/;
const EXACT = new Set(['auth', 'pwd', 'pin', 'otp', 'code']);

const isSensitive = (name, { includeCode = false } = {}) => {
  const key = String(name).toLowerCase().replace(/[-_]/g, '');
  if (key === 'code') return includeCode; // an OAuth code in a URL, but an error code in an object
  return CONTAINS.test(key) || EXACT.has(key);
};

const redactString = (text) =>
  text
    .replace(/\b(Bearer|Basic)\s+[^\s,;"']+/gi, `$1 ${HIDDEN}`)
    .replace(/\b([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi, `$1${HIDDEN}@`)
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, HIDDEN);

const redactUrl = (url) => {
  const [path, ...rest] = String(url).split('?');
  if (rest.length === 0) return path;
  const query = rest
    .join('?')
    .split('&')
    .map((pair) => {
      const [name] = pair.split('=');
      let decoded = name;
      try {
        decoded = decodeURIComponent(name);
      } catch {
        return HIDDEN;
      }
      return isSensitive(decoded, { includeCode: true }) ? `${name}=${HIDDEN}` : pair;
    })
    .join('&');
  return redactString(`${path}?${query}`);
};

// Type, code and stack locations. Error messages can hold passwords, SQL or personal data.
const describeError = (err) => {
  const source = err || {};
  const frames = String(source.stack || '')
    .split('\n')
    .filter((line) => /^\s+at /.test(line));
  const label = [source.name || typeof err, source.code, source.sqlState].filter(Boolean).join(' ');
  return [label, ...frames].join('\n');
};

const redact = (value, seen = new WeakSet(), depth = 0) => {
  if (typeof value === 'string') return redactString(value);
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Error) return describeError(value);
  if (Buffer.isBuffer(value)) return `[Buffer ${value.length} bytes]`;
  if (value instanceof Date) return value;
  if (seen.has(value) || depth > 6) return '[Truncated]';
  seen.add(value);
  const result = Array.isArray(value)
    ? value.map((item) => redact(item, seen, depth + 1))
    : Object.fromEntries(
        Object.entries(value).map(([key, item]) => [
          key,
          isSensitive(key) ? HIDDEN : redact(item, seen, depth + 1),
        ])
      );
  seen.delete(value);
  return result;
};

const write = (method) => (...args) => console[method](...args.map((arg) => redact(arg)));

module.exports = {
  log: write('log'),
  warn: write('warn'),
  error: write('error'),
  redact,
  redactUrl,
  describeError,
};
