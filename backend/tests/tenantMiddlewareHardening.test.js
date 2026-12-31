'use strict';
/**
 * Week 2 Task 1: tenant middleware hardening.
 * Pure unit tests: the master DB is mocked, so no MongoDB server is needed and
 * nothing is written anywhere.
 */

const fakeReq = (hostname, headers = {}, extra = {}) => ({
  hostname,
  get: (name) => headers[name.toLowerCase()],
  ...extra,
});

function withEnv(env, fn) {
  const saved = { ...process.env };
  jest.resetModules();
  Object.assign(process.env, env);
  try {
    return fn();
  } finally {
    process.env = saved;
  }
}

describe('NODE_ENV handling', () => {
  const { resolveNodeEnv } = require('../src/config/envRules');

  test.each([[undefined], [''], ['   ']])('missing NODE_ENV (%p) is refused', (v) => {
    expect(() => resolveNodeEnv(v)).toThrow(/NODE_ENV must be set explicitly/);
  });

  test.each([['staging'], ['prod'], ['dev']])('unsupported NODE_ENV %p is refused', (v) => {
    expect(() => resolveNodeEnv(v)).toThrow(/Unsupported NODE_ENV/);
  });

  test.each([['development'], ['test'], ['production'], [' Production ']])('%p is accepted', (v) => {
    expect(['development', 'test', 'production']).toContain(resolveNodeEnv(v));
  });

  test('loading config with an unsupported NODE_ENV fails instead of defaulting to development', () => {
    withEnv({ NODE_ENV: 'staging' }, () => {
      expect(() => require('../src/config/env')).toThrow(/Unsupported NODE_ENV/);
    });
  });
});

describe('production secrets', () => {
  const { assertProductionSecrets, DEV_JWT_SECRET } = require('../src/config/envRules');
  const uri = 'mongodb://127.0.0.1:27017';

  test('the development fallback JWT secret is refused in production', () => {
    expect(() => assertProductionSecrets({ MONGO_URI: uri, JWT_SECRET: DEV_JWT_SECRET }))
      .toThrow(/must not be the development fallback/);
  });

  test('missing or short JWT secret is refused', () => {
    expect(() => assertProductionSecrets({ MONGO_URI: uri })).toThrow(/JWT_SECRET/);
    expect(() => assertProductionSecrets({ MONGO_URI: uri, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  test('missing MONGO_URI is refused', () => {
    expect(() => assertProductionSecrets({ JWT_SECRET: 'x'.repeat(40) })).toThrow(/MONGO_URI/);
  });

  test('error messages never contain the secret value', () => {
    const secret = 'short-but-secret-value';
    try {
      assertProductionSecrets({ MONGO_URI: uri, JWT_SECRET: secret });
    } catch (e) {
      expect(e.message).not.toContain(secret);
    }
  });

  test('a strong, non-default secret is accepted', () => {
    expect(() => assertProductionSecrets({ MONGO_URI: uri, JWT_SECRET: 'p'.repeat(48) })).not.toThrow();
  });

  test('production config never falls back to the dev JWT secret or enables the dev header', () => {
    withEnv({ NODE_ENV: 'production', ALLOW_DEV_TENANT_HEADER: 'true', JWT_SECRET: '' }, () => {
      const config = require('../src/config/env');
      expect(config.jwtSecret).not.toBe(DEV_JWT_SECRET);
      expect(config.allowDevTenantHeader).toBe(false);
    });
  });
});

describe('dev header vs hostname conflict', () => {
  const load = (env) => withEnv(env, () => require('../src/services/tenantResolver').extractSlug);
  const dev = { NODE_ENV: 'development', ALLOW_DEV_TENANT_HEADER: 'true', BASE_DOMAIN: 'tenantos.com' };

  test('a header naming a different tenant than the hostname is rejected', () => {
    const extractSlug = load(dev);
    let err;
    try { extractSlug(fakeReq('company-a.localhost', { 'x-tenant-slug': 'company-b' })); } catch (e) { err = e; }
    expect(err).toBeDefined();
    expect(err.status).toBe(400);
    expect(err.code).toBe('TENANT_CONFLICT');
  });

  test('conflict is also detected against the base domain', () => {
    const extractSlug = load(dev);
    expect(() => extractSlug(fakeReq('company-a.tenantos.com', { 'x-tenant-slug': 'company-b' })))
      .toThrow(/does not match/);
  });

  test('a header that matches the hostname is accepted', () => {
    const extractSlug = load(dev);
    expect(extractSlug(fakeReq('company-a.localhost', { 'x-tenant-slug': 'Company-A ' })).slug).toBe('company-a');
  });

  test('a header on a tenant-less host (bare localhost) still works in development', () => {
    const extractSlug = load(dev);
    expect(extractSlug(fakeReq('localhost', { 'x-tenant-slug': 'company-b' }))).toEqual({ slug: 'company-b', source: 'dev-header' });
  });

  test('production ignores the header and never raises a conflict', () => {
    const extractSlug = load({ ...dev, NODE_ENV: 'production' });
    expect(extractSlug(fakeReq('company-a.tenantos.com', { 'x-tenant-slug': 'company-b' })).slug).toBe('company-a');
  });
});

describe('tenant resolution and connection selection (mocked master DB)', () => {
  const TENANTS = {
    acme: { _id: 'id-acme', name: 'Acme', slug: 'acme', status: 'active', dbName: 'tenant_acme' },
    globex: { _id: 'id-globex', name: 'Globex', slug: 'globex', status: 'active', dbName: 'tenant_globex' },
    paused: { _id: 'id-paused', name: 'Paused', slug: 'paused', status: 'suspended', dbName: 'tenant_paused' },
    evil: { _id: 'id-evil', name: 'Evil', slug: 'evil', status: 'active', dbName: 'tenantos_master' },
    thief: { _id: 'id-thief', name: 'Thief', slug: 'thief', status: 'active', dbName: 'tenant_acme' },
  };
  let tenantContext;
  let tenantConnections;
  let useDb;

  beforeEach(() => {
    jest.resetModules();
    useDb = jest.fn((dbName) => ({ name: dbName }));
    jest.doMock('../src/db/masterConnection', () => ({
      getTenantsCollection: () => ({ findOne: async ({ slug }) => TENANTS[slug] || null }),
      getMasterConnection: () => ({ useDb }),
    }));
    tenantContext = require('../src/middleware/tenantContext');
    tenantConnections = require('../src/db/tenantConnectionManager');
  });
  afterEach(() => jest.dontMock('../src/db/masterConnection'));

  const run = async (req) => {
    const next = jest.fn();
    await tenantContext(req, {}, next);
    return { req, err: next.mock.calls[0][0] };
  };

  test.each([
    ['localhost', 400, 'TENANT_REQUIRED'],
    ['example.com', 400, 'TENANT_REQUIRED'],
    ['a.b.localhost', 400, 'TENANT_REQUIRED'],
    ['-bad-.localhost', 400, 'TENANT_INVALID'],
    ['nobody.localhost', 404, 'TENANT_NOT_FOUND'],
    ['paused.localhost', 403, 'TENANT_INACTIVE'],
    ['evil.localhost', 500, 'TENANT_MISCONFIGURED'],
    ['thief.localhost', 500, 'TENANT_MISCONFIGURED'], // its record names another tenant's database
  ])('host %s is rejected with %i %s', async (host, status, code) => {
    const { req, err } = await run(fakeReq(host));
    expect(err).toMatchObject({ status, code });
    expect(req.db).toBeUndefined();
    expect(useDb).not.toHaveBeenCalled();
  });

  test('database name comes from the master record, never the request', async () => {
    const { req, err } = await run(fakeReq('acme.localhost', {}, {
      body: { dbName: 'tenant_globex', tenantId: 'id-globex' },
      query: { dbName: 'admin', slug: 'globex' },
    }));
    expect(err).toBeUndefined();
    expect(useDb).toHaveBeenCalledWith('tenant_acme', { useCache: true });
    expect(req.db).toEqual({ name: 'tenant_acme' });
    expect(req.tenant.slug).toBe('acme');
    expect(JSON.stringify(req.tenant)).not.toContain('tenant_acme');
  });

  test('two tenants get two distinct cached connections', async () => {
    const a = (await run(fakeReq('acme.localhost'))).req.db;
    const b = (await run(fakeReq('globex.localhost'))).req.db;
    const a2 = (await run(fakeReq('acme.localhost'))).req.db;
    expect(a).not.toBe(b);
    expect(a2).toBe(a);
    expect(useDb).toHaveBeenCalledTimes(2);
  });

  test("a record naming another tenant's database never blocks that tenant", async () => {
    expect((await run(fakeReq('thief.localhost'))).err).toMatchObject({ code: 'TENANT_MISCONFIGURED' });
    const { req, err } = await run(fakeReq('acme.localhost'));
    expect(err).toBeUndefined();
    expect(req.db).toEqual({ name: 'tenant_acme' });
  });

  test("getTenantConnection refuses another tenant's database before anyone has opened it", () => {
    expect(() => tenantConnections.getTenantConnection({ slug: 'thief', dbName: 'tenant_acme' })).toThrow(/Refusing/);
    expect(useDb).not.toHaveBeenCalled();
  });

  test('cache ownership: one slug cannot take another slug\'s cached database', () => {
    tenantConnections.getTenantConnection({ slug: 'acme', dbName: 'tenant_acme' });
    expect(() => tenantConnections.getTenantConnection({ slug: 'globex', dbName: 'tenant_acme' }))
      .toThrow(/ownership mismatch/);
  });

  test.each([['admin'], ['local'], ['config'], ['tenantos_master'], ['tenant_'], ['other_acme']])(
    'getTenantConnection refuses database %s', (dbName) => {
      expect(() => tenantConnections.getTenantConnection({ slug: 'acme', dbName })).toThrow(/Refusing/);
      expect(useDb).not.toHaveBeenCalled();
    }
  );
});

describe('database unavailable errors', () => {
  const { errorHandler } = require('../src/middleware/errorHandler');
  const mockRes = () => {
    const res = {};
    res.status = jest.fn(() => res);
    res.json = jest.fn(() => res);
    return res;
  };

  test.each([['MongoServerSelectionError'], ['MongoNetworkError'], ['MongoNetworkTimeoutError'], ['MongoNotConnectedError']])(
    '%s becomes 503 without leaking the driver message', (name) => {
      const err = new Error('connect ECONNREFUSED db-host.internal:27017 user:secret');
      err.name = name;
      const res = mockRes();
      errorHandler(err, {}, res, () => {});
      expect(res.status).toHaveBeenCalledWith(503);
      const body = JSON.stringify(res.json.mock.calls[0][0]);
      expect(body).toContain('DATABASE_UNAVAILABLE');
      expect(body).not.toMatch(/db-host|secret|ECONNREFUSED/);
    }
  );

  test('ordinary programming errors stay 500', () => {
    const res = mockRes();
    errorHandler(new TypeError('x is undefined'), {}, res, () => {});
    expect(res.status).toHaveBeenCalledWith(500);
  });
});
