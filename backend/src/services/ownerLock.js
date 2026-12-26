'use strict';
const { randomUUID } = require('crypto');
const AppError = require('../utils/AppError');

/**
 * Serialises "check, then write" steps within one tenant. Two requests could otherwise both
 * pass the check: two owners removing each other leave the workspace with none, and several
 * new users exceed the subscription limit.
 *
 * Multi-document transactions are not available on every deployment, so this uses a lease
 * document in the tenant's own database; unlike an in-memory lock it also holds across
 * several API processes. Each purpose has its own lock, so they never wait for each other.
 */
const LOCK_COLLECTION = 'workspace_locks';
const LOCK_ID = 'active-owners';
const LEASE_MS = 30 * 1000; // a crashed holder blocks the others for at most this long
const WAIT_MS = 5 * 1000;
const RETRY_MS = 50;
const DUPLICATE_KEY = 11000;

/** Takes the lock if it is free or its lease has expired. Atomic: _id is unique. */
async function tryAcquire(locks, lockId, holder, leaseMs) {
  const now = Date.now();
  try {
    await locks.updateOne(
      { _id: lockId, expiresAt: { $lte: new Date(now) } },
      { $set: { holder, expiresAt: new Date(now + leaseMs) } },
      { upsert: true }
    );
    return true;
  } catch (err) {
    if (err.code === DUPLICATE_KEY) return false; // held by someone else
    throw err;
  }
}

async function withLock(conn, { lockId, busyError }, fn, { leaseMs = LEASE_MS, waitMs = WAIT_MS } = {}) {
  const locks = conn.db.collection(LOCK_COLLECTION);
  const holder = randomUUID();
  const deadline = Date.now() + waitMs;
  while (!(await tryAcquire(locks, lockId, holder, leaseMs))) {
    if (Date.now() >= deadline) throw new AppError(409, ...busyError);
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
  }
  try {
    return await fn();
  } finally {
    // Only our own lease is released. If this fails the lease simply expires, so the
    // outcome of the completed operation is reported instead of a cleanup error.
    await locks.deleteOne({ _id: lockId, holder }).catch(() => {});
  }
}

const lockFor = (lockId, ...busyError) => (conn, fn, options) => withLock(conn, { lockId, busyError }, fn, options);

/** Removing an active owner: delete, demote or deactivate. */
const withOwnerLock = lockFor(LOCK_ID, 'OWNER_CHANGE_IN_PROGRESS', 'Another owner change is in progress. Please try again.');
/** Adding a user to a workspace that has a user limit. */
const withUserLimitLock = lockFor('user-limit', 'USER_CREATION_IN_PROGRESS', 'Other users are being added. Please try again.');
/** Giving a custom role to a user, or deleting one, so a deleted role is never assigned. */
const withRoleLock = lockFor('role-assignments', 'ROLE_CHANGE_IN_PROGRESS', 'A role change is in progress. Please try again.');

module.exports = { withOwnerLock, withUserLimitLock, withRoleLock, LOCK_COLLECTION, LOCK_ID };
