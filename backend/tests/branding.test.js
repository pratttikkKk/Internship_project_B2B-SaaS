'use strict';
/**
 * Branding API: PATCH /api/tenant/branding (read stays on GET /api/tenant).
 * Runs only against local MongoDB and the throwaway tenantos_test_master / tenant_test-*
 * databases created by tests/helpers.js; real tenants are never opened.
 */
const request = require('supertest');
const config = require('../src/config/env');
const { createApp } = require('../src/app');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getMasterConnection } = require('../src/db/masterConnection');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel, DEFAULT_ROLE_PERMISSIONS, OWNER_ONLY_PERMISSIONS } = require('../src/models/role.model');
const { hashPassword } = require('../src/utils/password');
const { signToken } = require('../src/utils/jwt');
const { isLocalUri } = require('../src/utils/redactUri');
const { setupTestDatabases, teardownTestDatabases, REAL_TENANT_SLUGS } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const PATH = '/api/tenant/branding';

const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const tenantDoc = (slug) => getMasterConnection().db.collection('tenants').findOne({ slug });
const tenantIds = {};
const tokenFor = (user, slug) => signToken({ sub: String(user._id), tenantId: tenantIds[slug], tenantSlug: slug, role: user.role });
const call = (method, path, slug, token) => {
  const r = request(app)[method](path).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const patchA = (body, token) => call('patch', PATH, A, token).send(body);

let tOwnerA; let tAdminA; let tMemberA; let tOwnerB;

beforeAll(async () => {
  await setupTestDatabases(); // asserts local MongoDB + tenantos_test_master before any write
  tenantIds[A] = (await call('get', '/api/tenant', A)).body.data.id;
  tenantIds[B] = (await call('get', '/api/tenant', B)).body.data.id;
  const passwordHash = await hashPassword('StrongPassword123!');
  const seed = (slug, email, role) => getUserModel(conn(slug)).create({ name: role, email, role, status: 'active', passwordHash });
  tOwnerA = tokenFor(await seed(A, 'owner@a.test', 'owner'), A);
  tAdminA = tokenFor(await seed(A, 'admin@a.test', 'admin'), A);
  tMemberA = tokenFor(await seed(A, 'member@a.test', 'member'), A);
  tOwnerB = tokenFor(await seed(B, 'owner@b.test', 'owner'), B);
});
afterAll(teardownTestDatabases);

describe('test environment safety', () => {
  test('suite is connected to local MongoDB and the test master database only', async () => {
    expect(isLocalUri(config.mongoUri)).toBe(true);
    expect(getMasterConnection().db.databaseName).toBe('tenantos_test_master');
    const slugs = (await getMasterConnection().db.collection('tenants').find({}).toArray()).map((t) => t.slug);
    expect(slugs.every((s) => s.startsWith('test-'))).toBe(true);
    for (const real of REAL_TENANT_SLUGS) expect(slugs).not.toContain(real);
  });
});

describe('permission model', () => {
  test('owner defaults are an explicit list that includes branding.manage', () => {
    expect(DEFAULT_ROLE_PERMISSIONS.owner).toEqual([
      'users.read', 'users.create', 'users.update', 'users.delete', 'roles.read', 'roles.manage', 'branding.manage', 'usage.read',
    ]);
    expect(DEFAULT_ROLE_PERMISSIONS.admin).not.toContain('branding.manage');
    expect(DEFAULT_ROLE_PERMISSIONS.member).not.toContain('branding.manage');
    expect(OWNER_ONLY_PERMISSIONS).toEqual(['branding.manage']);
  });

  test('owners (built-in defaults) can update branding', async () => {
    const res = await patchA({ primaryColor: '#1D4ED8' }, tOwnerA);
    expect(res.status).toBe(200);
    expect(res.body.data.primaryColor).toBe('#1d4ed8');
  });

  test('admins, members and anonymous callers cannot', async () => {
    expect((await patchA({ primaryColor: '#000000' }, tAdminA)).body.error.code).toBe('FORBIDDEN');
    expect((await patchA({ primaryColor: '#000000' }, tMemberA)).status).toBe(403);
    const anon = await patchA({ primaryColor: '#000000' });
    expect(anon.status).toBe(401);
    expect(anon.body.error.code).toBe('AUTH_REQUIRED');
    expect((await tenantDoc(A)).branding.primaryColor).toBe('#1d4ed8');
  });

  test('an owner whose stored role lacks branding.manage is refused (fails closed)', async () => {
    const Role = getRoleModel(conn(B));
    await Role.create({
      name: 'owner', isSystem: true,
      permissions: ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.read', 'roles.manage'],
    });
    try {
      const res = await call('patch', PATH, B, tOwnerB).send({ primaryColor: '#000000' });
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    } finally {
      await Role.deleteOne({ name: 'owner' });
    }
  });

  test('branding.manage can never be granted to a custom role', async () => {
    const create = await call('post', '/api/roles', A, tOwnerA).send({ name: 'brand-editor', permissions: ['branding.manage'] });
    expect(create.status).toBe(403);
    expect(create.body.error.code).toBe('PERMISSION_NOT_GRANTABLE');
    expect(await getRoleModel(conn(A)).findOne({ name: 'brand-editor' })).toBeNull();

    expect((await call('post', '/api/roles', A, tOwnerA).send({ name: 'viewer', permissions: ['users.read'] })).status).toBe(201);
    const update = await call('patch', '/api/roles/viewer', A, tOwnerA).send({ permissions: ['users.read', 'branding.manage'] });
    expect(update.status).toBe(403);
    expect(update.body.error.code).toBe('PERMISSION_NOT_GRANTABLE');
    expect((await getRoleModel(conn(A)).findOne({ name: 'viewer' })).permissions).toEqual(['users.read']);
  });
});

describe('updates', () => {
  test('a partial update keeps the other branding fields and is visible through GET /api/tenant', async () => {
    const res = await patchA({ welcomeMessage: '  Welcome back  ', logo: 'TEST A' }, tOwnerA);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ primaryColor: '#1d4ed8', welcomeMessage: 'Welcome back', logo: 'TEST A' });
    const tenant = (await call('get', '/api/tenant', A)).body.data;
    expect(tenant.branding).toEqual(res.body.data);
    expect(JSON.stringify(res.body)).not.toContain('dbName');
  });

  test('null clears a field', async () => {
    const res = await patchA({ logo: null }, tOwnerA);
    expect(res.status).toBe(200);
    expect(res.body.data).not.toHaveProperty('logo');
    expect((await tenantDoc(A)).branding).not.toHaveProperty('logo');
  });

  test.each([
    ['https://cdn.example.com/logos/a.png?v=2'],
    ['/logos/acme.svg'],
    ['/logo.png'],
  ])('accepts logoUrl %s', async (logoUrl) => {
    const res = await patchA({ logoUrl }, tOwnerA);
    expect(res.status).toBe(200);
    expect(res.body.data.logoUrl).toBe(logoUrl);
  });

  test('never writes tenant identity or routing fields', async () => {
    const before = await tenantDoc(A);
    await patchA({ description: 'Isolated workspace' }, tOwnerA);
    const after = await tenantDoc(A);
    for (const key of ['_id', 'name', 'slug', 'dbName', 'status', 'subscription']) expect(after[key]).toEqual(before[key]);
    expect(after.updatedAt).toBeInstanceOf(Date);
  });
});

describe('validation', () => {
  const longText = (n) => 'x'.repeat(n);
  test.each([
    ['primaryColor', 'red'],
    ['primaryColor', '#12345'],
    ['primaryColor', '#GGGGGG'],
    ['primaryColor', '2563eb'],
    ['primaryColor', 123],
    ['logo', ''],
    ['logo', longText(41)],
    ['logo', 'bad\u0007logo'],
    ['welcomeMessage', longText(121)],
    ['description', longText(201)],
    ['logoUrl', 'http://example.com/logo.png'],
    ['logoUrl', 'javascript:alert(1)'],
    ['logoUrl', 'data:image/png;base64,AAAA'],
    ['logoUrl', '//evil.example.com/logo.png'],
    ['logoUrl', '/logos/../secret.svg'],
    ['logoUrl', '/logos/%2e%2e/x.svg'],
    ['logoUrl', '/logos\\evil.svg'],
    ['logoUrl', 'logos/acme.svg'],
    ['logoUrl', 'https://user:pass@example.com/logo.png'],
    ['logoUrl', 'https://example.com/a logo.png'],
    ['logoUrl', `https://example.com/${longText(2048)}`],
    ['logoUrl', ''],
  ])('rejects %s = %p', async (field, value) => {
    const before = (await tenantDoc(A)).branding;
    const res = await patchA({ [field]: value }, tOwnerA);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.map((d) => d.field)).toContain(field);
    expect((await tenantDoc(A)).branding).toEqual(before);
  });

  test.each([['dbName'], ['slug'], ['status'], ['tenantId'], ['branding'], ['name']])(
    'rejects the non-branding field %s and changes nothing', async (field) => {
      const before = await tenantDoc(A);
      const res = await patchA({ [field]: 'tenant_test-company-b', primaryColor: '#000000' }, tOwnerA);
      expect(res.status).toBe(400);
      expect(res.body.error.details).toContainEqual({ field, message: 'Field is not allowed' });
      expect(await tenantDoc(A)).toEqual(before);
    }
  );

  test('rejects an empty body and non-object bodies', async () => {
    expect((await patchA({}, tOwnerA)).status).toBe(400);
    expect((await patchA([{ primaryColor: '#000000' }], tOwnerA)).status).toBe(400);
    const raw = await call('patch', PATH, A, tOwnerA).set('Content-Type', 'application/json').send('"#000000"');
    expect(raw.status).toBe(400);
    const broken = await call('patch', PATH, A, tOwnerA).set('Content-Type', 'application/json').send('{"primaryColor":');
    expect(broken.status).toBe(400);
    expect(broken.body.error.code).toBe('INVALID_JSON');
  });

  test.each([
    ['primaryColor', true], ['primaryColor', ['#000000']], ['primaryColor', { hex: '#000000' }],
    ['logo', 42], ['logoUrl', false], ['logoUrl', { href: 'https://x.example' }],
    ['welcomeMessage', ['hi']], ['description', 0],
  ])('rejects %s with the wrong type %p', async (field, value) => {
    const res = await patchA({ [field]: value }, tOwnerA);
    expect(res.status).toBe(400);
    expect(res.body.error.details).toContainEqual({ field, message: `${field} must be a string or null` });
  });

  test.each([['not a url'], ['https://'], ['ftp://example.com/logo.png'], ['/']])(
    'rejects the malformed logoUrl %p', async (logoUrl) => {
      expect((await patchA({ logoUrl }, tOwnerA)).status).toBe(400);
    }
  );

  test.each([['#ABC', '#abc'], ['#0F766E', '#0f766e'], ['  #123abc  ', '#123abc']])(
    'accepts the colour %p and stores %p', async (input, stored) => {
      const res = await patchA({ primaryColor: input }, tOwnerA);
      expect(res.status).toBe(200);
      expect(res.body.data.primaryColor).toBe(stored);
    }
  );

  test('one invalid field means nothing is written, not even the valid ones', async () => {
    const before = await tenantDoc(A);
    const res = await patchA({ primaryColor: '#111111', welcomeMessage: 'Changed', logoUrl: 'javascript:alert(1)' }, tOwnerA);
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d) => d.field)).toEqual(['logoUrl']);
    expect(await tenantDoc(A)).toEqual(before);
  });

  test('text fields at exactly the length limit are accepted', async () => {
    const res = await patchA({ logo: 'L'.repeat(40), welcomeMessage: 'W'.repeat(120), description: 'D'.repeat(200) }, tOwnerA);
    expect(res.status).toBe(200);
    expect(res.body.data.description).toHaveLength(200);
  });
});

describe('tokens and tenant resolution on the branding route', () => {
  const ownerClaims = async () => {
    const owner = await getUserModel(conn(A)).findOne({ email: 'owner@a.test' });
    return { sub: String(owner._id), tenantId: tenantIds[A], tenantSlug: A, role: 'owner' };
  };

  test('an expired owner token is rejected and nothing changes', async () => {
    const before = await tenantDoc(A);
    const expired = signToken(await ownerClaims(), { expiresInSec: -60 });
    const res = await patchA({ primaryColor: '#000000' }, expired);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('TOKEN_EXPIRED');
    expect(await tenantDoc(A)).toEqual(before);
  });

  test('a token signed with another secret is rejected', async () => {
    const forged = signToken(await ownerClaims(), { secret: 'x'.repeat(48) });
    const res = await patchA({ primaryColor: '#000000' }, forged);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  test('a token whose payload was edited is rejected', async () => {
    const [h, , s] = tAdminA.split('.');
    const body = Buffer.from(JSON.stringify({ ...(await ownerClaims()), exp: Math.floor(Date.now() / 1000) + 600 })).toString('base64url');
    const res = await patchA({ primaryColor: '#000000' }, `${h}.${body}.${s}`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  test.each([['not-a-jwt'], ['a.b'], ['a.b.c.d']])('a malformed token %p is rejected', async (token) => {
    const res = await patchA({ primaryColor: '#000000' }, token);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  test('a non-Bearer Authorization header is treated as unauthenticated', async () => {
    const res = await call('patch', PATH, A).set('Authorization', `Basic ${tOwnerA}`).send({ primaryColor: '#000000' });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_REQUIRED');
  });

  test('a token for a deactivated owner is rejected', async () => {
    const owner = await getUserModel(conn(A)).create({
      name: 'Old owner', email: 'old-owner@a.test', role: 'owner', status: 'inactive', passwordHash: await hashPassword('StrongPassword123!'),
    });
    const res = await patchA({ primaryColor: '#000000' }, tokenFor(owner, A));
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH_INVALID_USER');
  });

  test('a request with no tenant (bare host, no header) is rejected', async () => {
    const res = await request(app).patch(PATH).set('Host', 'localhost').set('Authorization', `Bearer ${tOwnerA}`)
      .send({ primaryColor: '#000000' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TENANT_REQUIRED');
  });

  test.each([
    ['unknown-tenant', 404, 'TENANT_NOT_FOUND'],
    ['Bad_Slug!', 400, 'TENANT_INVALID'],
    ['test-bad-db', 500, 'TENANT_MISCONFIGURED'],
  ])('tenant %p is rejected with %i %s', async (slug, status, code) => {
    const res = await call('patch', PATH, slug, tOwnerA).send({ primaryColor: '#000000' });
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    expect(JSON.stringify(res.body)).not.toMatch(/admin|dbName|mongodb/i);
  });

  test('tenant selection in the body or query string is ignored', async () => {
    const bBefore = await tenantDoc(B);
    const res = await call('patch', `${PATH}?slug=${B}&tenant=${B}`, A, tOwnerA).send({ primaryColor: '#222222' });
    expect(res.status).toBe(200);
    expect((await tenantDoc(A)).branding.primaryColor).toBe('#222222');
    expect(await tenantDoc(B)).toEqual(bBefore);
  });
});

describe('cross-tenant isolation', () => {
  test("a Tenant A owner token cannot change Tenant B's branding (dev header)", async () => {
    const before = await tenantDoc(B);
    const res = await call('patch', PATH, B, tOwnerA).send({ primaryColor: '#000000' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TENANT_MISMATCH');
    expect(await tenantDoc(B)).toEqual(before);
  });

  test("a Tenant A owner token cannot change Tenant B's branding (hostname)", async () => {
    const before = await tenantDoc(B);
    const res = await request(app).patch(PATH).set('Host', `${B}.tenantos.test`)
      .set('Authorization', `Bearer ${tOwnerA}`).send({ primaryColor: '#000000' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TENANT_MISMATCH');
    expect(await tenantDoc(B)).toEqual(before);
  });

  test('a dev header naming another tenant than the hostname is rejected', async () => {
    const res = await request(app).patch(PATH).set('Host', `${A}.tenantos.test`).set('X-Tenant-Slug', B)
      .set('Authorization', `Bearer ${tOwnerA}`).send({ primaryColor: '#000000' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('TENANT_CONFLICT');
  });

  test("updating Tenant A never touches Tenant B's record", async () => {
    const before = await tenantDoc(B);
    expect((await patchA({ primaryColor: '#0f766e' }, tOwnerA)).status).toBe(200);
    expect(await tenantDoc(B)).toEqual(before);
  });

  test('an owner can update their own tenant, and only it', async () => {
    const aBefore = await tenantDoc(A);
    const res = await call('patch', PATH, B, tOwnerB).send({ logo: 'TEST B' });
    expect(res.status).toBe(200);
    expect((await tenantDoc(B)).branding.logo).toBe('TEST B');
    expect(await tenantDoc(A)).toEqual(aBefore);
  });

  test('inactive tenants are rejected before authentication', async () => {
    const res = await call('patch', PATH, 'test-suspended', tOwnerA).send({ primaryColor: '#000000' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('TENANT_INACTIVE');
  });
});
