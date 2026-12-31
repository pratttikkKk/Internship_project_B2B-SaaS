'use strict';
/** The limit on accepting invitations. Runs only against the databases created by tests/helpers.js. */
process.env.RATE_LIMIT_INVITE_ACCEPT_MAX = '3';

const request = require('supertest');
const { createApp } = require('../src/app');
const { setupTestDatabases, teardownTestDatabases } = require('./helpers');

beforeAll(setupTestDatabases);
afterAll(teardownTestDatabases);

test('guessing tokens is limited per IP, over all companies', async () => {
  const app = createApp();
  const guess = (slug) => request(app).post('/api/invitations/accept').set('X-Tenant-Slug', slug)
    .send({ token: 'x'.repeat(43), name: 'X', password: 'StrongPassword123!' });
  for (const slug of ['test-company-a', 'test-company-b', 'test-company-a']) expect((await guess(slug)).status).toBe(404);
  const blocked = await guess('test-company-b');
  expect([blocked.status, blocked.body.error.code]).toEqual([429, 'RATE_LIMITED']);
  expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  // Only this route is affected.
  expect((await request(app).get('/api/tenant').set('X-Tenant-Slug', 'test-company-a')).status).toBe(200);
});
