#!/usr/bin/env node
/**
 * One-command local setup:  npm run setup
 *  1. Checks the Node.js version.
 *  2. Creates backend/.env from backend/.env.example (never overwrites an existing one).
 *     A NEW backend/.env points at local MongoDB with company registration enabled, so a fresh clone
 *     works out of the box. If you later point MONGO_URI at a shared/cloud cluster, review that flag.
 *  3. Installs backend dependencies from its lockfile (npm ci).
 *  4. Checks whether MongoDB is reachable.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const log = (msg) => console.log(`\x1b[36m›\x1b[0m ${msg}`);
const warn = (msg) => console.log(`\x1b[33m!\x1b[0m ${msg}`);

const major = Number(process.versions.node.split('.')[0]);
if (major < 20) {
  console.error(`Node.js 20 or newer is required (found ${process.versions.node}). See .nvmrc.`);
  process.exit(1);
}

const example = join(root, 'backend', '.env.example');
const target = join(root, 'backend', '.env');
if (existsSync(target)) {
  log('backend/.env already exists — left unchanged');
} else {
  copyFileSync(example, target);
  const env = readFileSync(target, 'utf8').replace(/^ALLOW_TENANT_PROVISIONING=.*$/m, 'ALLOW_TENANT_PROVISIONING=true');
  writeFileSync(target, env);
  log('created backend/.env (local MongoDB, company registration enabled)');
}

log('installing backend dependencies…');
execSync('npm ci --no-audit --no-fund', { cwd: join(root, 'backend'), stdio: 'inherit' });

const mongoUp = await new Promise((resolve) => {
  const s = net.connect({ host: '127.0.0.1', port: 27017, timeout: 1500 });
  s.once('connect', () => { s.destroy(); resolve(true); });
  s.once('timeout', () => { s.destroy(); resolve(false); });
  s.once('error', () => resolve(false));
});
if (mongoUp) log('MongoDB is reachable at 127.0.0.1:27017');
else warn('MongoDB is not reachable at 127.0.0.1:27017. Start it, or set MONGO_URI in backend/.env (see backend/docs/MONGODB_ATLAS.md).');

console.log(`
Done. Start the backend server:
  npm run dev`);
