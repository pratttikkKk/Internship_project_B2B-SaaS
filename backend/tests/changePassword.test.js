'use strict';
/**
 * POST /api/auth/password: a signed-in user changes their own password.
 * Runs only against the throwaway databases created by tests/helpers.js.
 */
process.env.RATE_LIMIT_LOGIN_MAX = '4';
process.env.RATE_LIMIT_LOGIN_IP_MAX = '1000';

const request = require('supertest');
const { createApp } = require('../src/app');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUserModel } = require('../src/models/user.model');
const { getRoleModel } = require('../src/models/role.model');
const { hashPassword } = require('../src/utils/password');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

const app = createApp();
const A = 'test-company-a';
const B = 'test-company-b';
const PW = 'StrongPassword123!';
const NEW_PW = 'AnotherStrong456#';

const conn = (slug) => getTenantConnection({ slug, dbName: `tenant_${slug}` });
const call = (method, path, slug, token) => {
  const r = request(app)[method](path).set('X-Tenant-Slug', slug);
  return token ? r.set('Authorization', `Bearer ${token}`) : r;
};
const login = (slug, email, password) => call('post', '/api/auth/login', slug).send({ email, password });
const change = (slug, token, body) => call('post', '/api/auth/password', slug, token).send(body);
const me = async (slug, token) => (await call('get', '/api/auth/me', slug, token)).status;
const stored = (slug, email) => getUserModel(conn(slug)).findOne({ email }).select('+passwordHash +tokenVersion').lean();

let hash;
let n = 0;
/** A new user per test, because failed attempts are counted per account. */
async function signedIn(role = 'member', slug = A) {
  n += 1;
  const email = `user${n}@x.test`;
  await getUserModel(conn(slug)).create({ name: `User ${n}`, email, role, status: 'active', passwordHash: hash });
  return { email, token: (await login(slug, email, PW)).body.data.token };
}

beforeAll(async () => {
  await setupTestDatabases();
  hash = await hashPassword(PW);
});
afterAll(teardownTestDatabases);

test('a member without users.update changes their own password', async () => {
  const { email, token } = await signedIn('member');
  const res = await change(A, token, { currentPassword: PW, newPassword: NEW_PW });
  expect(res.status).toBe(200);
  expect(Object.keys(res.body.data)).toEqual(['token']);
  expect(JSON.stringify(res.body)).not.toMatch(/scrypt|passwordHash|AnotherStrong/);
  expect((await login(A, email, PW)).status).toBe(401);
  expect((await login(A, email, NEW_PW)).status).toBe(200);
  expect((await stored(A, email)).passwordHash).toMatch(/^scrypt\$/);
});

test('a role with no permissions at all can still use it', async () => {
  await getRoleModel(conn(A)).create({ name: 'nothing', permissions: [], isSystem: false });
  const { token } = await signedIn('nothing');
  expect((await change(A, token, { currentPassword: PW, newPassword: NEW_PW })).status).toBe(200);
});

test('every older session ends and the returned token works with the same role', async () => {
  const { email, token } = await signedIn('admin');
  const other = (await login(A, email, PW)).body.data.token;
  const fresh = (await change(A, token, { currentPassword: PW, newPassword: NEW_PW })).body.data.token;
  expect([await me(A, token), await me(A, other), await me(A, fresh)]).toEqual([401, 401, 200]);
  expect((await call('get', '/api/auth/me', A, fresh)).body.data).toMatchObject({ email, role: 'admin' });
});

test('a wrong current password changes nothing and is not a 401, which would mean the session ended', async () => {
  const { email, token } = await signedIn();
  const before = await stored(A, email);
  const res = await change(A, token, { currentPassword: 'Wrong-Password-1', newPassword: NEW_PW });
  expect([res.status, res.body.error.code]).toEqual([400, 'WRONG_PASSWORD']);
  expect(await stored(A, email)).toEqual(before);
  expect(await me(A, token)).toBe(200);
});

test('guessing the current password is limited, also when guesses arrive together', async () => {
  const { email, token } = await signedIn();
  const guesses = await Promise.all(Array.from({ length: 12 }, () => change(A, token, { currentPassword: 'Wrong-Password-1', newPassword: NEW_PW })));
  expect(guesses.filter((r) => r.status === 400)).toHaveLength(4);
  expect(guesses.filter((r) => r.status === 429)).toHaveLength(8);
  const blocked = await change(A, token, { currentPassword: PW, newPassword: NEW_PW });
  expect(blocked.status).toBe(429);
  expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(60);
  // The same counter as login, so switching between the two earns no extra guesses.
  expect((await login(A, email, PW)).status).toBe(429);
  const colleague = await signedIn();
  expect((await change(A, colleague.token, { currentPassword: PW, newPassword: NEW_PW })).status).toBe(200);
});

test.each([
  ['weak new password', { currentPassword: PW, newPassword: 'short' }, 'newPassword'],
  ['new password with too few character types', { currentPassword: PW, newPassword: 'alllowercaseletters' }, 'newPassword'],
  ['missing new password', { currentPassword: PW }, 'newPassword'],
  ['missing current password', { newPassword: NEW_PW }, 'currentPassword'],
  ['non-string current password', { currentPassword: { $ne: null }, newPassword: NEW_PW }, 'currentPassword'],
  ['unchanged password', { currentPassword: PW, newPassword: PW }, 'newPassword'],
  ['another user id', { currentPassword: PW, newPassword: NEW_PW, id: '64b000000000000000000001' }, 'id'],
  ['another email', { currentPassword: PW, newPassword: NEW_PW, email: 'owner@a.test' }, 'email'],
])('%s is refused with 400', async (_name, body, field) => {
  const { email, token } = await signedIn();
  const before = await stored(A, email);
  const res = await change(A, token, body);
  expect([res.status, res.body.error.code]).toEqual([400, 'VALIDATION_ERROR']);
  expect(res.body.error.details.map((d) => d.field)).toContain(field);
  expect(await stored(A, email)).toEqual(before);
});

test.each([['an array', []], ['nothing', undefined]])('%s as body is refused with 400', async (_name, body) => {
  const { token } = await signedIn();
  expect((await change(A, token, body)).status).toBe(400);
});

test('requires a session of the same company', async () => {
  const body = { currentPassword: PW, newPassword: NEW_PW };
  expect((await change(A, null, body)).status).toBe(401);
  const { email, token } = await signedIn();
  await getUserModel(conn(B)).create({ name: 'Same email', email, role: 'member', status: 'active', passwordHash: hash });
  const res = await change(B, token, body);
  expect([res.status, res.body.error.code]).toEqual([403, 'TENANT_MISMATCH']);
  // Changing it in A leaves the person with the same email in B alone.
  expect((await change(A, token, body)).status).toBe(200);
  expect((await login(B, email, PW)).status).toBe(200);
});

test('two changes at once: exactly one wins, and the other is told', async () => {
  const { email, token } = await signedIn();
  const passwords = [NEW_PW, 'ThirdStrong789$'];
  const results = await Promise.all(passwords.map((newPassword) => change(A, token, { currentPassword: PW, newPassword })));
  // The loser may also arrive so late that its session or current password is already out of date.
  const winners = results.map((r, i) => (r.status === 200 ? i : -1)).filter((i) => i >= 0);
  expect(winners).toHaveLength(1);
  expect([400, 401, 409]).toContain(results[1 - winners[0]].status);
  expect((await login(A, email, passwords[winners[0]])).status).toBe(200);
  expect((await login(A, email, passwords[1 - winners[0]])).status).toBe(401);
});

test.each([
  ['an administrator resets the password', async (User, _id) => User.updateOne({ _id }, { $set: { passwordHash: await hashPassword('AdminChosen789$') }, $inc: { tokenVersion: 1 } })],
  ['the user is deactivated', (User, _id) => User.updateOne({ _id }, { $set: { status: 'inactive' }, $inc: { tokenVersion: 1 } })],
  ['the user is deleted', (User, _id) => User.deleteOne({ _id })],
])('nothing is overwritten when, during the change, %s', async (_name, interfere) => {
  const { email, token } = await signedIn();
  const User = getUserModel(conn(A));
  const { _id } = await stored(A, email);
  const original = User.findOneAndUpdate;
  let after;
  const spy = jest.spyOn(User, 'findOneAndUpdate').mockImplementationOnce(function late(...args) {
    // Runs after the password check and the hashing, right before the write.
    const run = (async () => {
      await interfere(User, _id);
      after = await stored(A, email);
      return original.apply(User, args).select('+tokenVersion');
    })();
    return { select: () => run };
  });
  const res = await change(A, token, { currentPassword: PW, newPassword: NEW_PW });
  expect(spy).toHaveBeenCalledTimes(1);
  spy.mockRestore();
  expect([res.status, res.body.error.code]).toEqual([409, 'USER_CHANGED']);
  expect(await stored(A, email)).toEqual(after);
});

describe('PATCH /api/users/:id cannot be used to skip the current password', () => {
  const patch = (token, id, body) => call('patch', `/api/users/${id}`, A, token).send(body);

  test.each(['owner', 'admin'])('an %s cannot set their own password there', async (role) => {
    const { email, token } = await signedIn(role);
    const before = await stored(A, email);
    for (const body of [{ password: NEW_PW }, { name: 'Changed', password: NEW_PW }]) {
      const res = await patch(token, before._id, body);
      expect([res.status, res.body.error.code]).toEqual([403, 'FORBIDDEN']);
      expect(res.body.error.message).toMatch(/\/api\/auth\/password/);
    }
    // Nothing is saved, not even the allowed name, and the session goes on.
    expect(await stored(A, email)).toEqual(before);
    expect(await me(A, token)).toBe(200);
    expect((await patch(token, before._id, { name: 'Changed' })).status).toBe(200);
  });

  test('resetting the password of someone else still works and ends their sessions', async () => {
    const admin = await signedIn('admin');
    const member = await signedIn('member');
    const { _id } = await stored(A, member.email);
    expect((await patch(admin.token, _id, { password: NEW_PW })).status).toBe(200);
    expect(await me(A, member.token)).toBe(401);
    expect((await login(A, member.email, NEW_PW)).status).toBe(200);
  });
});
