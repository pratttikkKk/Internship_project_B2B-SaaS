'use strict';
/**
 * npm run db:seed (also run by npm run setup) must not write sample data to a remote database.
 * The script runs as its own process, against the in-memory server or a dummy listener only.
 */
const { execFile } = require('child_process');
const net = require('net');
const path = require('path');
const { MongoClient } = require('mongoose').mongo;

const LOCAL = process.env.TEST_MONGO_URI;
const MASTER_DB_NAME = 'tenantos_test_seed_target';

function seed(MONGO_URI, ...args) {
  if (!LOCAL) throw new Error('Refusing to seed: no in-memory MongoDB');
  const env = { ...process.env, MONGO_URI, MASTER_DB_NAME, MONGO_SERVER_SELECTION_TIMEOUT_MS: '500' };
  return new Promise((resolve) => {
    execFile(process.execPath, ['scripts/seed.js', ...args], { cwd: path.join(__dirname, '..'), env },
      (err, stdout, stderr) => resolve({ code: err ? err.code : 0, output: stdout + stderr }));
  });
}

let client;
const seededTenants = () => client.db(MASTER_DB_NAME).collection('tenants').countDocuments();
beforeAll(async () => { client = await MongoClient.connect(LOCAL); });
afterEach(async () => { await client.db(MASTER_DB_NAME).dropDatabase(); });
afterAll(async () => { await client.close(); });

test.each([
  ['Atlas', 'mongodb+srv://dbuser:s3cret-pw@cluster0.example.invalid/?retryWrites=true'],
  ['another machine', 'mongodb://dbuser:s3cret-pw@db.example.invalid:27017'],
  ['a host that only starts like localhost', 'mongodb://dbuser:s3cret-pw@localhost.example.invalid:27017'],
  ['a host list that contains a remote server', 'mongodb://dbuser:s3cret-pw@127.0.0.1:27017,db.example.invalid:27017'],
])('%s is refused, and the password is not printed', async (_name, uri) => {
  const { code, output } = await seed(uri);
  expect(code).toBe(3);
  expect(output).toMatch(/Refusing to seed/);
  expect(output).toMatch(/--allow-remote/);
  expect(output).not.toContain('s3cret-pw');
});

test('a refused target is never contacted; --allow-remote is what permits it', async () => {
  let connections = 0;
  const server = net.createServer((socket) => { connections += 1; socket.on('error', () => {}); socket.destroy(); });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  // A host list is never treated as local, so this stands in for a remote server.
  const uri = `mongodb://127.0.0.1:${server.address().port},127.0.0.1:1/`;
  try {
    expect((await seed(uri)).code).toBe(3);
    expect(connections).toBe(0);
    expect((await seed(uri, '--allow-remote')).code).toBe(1); // tried, but this is no MongoDB
    expect(connections).toBeGreaterThan(0);
  } finally {
    await new Promise((resolve) => { server.close(resolve); });
  }
});

test('an unknown option is refused instead of ignored', async () => {
  const { code, output } = await seed(LOCAL, '--allow-remot');
  expect(code).toBe(1);
  expect(output).toMatch(/Unknown option/);
  expect(await seededTenants()).toBe(0);
});

test('a local database is seeded without any option', async () => {
  expect((await seed(LOCAL)).code).toBe(0);
  expect(await seededTenants()).toBe(4);
});
