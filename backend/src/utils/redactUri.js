'use strict';

const HOST_LIST_RE = /^(?:\[[0-9a-f:.]+\]|[^:,[\]]+)(?::\d+)?(?:,(?:\[[0-9a-f:.]+\]|[^:,[\]]+)(?::\d+)?)*$/i;

/**
 * "mongodb+srv://user:pass@host/db?x" -> "mongodb+srv://user:****@host" (safe to log).
 * A password pasted without escaping can contain "@", "/" or "?", so everything before the last
 * "@" counts as credentials, and whatever does not look like a host is not printed at all.
 */
function redactMongoUri(uri) {
  const m = /^(mongodb(?:\+srv)?:\/\/)(?:(.*)@)?([^/?]+)/s.exec(String(uri || ''));
  if (!m || !HOST_LIST_RE.test(m[3])) return '(invalid MongoDB URI)';
  if (!m[2]) return `${m[1]}${m[3]}`;
  const user = m[2].split(':')[0];
  return `${m[1]}${/^[^@/?]+$/.test(user) ? `${user}:` : ''}****@${m[3]}`;
}

const isLocalUri = (uri) => /^mongodb:\/\/(?:[^@/]*@)?(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/.test(String(uri || ''));

module.exports = { redactMongoUri, isLocalUri };
