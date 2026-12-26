'use strict';
const mongoose = require('mongoose');
const config = require('../config/env');

/**
 * One shared Mongoose connection to the MongoDB server, pointed at the master DB.
 * Tenant DBs are derived from it with useDb() so they share the same socket pool.
 */
let baseConnection = null;
let connecting = null;

async function connectMaster(opts = {}) {
  if (baseConnection && baseConnection.readyState === 1) return baseConnection;
  if (connecting) return connecting;

  const uri = opts.mongoUri || config.mongoUri;
  const dbName = opts.masterDbName || config.masterDbName;

  connecting = (async () => {
    const conn = mongoose.createConnection(uri, {
      dbName,
      serverSelectionTimeoutMS: config.serverSelectionTimeoutMS,
      maxPoolSize: config.maxPoolSize,
      socketTimeoutMS: config.mongoOperationTimeoutMS,
      connectTimeoutMS: config.mongoOperationTimeoutMS, // also bounds the driver's own health checks
      waitQueueTimeoutMS: config.mongoOperationTimeoutMS,
      autoIndex: true,
    });
    conn.on('error', (err) => console.error('[mongo] connection error:', err.message));
    conn.on('disconnected', () => { if (config.nodeEnv !== 'test') console.warn('[mongo] disconnected'); });
    try {
      await conn.asPromise();
    } catch (err) {
      await conn.close().catch(() => {});
      const e = new Error(`Unable to connect to MongoDB: ${err.message}`);
      e.cause = err;
      throw e;
    }
    baseConnection = conn;
    return conn;
  })();

  try {
    return await connecting;
  } finally {
    connecting = null;
  }
}

function getMasterConnection() {
  if (!baseConnection) throw new Error('Master database is not connected. Call connectMaster() first.');
  return baseConnection;
}

/** Raw driver collection for tenants, without a Mongoose schema. Written by registration and the branding API. */
function getTenantsCollection(collectionName = config.tenantsCollection) {
  return getMasterConnection().db.collection(collectionName);
}

const PING_TIMEOUT_MS = 2000;
let pendingPing = null;

/**
 * True if the server answers right now. readyState alone keeps saying "connected" while a
 * frozen server ignores requests. Callers share one ping, so health checks cannot use up the pool.
 */
async function isDatabaseResponsive(timeoutMs = PING_TIMEOUT_MS) {
  if (!baseConnection || baseConnection.readyState !== 1) return false;
  if (!pendingPing) {
    pendingPing = baseConnection.db.command({ ping: 1 })
      .then(() => true, () => false)
      .finally(() => { pendingPing = null; });
  }
  let timer;
  const timeout = new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs, false); });
  try {
    return await Promise.race([pendingPing, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function disconnectMaster() {
  if (baseConnection) {
    const c = baseConnection;
    baseConnection = null;
    await c.close();
  }
}

module.exports = {
  connectMaster,
  getMasterConnection,
  getTenantsCollection,
  isDatabaseResponsive,
  disconnectMaster,
};
