'use strict';
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');
const { getTenantConnection } = require('../src/db/tenantConnectionManager');
const { getUsageEventModel } = require('../src/models/usage.model');
const {
  recordEvent, resolveRange, getSummary, getDaily, getByEndpoint,
} = require('../src/services/usageService');

const A = { slug: 'test-company-a', dbName: 'tenant_test-company-a' };
const B = { slug: 'test-company-b', dbName: 'tenant_test-company-b' };
const JAN = { from: new Date('2026-01-01T00:00:00Z'), to: new Date('2026-02-01T00:00:00Z') };
let connA;
let connB;
let seq = 0;

const ev = (overrides = {}) => ({
  eventId: `evt-test-${String(++seq).padStart(6, '0')}`,
  method: 'GET',
  route: '/api/users',
  statusCode: 200,
  durationMs: 10,
  occurredAt: new Date('2026-01-15T12:00:00Z'),
  ...overrides,
});
const catchErr = (fn) => { try { fn(); } catch (e) { return e; } return null; };

beforeAll(async () => {
  await setupTestDatabases();
  connA = getTenantConnection(A);
  connB = getTenantConnection(B);
  await getUsageEventModel(connA).init(); // makes sure the unique index exists
  await getUsageEventModel(connB).init();
});
afterAll(teardownTestDatabases);
beforeEach(async () => {
  await getUsageEventModel(connA).deleteMany({});
  await getUsageEventModel(connB).deleteMany({});
});

describe('recordEvent and duplicate protection', () => {
  test('an event is stored', async () => {
    const res = await recordEvent(connA, ev());
    expect(res).toEqual({ recorded: true, duplicate: false });
    expect(await getUsageEventModel(connA).countDocuments()).toBe(1);
  });

  test('the same event id is stored only once', async () => {
    const event = ev();
    expect((await recordEvent(connA, event)).recorded).toBe(true);
    expect(await recordEvent(connA, { ...event })).toEqual({ recorded: false, duplicate: true });
    expect(await getUsageEventModel(connA).countDocuments()).toBe(1);
  });

  test('five simultaneous copies of one event produce exactly one record', async () => {
    const event = ev();
    const results = await Promise.all(Array.from({ length: 5 }, () => recordEvent(connA, { ...event })));
    expect(results.filter((r) => r.recorded)).toHaveLength(1);
    expect(await getUsageEventModel(connA).countDocuments()).toBe(1);
  });

  test('the same event id in two different tenants is two separate events', async () => {
    const event = ev();
    expect((await recordEvent(connA, event)).recorded).toBe(true);
    expect((await recordEvent(connB, { ...event })).recorded).toBe(true);
  });

  test('invalid events are rejected', async () => {
    await expect(recordEvent(connA, ev({ statusCode: 99 }))).rejects.toThrow();
    await expect(recordEvent(connA, ev({ method: 'FETCH' }))).rejects.toThrow();
    await expect(recordEvent(connA, ev({ eventId: 'short' }))).rejects.toThrow();
    await expect(recordEvent(connA, ev({ body: 'secret' }))).rejects.toThrow(); // unknown fields are refused
    expect(await getUsageEventModel(connA).countDocuments()).toBe(0);
  });
});

describe('getSummary', () => {
  test('counts total, success, client errors and server errors', async () => {
    await recordEvent(connA, ev({ statusCode: 200, durationMs: 10 }));
    await recordEvent(connA, ev({ statusCode: 201, durationMs: 20 }));
    await recordEvent(connA, ev({ statusCode: 304, durationMs: 30 }));
    await recordEvent(connA, ev({ statusCode: 404, durationMs: 40 }));
    await recordEvent(connA, ev({ statusCode: 500, durationMs: 50 }));
    expect(await getSummary(connA, JAN)).toMatchObject({
      total: 5, success: 3, clientErrors: 1, serverErrors: 1, avgDurationMs: 30,
    });
  });

  test('an empty range gives zeros', async () => {
    expect(await getSummary(connA, JAN)).toMatchObject({
      total: 0, success: 0, clientErrors: 0, serverErrors: 0, avgDurationMs: 0,
    });
  });

  test('the range is half-open: from is included, to is excluded', async () => {
    await recordEvent(connA, ev({ occurredAt: new Date('2025-12-31T23:59:59.999Z') })); // before
    await recordEvent(connA, ev({ occurredAt: new Date('2026-01-01T00:00:00.000Z') })); // included
    await recordEvent(connA, ev({ occurredAt: new Date('2026-01-31T23:59:59.999Z') })); // included
    await recordEvent(connA, ev({ occurredAt: new Date('2026-02-01T00:00:00.000Z') })); // excluded
    expect((await getSummary(connA, JAN)).total).toBe(2);
  });

  test('one tenant never sees another tenant\'s usage', async () => {
    await recordEvent(connA, ev());
    await recordEvent(connA, ev());
    await recordEvent(connB, ev());
    expect((await getSummary(connA, JAN)).total).toBe(2);
    expect((await getSummary(connB, JAN)).total).toBe(1);
  });
});

describe('getDaily', () => {
  test('groups by UTC day and sorts by date', async () => {
    await recordEvent(connA, ev({ occurredAt: new Date('2026-01-02T00:00:00Z') }));
    await recordEvent(connA, ev({ occurredAt: new Date('2026-01-01T23:59:59Z') }));
    await recordEvent(connA, ev({ occurredAt: new Date('2026-01-01T08:00:00Z'), statusCode: 500 }));
    expect(await getDaily(connA, JAN)).toEqual([
      { date: '2026-01-01', count: 2, errors: 1 },
      { date: '2026-01-02', count: 1, errors: 0 },
    ]);
  });
});

describe('getByEndpoint', () => {
  test('groups by method and route, busiest first', async () => {
    await recordEvent(connA, ev({ route: '/api/users' }));
    await recordEvent(connA, ev({ route: '/api/users' }));
    await recordEvent(connA, ev({ route: '/api/users', statusCode: 403 }));
    await recordEvent(connA, ev({ method: 'POST', route: '/api/users', statusCode: 201 }));
    await recordEvent(connA, ev({ route: '/api/roles' }));
    const rows = await getByEndpoint(connA, JAN);
    expect(rows[0]).toMatchObject({ method: 'GET', route: '/api/users', count: 3, errors: 1 });
    expect(rows).toHaveLength(3);
  });

  test('the limit is respected', async () => {
    await recordEvent(connA, ev({ route: '/api/a' }));
    await recordEvent(connA, ev({ route: '/api/b' }));
    expect(await getByEndpoint(connA, JAN, 1)).toHaveLength(1);
  });
});

describe('resolveRange', () => {
  const now = new Date('2026-03-15T10:00:00Z');

  test('defaults to the current month in UTC', () => {
    expect(resolveRange({}, now)).toEqual({
      from: new Date('2026-03-01T00:00:00Z'), to: new Date('2026-04-01T00:00:00Z'),
    });
  });

  test('from only: to becomes the first day of the following month', () => {
    expect(resolveRange({ from: '2026-01-10' }, now)).toEqual({
      from: new Date('2026-01-10T00:00:00Z'), to: new Date('2026-02-01T00:00:00Z'),
    });
  });

  test('explicit range is used as given', () => {
    expect(resolveRange({ from: '2026-01-01', to: '2026-01-08' }, now)).toEqual({
      from: new Date('2026-01-01T00:00:00Z'), to: new Date('2026-01-08T00:00:00Z'),
    });
  });

  test.each([
    [{ from: 'not-a-date' }],
    [{ to: 'tomorrow' }],
    [{ from: '2026-02-01', to: '2026-01-01' }],
    [{ from: '2026-01-01', to: '2026-01-01' }],
    [{ from: '2024-01-01', to: '2026-01-01' }],
  ])('%j is rejected with 400 VALIDATION_ERROR', (query) => {
    expect(catchErr(() => resolveRange(query, now))).toMatchObject({ status: 400, code: 'VALIDATION_ERROR' });
  });
});