'use strict';
/**
 * READ-ONLY check against the real development master DB (tenantos_master).
 * Verifies that the real Company A / Company B records resolve to their real
 * databases. Performs no writes. Skips if the DB or records are unavailable.
 */
const mongoose = require('mongoose');

const URI = process.env.MONGO_URI;
let conn;
let available = false;

beforeAll(async () => {
  try {
    conn = await mongoose.createConnection(URI, { dbName: 'tenantos_master', serverSelectionTimeoutMS: 2000 }).asPromise();
    available = (await conn.db.collection('tenants').countDocuments({ slug: { $in: ['company-a', 'company-b'] } })) === 2;
  } catch { available = false; }
});
afterAll(async () => { if (conn) await conn.close(); });

test.each([
  ['company-a', 'tenant_company-a'],
  ['company-b', 'tenant_company-b'],
])('real master: %s resolves to %s', async (slug, expectedDb) => {
  if (!available) return console.warn('real tenantos_master not available; skipped');
  // Exercise the production resolver against the real master DB.
  jest.resetModules();
  process.env.MASTER_DB_NAME = 'tenantos_master';
  const master = require('../src/db/masterConnection');
  const { resolveTenantBySlug } = require('../src/services/tenantResolver');
  const { getTenantConnection } = require('../src/db/tenantConnectionManager');
  await master.connectMaster();
  try {
    const t = await resolveTenantBySlug(slug);
    expect(t.dbName).toBe(expectedDb);
    expect(t.safe.slug).toBe(slug);
    expect(getTenantConnection(t).name).toBe(expectedDb);
  } finally {
    await master.disconnectMaster();
    process.env.MASTER_DB_NAME = 'tenantos_test_master';
  }
});
