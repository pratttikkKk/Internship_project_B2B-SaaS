'use strict';
/**
 * Behaviour when the database is slow, input is malformed, or many requests arrive at once.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
process.env.MONGO_OPERATION_TIMEOUT_MS = '700';
process.env.MAX_TENANT_CONNECTIONS = '5';

const { execFile } = require('child_process');
const net = require('net');
const path = require('path');
const { promisify } = require('util');
const mongoose = require('mongoose');
const request = require('supertest');
const { createApp } = require('../src/app');
const master = require('../src/db/masterConnection');
const { getTenantConnection, getStats } = require('../src/db/tenantConnectionManager');
const { errorHandler } = require('../src/middleware/errorHandler');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel } = require('../src/models/role.model');
const { hashPassword } = require('../src/utils/password');
const { signToken } = require('../src/utils/jwt');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const PW = 'StrongPassword123!';
const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const tenants = () => master.getTenantsCollection();
const call = (method, url, slug, token) => {
  const r = request(app)[method](url).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const ids = {};
let hash;
const seed = (slug, email, role) => getUserModel(conn(slug)).create({ name: 'U', email, role, passwordHash: hash });
const tokenFor = (user, slug) => signToken({ sub: String(user._id), tenantId: ids[slug], tenantSlug: slug, role: user.role });
let owner;
let ownerToken;
const post = (url, body, token = ownerToken) => call('post', url, A, token).send(body);
const patch = (url, body, token = ownerToken) => call('patch', url, A, token).send(body);
const newUser = (email, extra) => ({ name: 'New', email, password: PW, ...extra });

beforeAll(async () => {
  await setupTestDatabases();
  for (const slug of [A, B]) ids[slug] = (await call('get', '/api/tenant', slug)).body.data.id;
  hash = await hashPassword(PW);
  owner = await seed(A, 'owner@a.test', 'owner');
  ownerToken = tokenFor(owner, A);
});
afterAll(teardownTestDatabases);

describe('a database that stops answering', () => {
  // A relay in front of MongoDB that can stop forwarding while keeping connections open.
  let relay; let frozen; let sockets; let slowMaster; let slowApp;
  const setFrozen = (value) => {
    frozen = value;
    sockets.forEach((s) => (value ? s.pause() : s.resume()));
  };
  beforeAll(async () => {
    sockets = new Set();
    frozen = false;
    const target = new URL(process.env.MONGO_URI);
    relay = net.createServer((client) => {
      const upstream = net.connect(Number(target.port), target.hostname);
      for (const [from, to] of [[client, upstream], [upstream, client]]) {
        sockets.add(from);
        if (frozen) from.pause();
        from.on('data', (d) => to.write(d));
        from.on('error', () => {});
        from.on('close', () => { sockets.delete(from); to.destroy(); });
      }
    });
    await new Promise((resolve) => { relay.listen(0, '127.0.0.1', resolve); });
    jest.isolateModules(() => {
      slowMaster = require('../src/db/masterConnection');
      slowApp = require('../src/app').createApp();
    });
    await slowMaster.connectMaster({ mongoUri: `mongodb://127.0.0.1:${relay.address().port}` });
  });
  afterAll(async () => {
    setFrozen(false);
    await slowMaster.disconnectMaster();
    sockets.forEach((s) => s.destroy());
    await new Promise((resolve) => { relay.close(resolve); });
  });
  const getUsers = () => request(slowApp).get('/api/users').set('X-Tenant-Slug', A).set('Authorization', `Bearer ${ownerToken}`);

  test('requests fail with 503 instead of hanging, health reports it, and service recovers', async () => {
    expect((await getUsers()).status).toBe(200);
    expect((await request(slowApp).get('/api/health')).status).toBe(200);

    setFrozen(true);
    const started = Date.now();
    const [health, ...replies] = await Promise.all([request(slowApp).get('/api/health'), ...Array.from({ length: 30 }, getUsers)]);
    expect(Date.now() - started).toBeLessThan(15000);
    expect(health.status).toBe(503);
    expect(health.body.data).toEqual({ status: 'degraded', database: 'disconnected' });
    expect(replies.map((r) => [r.status, r.body.error.code])).toEqual(Array(30).fill([503, 'DATABASE_UNAVAILABLE']));

    setFrozen(false);
    let status;
    for (let i = 0; i < 40 && status !== 200; i += 1) {
      status = (await getUsers()).status;
      if (status !== 200) await new Promise((resolve) => { setTimeout(resolve, 100); });
    }
    expect(status).toBe(200);
  });
});

describe('error responses', () => {
  const run = (err) => {
    const res = { status: jest.fn(() => res), json: jest.fn(() => res) };
    errorHandler(err, {}, res, () => {});
    return [res.status.mock.calls[0][0], res.json.mock.calls[0][0].error];
  };

  test.each([
    ['get', '/api/users/%E0%A4%A', {}, 400, 'BAD_REQUEST'],
    ['patch', '/api/roles/%E0%A4%A', {}, 400, 'BAD_REQUEST'],
    ['post', '/api/auth/login', { 'Content-Type': 'application/json; charset=foo' }, 415, 'UNSUPPORTED_MEDIA_TYPE'],
    ['post', '/api/auth/login', { 'Content-Type': 'application/json', 'Content-Encoding': 'foo' }, 415, 'UNSUPPORTED_MEDIA_TYPE'],
    ['post', '/api/auth/login', { 'Content-Type': 'application/json' }, 400, 'INVALID_JSON'],
  ])('%s %s with %j is a client error', async (method, url, headers, status, code) => {
    const res = await call(method, url, A, ownerToken).set(headers).send(method === 'get' ? undefined : '{');
    expect([res.status, res.body.error.code]).toEqual([status, code]);
  });

  test('client errors never repeat the original message; server errors stay 500', () => {
    expect(run(Object.assign(new Error('secret path'), { status: 400 }))[1]).toEqual({ code: 'BAD_REQUEST', message: 'The request is malformed' });
    expect(run(Object.assign(new Error('x'), { status: 502 }))[0]).toBe(500);
    expect(run(new TypeError('x'))[0]).toBe(500);
  });

  test('pool exhaustion and Mongoose buffering are reported as 503', () => {
    const named = (name, message = 'x') => Object.assign(new Error(message), { name });
    expect(run(named('MongoWaitQueueTimeoutError'))[0]).toBe(503);
    expect(run(named('PoolClearedOnNetworkError'))[0]).toBe(503);
    expect(run(new mongoose.Error('Operation `users.findOne()` buffering timed out after 10000ms'))[0]).toBe(503);
    expect(run(new mongoose.Error('something else'))[0]).toBe(500);
  });

  test('branding can be saved when the record holds "branding: null"', async () => {
    const before = (await tenants().findOne({ slug: A })).branding;
    await tenants().updateOne({ slug: A }, { $set: { branding: null } });
    const res = await patch('/api/tenant/branding', { logo: 'NEW', logoUrl: null });
    expect([res.status, res.body.data]).toEqual([200, { logo: 'NEW' }]);
    await tenants().updateOne({ slug: A }, { $set: { branding: before } });
  });
});

describe('subscription user limit', () => {
  test('simultaneous creations never exceed it, and other companies are unaffected', async () => {
    const User = getUserModel(conn(A));
    const existing = await User.countDocuments();
    await tenants().updateOne({ slug: A }, { $set: { 'subscription.maxUsers': existing + 2 } });
    const replies = await Promise.all(Array.from({ length: 10 }, (_, i) => post('/api/users', newUser(`limit${i}@a.test`))));
    const codes = replies.map((r) => r.body.error?.code || r.status);
    expect(codes.filter((c) => c === 201)).toHaveLength(2);
    expect(codes.filter((c) => c === 'USER_LIMIT_REACHED')).toHaveLength(8);
    expect(await User.countDocuments()).toBe(existing + 2);

    // Removing a user frees the place again.
    await call('delete', `/api/users/${replies.find((r) => r.status === 201).body.data.id}`, A, ownerToken);
    expect((await post('/api/users', newUser('limit-again@a.test'))).status).toBe(201);
    await tenants().updateOne({ slug: A }, { $set: { 'subscription.maxUsers': 100 } });
  });
});

describe('custom roles', () => {
  const createRole = (name, permissions) => post('/api/roles', { name, permissions });
  const withRole = async (email, role) => tokenFor(await seed(A, email, role), A);

  test('can be assigned, take effect, and can be deleted once unused', async () => {
    expect((await createRole('auditor', ['users.read', 'roles.read'])).status).toBe(201);
    const created = await post('/api/users', newUser('auditor@a.test', { role: ' Auditor ' }));
    expect([created.status, created.body.data.role]).toEqual([201, 'auditor']);

    const login = await call('post', '/api/auth/login', A).send({ email: 'auditor@a.test', password: PW });
    const token = login.body.data.token;
    expect((await call('get', '/api/auth/me', A, token)).body.data.permissions).toEqual(['users.read', 'roles.read']);
    expect((await call('get', '/api/roles', A, token)).status).toBe(200);
    expect((await post('/api/users', newUser('no@a.test'), token)).status).toBe(403);

    expect((await call('delete', '/api/roles/auditor', A, ownerToken)).body.error.code).toBe('ROLE_IN_USE');
    expect((await patch(`/api/users/${created.body.data.id}`, { role: 'member' })).status).toBe(200);
    expect((await call('delete', '/api/roles/auditor', A, ownerToken)).status).toBe(200);
  });

  test("another company's role and unknown roles are refused", async () => {
    await getRoleModel(conn(B)).create({ name: 'b-only', permissions: ['users.read'] });
    for (const role of ['b-only', 'nope', 'constructor', '__proto__']) {
      const res = await post('/api/users', newUser('x@a.test', { role }));
      expect([res.status, res.body.error.details?.[0].field]).toEqual([400, 'role']);
      expect((await patch(`/api/users/${owner._id}`, { role })).status).toBe(403); // own role
    }
    for (const role of ['', 'x', 'x'.repeat(51), 7, null, ['owner'], { $ne: 1 }]) {
      expect((await post('/api/users', newUser('x@a.test', { role }))).status).toBe(400);
    }
    expect(await getUserModel(conn(A)).exists({ email: 'x@a.test' })).toBeNull();
  });

  test('cannot be used to gain more access', async () => {
    const grantable = ['users.read', 'users.create', 'users.update', 'users.delete', 'roles.read', 'roles.manage'];
    await createRole('manager', grantable);
    await createRole('deleter', ['users.read', 'users.delete']);
    await createRole('editor', ['users.read', 'users.update', 'roles.read', 'roles.manage']);
    const manager = await withRole('manager@a.test', 'manager');
    const editor = await withRole('editor@a.test', 'editor');
    const member = await seed(A, 'plain@a.test', 'member');

    // Not even a full custom role reaches owners, also when the stored owner role is weaker than usual.
    await getRoleModel(conn(A)).create({ name: 'owner', permissions: grantable, isSystem: true });
    for (const res of [
      await post('/api/users', newUser('o@a.test', { role: 'OWNER' }), manager),
      await patch(`/api/users/${member._id}`, { role: 'owner' }, manager),
      await patch(`/api/users/${owner._id}`, { password: PW }, manager),
      await call('delete', `/api/users/${owner._id}`, A, manager),
    ]) expect([res.status, res.body.error.code]).toEqual([403, 'FORBIDDEN']);
    await getRoleModel(conn(A)).deleteOne({ name: 'owner' });

    // A role with permissions the actor lacks can be neither assigned, weakened nor deleted.
    expect((await patch(`/api/users/${member._id}`, { role: 'deleter' }, editor)).status).toBe(403);
    expect((await patch('/api/roles/deleter', { permissions: ['users.read'] }, editor)).status).toBe(403);
    expect((await call('delete', '/api/roles/deleter', A, editor)).status).toBe(403);
    expect((await patch('/api/roles/editor', { permissions: [] }, editor)).status).toBe(403); // own role
    expect((await patch('/api/roles/deleter', { permissions: ['users.read'] })).status).toBe(200);
  });

  test('a role deleted while it is being assigned never ends up on a user', async () => {
    for (let i = 0; i < 6; i += 1) {
      await createRole(`brief${i}`, ['users.read']);
      const [assigned, deleted] = await Promise.all([
        post('/api/users', newUser(`brief${i}@a.test`, { role: `brief${i}` })),
        call('delete', `/api/roles/brief${i}`, A, ownerToken),
      ]);
      expect([[201, 409], [400, 200]]).toContainEqual([assigned.status, deleted.status]);
    }
  });
});

describe('reactivated users', () => {
  test('must sign in again: a token from before the deactivation stays dead', async () => {
    const user = await seed(A, 'back@a.test', 'member');
    const token = tokenFor(user, A);
    const me = () => call('get', '/api/auth/me', A, token);
    expect((await me()).status).toBe(200);
    // Saving the status a user already has must not end their session.
    expect((await patch(`/api/users/${user._id}`, { status: 'active' })).status).toBe(200);
    expect((await me()).status).toBe(200);
    await patch(`/api/users/${user._id}`, { status: 'inactive' });
    expect((await me()).status).toBe(401);
    await patch(`/api/users/${user._id}`, { status: 'active' });
    expect((await me()).body.error.code).toBe('TOKEN_REVOKED');
    expect((await call('post', '/api/auth/login', A).send({ email: 'back@a.test', password: PW })).status).toBe(200);
  });
});

describe('tenant handle eviction', () => {
  test('evicted handles leave Mongoose too, but keep working for requests already using them', async () => {
    const base = master.getMasterConnection();
    const target = conn(A);
    const names = Array.from({ length: 12 }, (_, i) => `test-evict-${i}`);
    for (const slug of names) {
      getTenantConnection({ slug, dbName: `tenant_${slug}` });
      await new Promise((resolve) => { setTimeout(resolve, 2); });
    }
    expect(getStats().cachedConnections).toBe(5);
    const held = Object.keys(base.relatedDbs).filter((n) => n.startsWith('tenant_test-evict-'));
    expect(held).toHaveLength(5);
    expect(base.otherDbs.filter((db) => db.name.startsWith('tenant_test-evict-'))).toHaveLength(5);

    expect(base.relatedDbs[`tenant_${A}`]).toBeUndefined(); // evicted…
    expect(await getUserModel(target).exists({ email: 'owner@a.test' })).not.toBeNull(); // …still usable
    const fresh = conn(A);
    expect(fresh).not.toBe(target);
    expect(fresh.name).toBe(`tenant_${A}`);
    expect(await getUserModel(fresh).exists({ email: 'owner@a.test' })).not.toBeNull();
  });
});

describe('npm run db:seed', () => {
  test('never replaces a logo that is already set', async () => {
    // The script writes tenant_acme, tenant_globex, ...: only ever run it on the in-memory server.
    if (process.env.MONGO_URI !== process.env.TEST_MONGO_URI) throw new Error('Refusing to seed: not the in-memory MongoDB');
    const MASTER_DB_NAME = 'tenantos_test_seed';
    const seedRun = () => promisify(execFile)(process.execPath, ['scripts/seed.js'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, NODE_ENV: 'test', MASTER_DB_NAME, MONGO_OPERATION_TIMEOUT_MS: '10000' },
    });
    const registry = master.getMasterConnection().useDb(MASTER_DB_NAME).db.collection('tenants');
    await seedRun();
    expect((await registry.findOne({ slug: 'acme' })).branding.logoUrl).toBe('/logos/acme.svg');
    await registry.updateOne({ slug: 'acme' }, { $set: { 'branding.logoUrl': 'https://cdn.example.com/own.png' } });
    await registry.updateOne({ slug: 'globex' }, { $unset: { 'branding.logoUrl': '' } });
    const untouched = await registry.findOne({ slug: 'acme' });
    await seedRun();
    expect(await registry.findOne({ slug: 'acme' })).toEqual(untouched);
    expect((await registry.findOne({ slug: 'globex' })).branding.logoUrl).toBe('/logos/globex.svg');
  });
});
