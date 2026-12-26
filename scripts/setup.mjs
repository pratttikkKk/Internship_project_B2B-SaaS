#!/usr/bin/env node
/**
 * One-command local setup:  npm run setup
 *  1. Checks the Node.js version (>= 20).
 *  2. Creates backend/.env from backend/.env.example (never overwrites an existing one).
 *     A NEW backend/.env points at local MongoDB with company registration enabled.
 *  3. Installs backend and frontend dependencies from their lockfiles (npm ci).
 *  4. Checks whether MongoDB is reachable and seeds demo tenants idempotently.
 *     Only a local MongoDB is ever seeded: with any other MONGO_URI this step is skipped.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const log = (msg) => console.log(`\x1b[36m›\x1b[0m ${msg}`);
const warn = (msg) => console.log(`\x1b[33m!\x1b[0m ${msg}`);

const major = Number(process.versions.node.split('.')[0]);
if (major < 20) {
  console.error(`Node.js 20 or newer is required (found ${process.versions.node}).`);
  process.exit(1);
}

const example = join(root, 'backend', '.env.example');
const target = join(root, 'backend', '.env');
if (existsSync(target)) {
  log('backend/.env already exists — left unchanged');
} else {
  copyFileSync(example, target);
  const env = readFileSync(target, 'utf8').replace(
    /^ALLOW_TENANT_PROVISIONING=.*$/m,
    'ALLOW_TENANT_PROVISIONING=true'
  );
  writeFileSync(target, env);
  log('created backend/.env (local MongoDB, company registration enabled)');
}

log('installing backend dependencies…');
execSync('npm ci --no-audit --no-fund', { cwd: join(root, 'backend'), stdio: 'inherit' });

log('installing frontend dependencies…');
execSync('npm ci --no-audit --no-fund', { cwd: join(root, 'frontend'), stdio: 'inherit' });

const mongoUp = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 27017, timeout: 1500 });
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('timeout', () => { s.destroy(); resolve(false); });
  s.once('error', () => resolve(false));
});

if (mongoUp) {
  log('MongoDB is reachable at 127.0.0.1:27017 — seeding sample tenants…');
  // The seed script itself refuses a MONGO_URI that is not local. That is not a failed setup.
  const REFUSED = 3;
  const inBackend = { cwd: join(root, 'backend'), stdio: 'inherit' };
  const seed = spawnSync(process.execPath, ['scripts/seed.js'], inBackend);
  if (seed.status === REFUSED) {
    warn('Sample data was NOT written, because backend/.env points at a database that is not local.');
  } else if (seed.status !== 0) {
    warn('Seeding failed; see the error above.');
    process.exit(seed.status ?? 1);
  } else {
    execSync('node scripts/grant-branding-permission.js --apply', inBackend);
  }
} else {
  warn('MongoDB is not reachable at 127.0.0.1:27017. Start MongoDB (or configure MONGO_URI in backend/.env), then run: npm --prefix backend run db:seed');
}

console.log(`
Done. Start both backend and frontend:
  npm run dev
Then open:
  Platform Portal: http://localhost:5173
  ACME Subdomain:  http://acme.localhost:5173
  Globex Subdomain: http://globex.localhost:5173`);
