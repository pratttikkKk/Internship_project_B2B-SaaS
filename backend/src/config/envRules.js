'use strict';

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

module.exports = { SUPPORTED_ENVS, DEV_JWT_SECRET, resolveNodeEnv, assertProductionSecrets };
