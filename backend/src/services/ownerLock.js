'use strict';
const { randomUUID } = require('crypto');
const AppError = require('../utils/AppError');

/**
 * Serialises removals of active owners (delete, demote, deactivate) within one tenant.
 *
 * "Count the other owners, then remove this one" is two steps, so two requests could each
 * see the other owner and leave the workspace with none. Multi-document transactions are
 * not available on every deployment, so this uses a lease document in the tenant's own
 * database; unlike an in-memory lock it also holds across several API processes.
 */
const LOCK_COLLECTION = 'workspace_locks';
const LOCK_ID = 'active-owners';
const LEASE_MS = 30 * 1000; // a crashed holder blocks owner removal for at most this long
const WAIT_MS = 5 * 1000;
const RETRY_MS = 50;
const DUPLICATE_KEY = 11000;

/** Takes the lock if it is free or its lease has expired. Atomic: _id is unique. */
async function tryAcquire(locks, holder, leaseMs) {
  const now = Date.now();
  try {
    await locks.updateOne(
      { _id: LOCK_ID, expiresAt: { $lte: new Date(now) } },
      { $set: { holder, expiresAt: new Date(now + leaseMs) } },
      { upsert: true }
    );
    return true;
  } catch (err) {
    if (err.code === DUPLICATE_KEY) return false; // held by someone else
    throw err;
  }
}

async function withOwnerLock(conn, fn, { leaseMs = LEASE_MS, waitMs = WAIT_MS } = {}) {
  const locks = conn.db.collection(LOCK_COLLECTION);
  const holder = randomUUID();
  const deadline = Date.now() + waitMs;
  while (!(await tryAcquire(locks, holder, leaseMs))) {
    if (Date.now() >= deadline) {
      throw new AppError(409, 'OWNER_CHANGE_IN_PROGRESS', 'Another owner change is in progress. Please try again.');
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
  try {
    return await fn();
  } finally {
    // Only our own lease is released. If this fails the lease simply expires, so the
    // outcome of the completed operation is reported instead of a cleanup error.
    await locks.deleteOne({ _id: LOCK_ID, holder }).catch(() => {});
  }
}

module.exports = { withOwnerLock, LOCK_COLLECTION, LOCK_ID };
