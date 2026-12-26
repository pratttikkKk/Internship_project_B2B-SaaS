'use strict';
const net = require('net');

const SUPPORTED_ENVS = Object.freeze(['development', 'test', 'production']);
const DEV_JWT_SECRET = 'dev-only-insecure-jwt-secret-change-in-prod';

/**
 * NODE_ENV must be set explicitly. A missing or unknown value used to fall back to
 * "development", which silently enabled the dev JWT secret and dev tenant selection.
 */
function resolveNodeEnv(value) {
  const env = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!env) {
    throw new Error(`NODE_ENV must be set explicitly (one of: ${SUPPORTED_ENVS.join(', ')})`);
  }
  if (!SUPPORTED_ENVS.includes(env)) {
    throw new Error(`Unsupported NODE_ENV "${value}" (expected one of: ${SUPPORTED_ENVS.join(', ')})`);
  }
  return env;
}

/** Production secret rules. Never includes the secret value in the error message. */
function assertProductionSecrets(env) {
  if (!env.MONGO_URI) {
    throw new Error('MONGO_URI must be explicitly set in production');
  }
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET (at least 32 characters) must be explicitly set in production');
  }
  if (env.JWT_SECRET === DEV_JWT_SECRET) {
    throw new Error('JWT_SECRET must not be the development fallback secret in production');
  }
}

const MAX_PROXY_HOPS = 10;
// Address ranges Express knows by name.
const NAMED_PROXY_RANGES = Object.freeze(['loopback', 'linklocal', 'uniquelocal']);

function isProxyAddress(entry) {
  if (NAMED_PROXY_RANGES.includes(entry)) return true;
  const [address, prefix, ...rest] = entry.split('/');
  const version = net.isIP(address);
  if (!version || rest.length) return false;
  if (prefix === undefined) return true;
  // /0 would match every address, which is the same as trusting everyone.
  return /^\d{1,3}$/.test(prefix) && Number(prefix) >= 1 && Number(prefix) <= (version === 4 ? 32 : 128);
}

/**
 * TRUST_PROXY decides whose X-Forwarded-* headers are believed:
 *   unset, "false" or "0"        nobody (default)
 *   a number                     that many proxies in front of the app
 *   "10.0.0.5, 172.16.0.0/12"    only these proxy addresses (or loopback, linklocal, uniquelocal)
 * "true" is refused: it would believe any client, who could then invent a new IP for every
 * request and never reach an IP-based limit.
 */
function resolveTrustProxy(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === '' || raw === 'false') return false;
  if (raw === 'true') {
    throw new Error('TRUST_PROXY=true is not allowed because it trusts every client. '
      + 'Set the number of proxies in front of the app (e.g. 1) or their addresses (e.g. 10.0.0.5, 172.16.0.0/12)');
  }
  if (/^\d+$/.test(raw)) {
    const hops = Number(raw);
    if (hops > MAX_PROXY_HOPS) throw new Error(`Invalid TRUST_PROXY: at most ${MAX_PROXY_HOPS} proxy hops are supported`);
    return hops === 0 ? false : hops;
  }
  const entries = raw.split(',').map((e) => e.trim());
  const invalid = entries.find((e) => !isProxyAddress(e));
  if (invalid !== undefined) throw new Error(`Invalid TRUST_PROXY entry "${invalid}": expected a hop count, IP address or CIDR range`);
  return Object.freeze(entries);
}

module.exports = { SUPPORTED_ENVS, DEV_JWT_SECRET, resolveNodeEnv, assertProductionSecrets, resolveTrustProxy };
