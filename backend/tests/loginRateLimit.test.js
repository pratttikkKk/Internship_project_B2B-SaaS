'use strict';
/**
 * Failed-login limits and trusted proxy configuration.
 * HTTP tests run only against the throwaway databases created by tests/helpers.js.
 */
const request = require('supertest');

const A = 'test-company-a';
const B = 'test-company-b';
const PW = 'StrongPassword123!';
const ACCOUNT_MAX = 10;
const IP_MAX = 25;
const EMPLOYEES = Array.from({ length: 12 }, (_, i) => `emp${i}@a.test`);

const savedEnv = { ...process.env };
let master; // module instance of the app under test

/** Loads a fresh copy of the app (own counters, own config) on the already prepared databases. */
async function appWith(env = {}) {
  if (master) await master.disconnectMaster();
  process.env = { ...savedEnv, RATE_LIMIT_LOGIN_MAX: String(ACCOUNT_MAX), RATE_LIMIT_LOGIN_IP_MAX: String(IP_MAX), ...env };
  jest.resetModules();
  master = require('../src/db/masterConnection');
  await master.connectMaster();
  return require('../src/app').createApp();
}

const attempt = (app, slug, email, password, headers = {}) => request(app).post('/api/auth/login')
  .set('X-Tenant-Slug', slug).set(headers).send({ email, password });
const xff = (value) => ({ 'X-Forwarded-For': value });
const wrong = (app, slug, email, headers) => attempt(app, slug, email, 'Wrong-Password-1', headers);
async function repeat(n, fn) {
  const statuses = [];
  for (let i = 0; i < n; i += 1) statuses.push((await fn(i)).status);
  return statuses;
}
const count = (statuses, s) => statuses.filter((x) => x === s).length;

let helpers;
beforeAll(async () => {
  helpers = require('./helpers');
  await helpers.setupTestDatabases();
  const { getTenantConnection } = require('../src/db/tenantConnectionManager');
  const { getUserModel } = require('../src/models/user.model');
  const passwordHash = await require('../src/utils/password').hashPassword(PW);
  const user = (email, status = 'active') => ({ name: 'U', email, status, passwordHash });
  const model = (slug) => getUserModel(getTenantConnection({ slug, dbName: `tenant_${slug}` }));
  await model(A).insertMany([...EMPLOYEES.map((e) => user(e)), user('gone@a.test', 'inactive'), user('shared@x.test')]);
  await model(B).insertMany([user('shared@x.test')]);
});
afterAll(async () => {
  if (master) await master.disconnectMaster();
  process.env = savedEnv;
  await helpers.teardownTestDatabases();
});

describe('failed-login limits', () => {
  test('successful logins are never counted, for one user or a whole office', async () => {
    const app = await appWith();
    expect(count(await repeat(ACCOUNT_MAX + 5, () => attempt(app, A, EMPLOYEES[0], PW)), 200)).toBe(ACCOUNT_MAX + 5);
    expect(count(await repeat(IP_MAX, (i) => attempt(app, A, EMPLOYEES[i % 12], PW)), 200)).toBe(IP_MAX);
    expect((await wrong(app, A, EMPLOYEES[0])).status).toBe(401);
  });

  test('one account is blocked after repeated failures, even with the right password', async () => {
    const app = await appWith();
    expect(count(await repeat(ACCOUNT_MAX, () => wrong(app, A, EMPLOYEES[0])), 401)).toBe(ACCOUNT_MAX);
    const blocked = await attempt(app, A, EMPLOYEES[0], PW);
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(60);
    // Writing the same email differently does not earn new attempts.
    expect((await wrong(app, A, `  ${EMPLOYEES[0].toUpperCase()} `)).status).toBe(429);
    // Colleagues on the same IP are unaffected.
    expect(await repeat(5, (i) => attempt(app, A, EMPLOYEES[i + 1], PW))).toEqual([200, 200, 200, 200, 200]);
  });

  test('the same email in another company has its own counter', async () => {
    const app = await appWith();
    await repeat(ACCOUNT_MAX, () => wrong(app, A, 'shared@x.test'));
    expect((await attempt(app, A, 'shared@x.test', PW)).status).toBe(429);
    expect((await attempt(app, B, 'shared@x.test', PW)).status).toBe(200);
  });

  test('one IP is blocked after many failures spread over accounts and companies', async () => {
    const app = await appWith();
    const statuses = await repeat(IP_MAX + 3, (i) => wrong(app, i % 2 ? A : B, `guess${i}@x.test`));
    expect(count(statuses, 401)).toBe(IP_MAX);
    expect(statuses.slice(IP_MAX)).toEqual([429, 429, 429]);
  });

  test('a success clears the account counter but not the IP counter', async () => {
    const app = await appWith();
    await repeat(ACCOUNT_MAX - 1, () => wrong(app, A, EMPLOYEES[0]));
    expect((await attempt(app, A, EMPLOYEES[0], PW)).status).toBe(200);
    expect(count(await repeat(ACCOUNT_MAX - 1, () => wrong(app, A, EMPLOYEES[0])), 401)).toBe(ACCOUNT_MAX - 1);
    expect((await attempt(app, A, EMPLOYEES[0], PW)).status).toBe(200);
    // 18 of 25 IP failures are used, so 7 remain despite the successes.
    const rest = await repeat(9, (i) => wrong(app, A, `other${i}@x.test`));
    expect(count(rest, 401)).toBe(IP_MAX - 2 * (ACCOUNT_MAX - 1));
    expect(rest.slice(-2)).toEqual([429, 429]);
  });

  test('unknown, inactive and wrong-password logins are indistinguishable, blocked or not', async () => {
    const app = await appWith({ RATE_LIMIT_LOGIN_MAX: '3' });
    const cases = [
      () => wrong(app, A, 'nobody@a.test'),
      () => attempt(app, A, 'gone@a.test', PW),
      () => wrong(app, A, EMPLOYEES[0]),
    ];
    const seen = [];
    for (const run of cases) {
      const replies = [];
      for (let i = 0; i < 4; i += 1) replies.push(await run());
      seen.push(replies.map((r) => [r.status, r.body]));
    }
    expect(seen[0].map(([s]) => s)).toEqual([401, 401, 401, 429]);
    expect(seen[1]).toEqual(seen[0]);
    expect(seen[2]).toEqual(seen[0]);
  });

  test('incomplete requests are not counted as failures', async () => {
    const app = await appWith();
    expect(count(await repeat(IP_MAX + 5, () => attempt(app, A, EMPLOYEES[0], '')), 400)).toBe(IP_MAX + 5);
    expect((await attempt(app, A, EMPLOYEES[0], PW)).status).toBe(200);
  });

  test('simultaneous wrong guesses cannot exceed the limit', async () => {
    const app = await appWith();
    const statuses = (await Promise.all(Array.from({ length: 40 }, () => wrong(app, A, EMPLOYEES[0])))).map((r) => r.status);
    expect(count(statuses, 401)).toBe(ACCOUNT_MAX);
    expect(count(statuses, 429)).toBe(30);
  });

  test('simultaneous logins by different employees all succeed', async () => {
    const app = await appWith();
    const statuses = (await Promise.all(EMPLOYEES.map((e) => attempt(app, A, e, PW)))).map((r) => r.status);
    expect(count(statuses, 200)).toBe(EMPLOYEES.length);
  });
});

describe('login throttle counters', () => {
  const { createLoginThrottle, clientIpKey } = require('../src/services/loginThrottle');
  const who = { tenantId: 't1', email: 'a@x.test', ip: '192.0.2.1' };
  afterEach(() => jest.useRealTimers());

  test('failures expire, and expired counters are removed from memory', () => {
    jest.useFakeTimers();
    const throttle = createLoginThrottle({ windowMs: 1000, max: 2, ipMax: 100 });
    throttle.begin(who).fail();
    jest.advanceTimersByTime(600);
    throttle.begin(who).fail();
    expect(() => throttle.begin(who)).toThrow(expect.objectContaining({ status: 429, retryAfterSec: 1 }));
    for (let i = 0; i < 50; i += 1) throttle.begin({ ...who, email: `x${i}@x.test` }).fail();
    expect(throttle.size()).toBe(52);
    jest.advanceTimersByTime(1000);
    throttle.begin(who).succeed();
    expect(throttle.size()).toBe(0);
  });

  test('an attempt that ends without a verdict frees its place and is not counted', () => {
    const throttle = createLoginThrottle({ windowMs: 60000, max: 1, ipMax: 100 });
    for (let i = 0; i < 5; i += 1) throttle.begin(who).cancel();
    const pending = throttle.begin(who);
    expect(() => throttle.begin(who)).toThrow(expect.objectContaining({ retryAfterSec: 1 }));
    pending.succeed();
    pending.fail(); // already settled
    expect(throttle.size()).toBe(0);
  });

  test.each([
    ['192.0.2.1', '192.0.2.1'],
    ['::ffff:192.0.2.1', '192.0.2.1'],
    ['192.0.2.1:50123', '192.0.2.1'],
    ['2001:DB8:1:2:aaaa::1', '2001:db8:1:2::/64'],
    ['2001:db8:1:2:ffff:1:2:3', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['made-up', 'unknown'],
    [undefined, 'unknown'],
  ])('client address %p is counted as %s', (ip, key) => expect(clientIpKey(ip)).toBe(key));
});

describe('TRUST_PROXY', () => {
  const { resolveTrustProxy } = require('../src/config/envRules');

  test.each([[undefined], [''], ['false'], ['FALSE'], ['0']])('%p trusts nobody', (v) => expect(resolveTrustProxy(v)).toBe(false));
  test.each([
    ['1', 1], [' 2 ', 2],
    ['10.0.0.5', ['10.0.0.5']],
    ['loopback, 172.16.0.0/12,2001:db8::/32', ['loopback', '172.16.0.0/12', '2001:db8::/32']],
  ])('%p is accepted', (v, expected) => expect(resolveTrustProxy(v)).toEqual(expected));
  test.each([['true'], ['TRUE'], ['yes'], ['-1'], ['1.5'], ['11'], ['10.0.0.999'], ['10.0.0.0/33'], ['0.0.0.0/0'], ['::/0'], ['10.0.0.1,'], ['10.0.0.0/8/8'], ['proxy.example.com']])(
    '%p is refused', (v) => expect(() => resolveTrustProxy(v)).toThrow(/TRUST_PROXY/)
  );
  test('the server refuses to start with TRUST_PROXY=true', () => {
    process.env = { ...savedEnv, TRUST_PROXY: 'true' };
    jest.resetModules();
    expect(() => require('../src/config/env')).toThrow(/trusts every client/);
    process.env = { ...savedEnv };
  });

  // The test client connects from loopback, so it plays the part of the proxy.
  test.each([
    ['no proxy trust', 'false'],
    ['a trusted proxy the request did not come from', '10.0.0.0/8'],
  ])('%s: X-Forwarded-For is ignored', async (_name, TRUST_PROXY) => {
    const app = await appWith({ TRUST_PROXY });
    const statuses = await repeat(ACCOUNT_MAX + 2, (i) => wrong(app, A, EMPLOYEES[0], xff(`203.0.113.${i}`)));
    expect(statuses.slice(-2)).toEqual([429, 429]);
  });

  test.each([['one hop', '1'], ['proxy address', 'loopback']])('%s: the real client is limited, spoofed entries are ignored', async (_name, TRUST_PROXY) => {
    const app = await appWith({ TRUST_PROXY });
    // A proxy appends the address it saw; whatever the client sent stays on the left.
    const statuses = await repeat(ACCOUNT_MAX + 2, (i) => wrong(app, A, EMPLOYEES[0], xff(`203.0.113.${i}, 198.51.100.7`)));
    expect(count(statuses, 401)).toBe(ACCOUNT_MAX);
    expect(statuses.slice(-2)).toEqual([429, 429]);
    // Another client behind the same proxy is not affected.
    expect((await attempt(app, A, EMPLOYEES[0], PW, xff('198.51.100.8'))).status).toBe(200);
  });
});
