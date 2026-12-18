'use strict';

/** "mongodb+srv://user:pass@host/db?x" -> "mongodb+srv://user:****@host" (safe to log). */
function redactMongoUri(uri) {
  const m = /^(mongodb(?:\+srv)?:\/\/)(?:([^:@/]+)(?::[^@/]*)?@)?([^/?]+)/.exec(String(uri || ''));
  if (!m) return '(invalid MongoDB URI)';
  return `${m[1]}${m[2] ? `${m[2]}:****@` : ''}${m[3]}`;
}

const isLocalUri = (uri) => /^mongodb:\/\/(?:[^@/]*@)?(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/.test(String(uri || ''));

module.exports = { redactMongoUri, isLocalUri };
