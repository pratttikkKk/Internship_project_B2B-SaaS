'use strict';
const crypto = require('crypto');
const config = require('../config/env');
const AppError = require('./AppError');

const HEADER_B64 = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

function signToken(payload, { secret = config.jwtSecret, expiresInSec = config.jwtExpiresInSec } = {}) {
  if (!secret) throw new Error('JWT secret is not configured');
  const now = Math.floor(Date.now() / 1000);
  const body = { ...payload, iat: now, exp: now + expiresInSec };
  const bodyB64 = Buffer.from(JSON.stringify(body)).toString('base64url');
  const data = `${HEADER_B64}.${bodyB64}`;
  const sig = crypto.createHmac('sha256', secret).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token, { secret = config.jwtSecret } = {}) {
  if (!secret) throw new AppError(500, 'AUTH_MISCONFIGURED', 'Authentication is not configured');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token');

  const [headerB64, bodyB64, sigB64] = parts;
  const data = `${headerB64}.${bodyB64}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(data).digest();
  let actualSig;
  try {
    actualSig = Buffer.from(sigB64, 'base64url');
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token');
  }
  if (actualSig.length !== expectedSig.length || !crypto.timingSafeEqual(actualSig, expectedSig)) {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token');
  }

  let payload;
  try {
    payload = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8'));
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Invalid authentication token');
  }

  const now = Math.floor(Date.now() / 1000);
  if (!payload || typeof payload.exp !== 'number' || payload.exp <= now) {
    throw new AppError(401, 'TOKEN_EXPIRED', 'Authentication token has expired');
  }
  if (!payload.sub || !payload.tenantId || !payload.tenantSlug) {
    throw new AppError(401, 'INVALID_TOKEN', 'Authentication token is missing required claims');
  }
  return payload;
}

module.exports = { signToken, verifyToken };
