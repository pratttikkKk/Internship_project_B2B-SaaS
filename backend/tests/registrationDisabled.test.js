'use strict';
// Default configuration: ALLOW_TENANT_PROVISIONING=false (set in setupEnv.js).
const request = require('supertest');
const config = require('../src/config/env');
const { createApp } = require('../src/app');
const { getMasterConnection } = require('../src/db/masterConnection');
const { hashPassword, verifyPassword } = require('../src/utils/password');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
beforeAll(setupTestDatabases);
afterAll(teardownTestDatabases);

const valid = { companyName: 'Acme', slug: 'acme-off', adminName: 'A', adminEmail: 'a@acme.test', password: 'StrongPassword123!' };

describe('provisioning disabled', () => {
  test('flag defaults to false', () => {
    expect(config.allowTenantProvisioning).toBe(false);
  });

  test.each([[valid], [{}], [{ dbName: 'admin' }]])('registration is rejected before any validation or write (%#)', async (b) => {
    const tenants = getMasterConnection().db.collection('tenants');
    const before = await tenants.countDocuments();
    const idxBefore = (await tenants.indexes()).map((i) => i.name);
    const r = await request(app).post('/api/companies/register').send(b);
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('PROVISIONING_DISABLED');
    expect(await tenants.countDocuments()).toBe(before);
    expect((await tenants.indexes()).map((i) => i.name)).toEqual(idxBefore);
    const dbs = (await getMasterConnection().db.admin().listDatabases({ nameOnly: true })).databases.map((d) => d.name);
    expect(dbs).not.toContain('tenant_acme-off');
  });

  test('existing tenant resolution still works', async () => {
    const r = await request(app).get('/api/tenant').set('X-Tenant-Slug', 'test-company-b');
    expect(r.status).toBe(200);
  });
});

describe('password hashing', () => {
  test('produces salted scrypt hashes that verify', async () => {
    const [h1, h2] = await Promise.all([hashPassword('S3cret!pass'), hashPassword('S3cret!pass')]);
    expect(h1).toMatch(/^scrypt\$32768\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain('S3cret!pass');
    expect(await verifyPassword('S3cret!pass', h1)).toBe(true);
    expect(await verifyPassword('S3cret!pasS', h1)).toBe(false);
  });

  test('unknown hash formats never verify', async () => {
    expect(await verifyPassword('x', 'plain-text')).toBe(false);
    expect(await verifyPassword('x', undefined)).toBe(false);
  });
});
