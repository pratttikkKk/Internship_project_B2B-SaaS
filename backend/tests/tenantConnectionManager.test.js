'use strict';

const config = require('../src/config/env');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');
const {
  getTenantConnection,
  getStats,
  clearTenantConnections,
  removeTenantConnection,
} = require('../src/db/tenantConnectionManager');
const { tenantDbNameFor, isValidSlug } = require('../src/utils/tenantNaming');
const { getMasterConnection } = require('../src/db/masterConnection');

const A = { slug: 'test-company-a', dbName: 'tenant_test-company-a' };
const B = { slug: 'test-company-b', dbName: 'tenant_test-company-b' };
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

beforeAll(setupTestDatabases);
afterAll(teardownTestDatabases);
beforeEach(() => clearTenantConnections());

describe('tenantConnectionManager: caching', () => {
  test('same tenant ko same connection milta hai', () => {
    const c1 = getTenantConnection(A);
    const c2 = getTenantConnection(A);
    expect(c2).toBe(c1);
    expect(getStats()).toMatchObject({ cachedConnections: 1, created: 1, reused: 1 });
  });

  test('10 baar maangne par 1 banta hai, 9 reuse hote hain', () => {
    for (let i = 0; i < 10; i++) getTenantConnection(A);
    expect(getStats()).toMatchObject({ cachedConnections: 1, created: 1, reused: 9 });
  });

  test('alag tenants ko alag connection handle milta hai', () => {
    const a = getTenantConnection(A);
    const b = getTenantConnection(B);
    expect(a).not.toBe(b);
    expect(a.name).toBe(A.dbName);
    expect(b.name).toBe(B.dbName);
    expect(getStats().cachedConnections).toBe(2);
  });

  test('removeTenantConnection cache se hata deta hai, phir naya banta hai', () => {
    getTenantConnection(A);
    expect(removeTenantConnection(A.dbName)).toBe(true);
    expect(removeTenantConnection(A.dbName)).toBe(false);
    expect(getStats().cachedConnections).toBe(0);
    getTenantConnection(A);
    expect(getStats().created).toBe(2);
  });

  test('clearTenantConnections cache aur stats dono reset karta hai', () => {
    getTenantConnection(A);
    getTenantConnection(B);
    clearTenantConnections();
    expect(getStats()).toEqual({ cachedConnections: 0, created: 0, reused: 0 });
  });

  test('limit par sabse purana (least recently used) hat jata hai', async () => {
    const max = config.maxTenantConnections;
    const make = (i) => ({ slug: `test-evict-${i}`, dbName: `tenant_test-evict-${i}` });

    for (let i = 1; i <= max; i++) {
      getTenantConnection(make(i));
      await sleep(3);
    }
    expect(getStats().cachedConnections).toBe(max);

    getTenantConnection(make(1)); // 1 ko "recently used" bana diya
    await sleep(3);
    getTenantConnection(make(max + 1)); // limit cross, ab 2 hatna chahiye
    expect(getStats().cachedConnections).toBe(max);

    const before = getStats();
    getTenantConnection(make(1)); // cache mein hai, reuse hoga
    expect(getStats().reused).toBe(before.reused + 1);
    getTenantConnection(make(2)); // hata diya gaya tha, dobara banega
    expect(getStats().created).toBe(before.created + 1);
  });
});

describe('tenantConnectionManager: pooling', () => {
  test('pool size config se aata hai', () => {
    const client = getMasterConnection().getClient();
    expect(client.options.maxPoolSize).toBe(config.maxPoolSize);
  });

  test('tenant handles master ka hi pool share karte hain', () => {
    const tenantConn = getTenantConnection(A);
    expect(tenantConn.getClient()).toBe(getMasterConnection().getClient());
  });
});

describe('tenantConnectionManager: isolation aur safety', () => {
  test('ek tenant ka data doosre mein nahi dikhta', async () => {
    const a = getTenantConnection(A);
    const b = getTenantConnection(B);
    await a.collection('items').insertOne({ name: 'sirf A ka' });
    expect(await a.collection('items').countDocuments({ name: 'sirf A ka' })).toBe(1);
    expect(await b.collection('items').countDocuments({ name: 'sirf A ka' })).toBe(0);
  });

  test.each([
    ['null tenant', null],
    ['dbName admin', { slug: 'test-bad-db', dbName: 'admin' }],
    ['master database', { slug: 'tenantos', dbName: config.masterDbName }],
    ['galat slug', { slug: 'Bad Slug!', dbName: 'tenant_bad' }],
    ['dbName missing', { slug: 'test-company-a' }],
  ])('%s reject hota hai', (_name, tenant) => {
    expect(() => getTenantConnection(tenant)).toThrow(/Refusing to open tenant connection/);
    expect(getStats().cachedConnections).toBe(0);
  });

  test('ek dbName do alag slug ko nahi diya jata (ownership mismatch)', () => {
    getTenantConnection(A);
    expect(() =>
      getTenantConnection({ slug: B.slug, dbName: A.dbName })
    ).toThrow(/ownership mismatch/);
  });
});

describe('tenantNaming', () => {
  test('slug se database ka naam banta hai', () => {
    expect(tenantDbNameFor('acme')).toBe('tenant_acme');
  });

  test.each(['A', 'a', '-abc', 'abc-', 'Bad_Slug', 'a'.repeat(64)])(
    'galat slug %s reject hota hai',
    (slug) => {
      expect(isValidSlug(slug)).toBe(false);
      expect(() => tenantDbNameFor(slug)).toThrow();
    }
  );
});