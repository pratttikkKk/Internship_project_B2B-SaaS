#!/usr/bin/env node
/**
 * Starts both the Express backend (port 4000) and Vite frontend (port 5173)
 * with clean cross-platform signal handling.
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm';

const children = [];
let shuttingDown = false;

function launch(name, args) {
  const child = spawn(npmCmd, args, {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  child.on('exit', (code) => {
    if (!shuttingDown) {
      shuttingDown = true;
      for (const c of children) {
        if (c !== child && !c.killed) c.kill();
      }
      process.exit(code ?? 0);
    }
  });
  children.push(child);
  return child;
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill();
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

launch('backend', ['--prefix', 'backend', 'run', 'dev']);
launch('frontend', ['--prefix', 'frontend', 'run', 'dev']);
