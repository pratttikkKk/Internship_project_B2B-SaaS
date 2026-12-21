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

/** Raw driver collection for tenants (read-only use; we don't own its schema). */
function getTenantsCollection(collectionName = config.tenantsCollection) {
  return getMasterConnection().db.collection(collectionName);
}

async function disconnectMaster() {
  if (baseConnection) {
    const c = baseConnection;
    baseConnection = null;
    await c.close();
  }
}

module.exports = { connectMaster, getMasterConnection, getTenantsCollection, disconnectMaster };
