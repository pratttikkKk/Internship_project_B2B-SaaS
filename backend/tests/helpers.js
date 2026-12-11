'use strict';
const { connectMaster, getMasterConnection, disconnectMaster } = require('../src/db/masterConnection');
const { clearTenantConnections } = require('../src/db/tenantConnectionManager');

// Throwaway fixtures that mirror the real Company A / Company B layout.
// They live in tenantos_test_master and tenant_test-* DBs, never the real ones.
const TEST_TENANTS = [
  { name: 'Test Company A', slug: 'test-company-a', status: 'active', dbName: 'tenant_test-company-a', branding: { primaryColor: '#2563EB' }, subscription: { plan: 'enterprise', maxUsers: 100 } },
  { name: 'Test Company B', slug: 'test-company-b', status: 'active', dbName: 'tenant_test-company-b', branding: { primaryColor: '#DC2626' }, subscription: { plan: 'professional', maxUsers: 50 } },
  { name: 'Test Suspended', slug: 'test-suspended', status: 'suspended', dbName: 'tenant_test-suspended' },
  { name: 'Test Bad DB', slug: 'test-bad-db', status: 'active', dbName: 'admin' },
];

async function dropAll(conn) {
  for (const t of TEST_TENANTS) if (t.dbName.startsWith('tenant_test-')) await conn.useDb(t.dbName).dropDatabase();
  await conn.db.dropDatabase(); // tenantos_test_master
}

async function setupTestDatabases() {
  const conn = await connectMaster();
  if (conn.db.databaseName !== 'tenantos_test_master') throw new Error('Refusing to seed: not the test master DB');
  await dropAll(conn);
  await conn.db.collection('tenants').insertMany(TEST_TENANTS.map((t) => ({ ...t })));
  clearTenantConnections();
}

async function teardownTestDatabases() {
  const conn = getMasterConnection();
  await dropAll(conn);
  clearTenantConnections();
  await disconnectMaster();
}

module.exports = { setupTestDatabases, teardownTestDatabases };
