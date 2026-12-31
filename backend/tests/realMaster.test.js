'use strict';
/**
 * READ-ONLY check against a real local master DB (tenantos_master): the real Company A /
 * Company B records must resolve to their real databases. Performs no writes.
 *
 * The normal test run uses an in-memory MongoDB, so these are reported as SKIPPED unless
 * a local server is named explicitly:
 *   REAL_MASTER_URI=mongodb://127.0.0.1:27017 npm test -- tests/realMaster.test.js
 */
const { isLocalUri } = require('../src/utils/redactUri');

const URI = process.env.REAL_MASTER_URI;
const cases = [
  ['company-a', 'tenant_company-a'],
  ['company-b', 'tenant_company-b'],
];
const savedEnv = { ...process.env };
let master;

(URI ? describe : describe.skip)('real master', () => {
  beforeAll(async () => {
    if (!isLocalUri(URI)) throw new Error('REAL_MASTER_URI must be a local MongoDB');
    process.env.MONGO_URI = URI;
    process.env.MASTER_DB_NAME = 'tenantos_master';
    jest.resetModules();
    master = require('../src/db/masterConnection');
    await master.connectMaster();
  });
  afterAll(async () => {
    if (master) await master.disconnectMaster();
    process.env = savedEnv;
  });

  test.each(cases)('%s resolves to %s', async (slug, expectedDb) => {
    // Exercise the production resolver; no models are created, so no indexes are built.
    const { resolveTenantBySlug } = require('../src/services/tenantResolver');
    const { getTenantConnection } = require('../src/db/tenantConnectionManager');
    const t = await resolveTenantBySlug(slug);
    expect(t.dbName).toBe(expectedDb);
    expect(t.safe.slug).toBe(slug);
    expect(getTenantConnection(t).name).toBe(expectedDb);
  });
});
