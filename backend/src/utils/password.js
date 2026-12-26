'use strict';
const crypto = require('crypto');
const { promisify } = require('util');

const scrypt = promisify(crypto.scrypt);

// scrypt (built into Node, no dependency). N=2^15, r=8 → ~32 MiB per hash.
const PARAMS = { N: 32768, r: 8, p: 1 };
const KEY_LEN = 64;
const MAX_MEM = 64 * 1024 * 1024;

/** Returns "scrypt$N$r$p$<salt b64>$<hash b64>". The plaintext is never stored. */
async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(String(password), salt, KEY_LEN, { ...PARAMS, maxmem: MAX_MEM });
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), key.toString('base64')].join('$');
}

/** Constant-time comparison against a stored hash. Unknown formats never match. */
async function verifyPassword(password, stored) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, N, r, p, salt, hash] = parts;
  const expected = Buffer.from(hash, 'base64');
  const key = await scrypt(String(password), Buffer.from(salt, 'base64'), expected.length, {
    N: Number(N), r: Number(r), p: Number(p), maxmem: MAX_MEM,
  });
  return crypto.timingSafeEqual(key, expected);
}

/**
 * Matches no password but costs the same to check as a real hash. Used when there is no
 * account, so the response time does not reveal which emails exist.
 */
const UNMATCHABLE_HASH = ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p,
  crypto.randomBytes(16).toString('base64'), crypto.randomBytes(KEY_LEN).toString('base64')].join('$');

module.exports = { hashPassword, verifyPassword, UNMATCHABLE_HASH };
