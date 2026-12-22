#!/usr/bin/env node
/**
 * Local MongoDB helper for ZeroClash.
 *
 *   node scripts/local-mongo.mjs            Run mongod in the foreground (npm run db)
 *   node scripts/local-mongo.mjs --ensure   Start mongod in the background if it is not
 *                                           already listening, then exit (used by dev/start/seed)
 *
 * It uses the mongod binary already cached by mongodb-memory-server (in
 * ~/.cache/mongodb-binaries), a MONGOD_BIN override, or a system-wide mongod.
 * Data is stored in .local-mongo/db inside the repo (git-ignored).
 *
 * Nothing happens in production or when MONGODB_URI points at a remote host,
 * so the same scripts work unchanged on Render with MongoDB Atlas.
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const stateDir = path.join(root, '.local-mongo');
const dbDir = path.join(stateDir, 'db');
const logFile = path.join(stateDir, 'mongod.log');
const envFile = path.join(root, 'server', '.env');

try {
  process.loadEnvFile(envFile);
} catch {
  // server/.env is optional; defaults below apply.
}

const ensureOnly = process.argv.includes('--ensure');
const uri = process.env.MONGODB_URI ?? 'mongodb://127.0.0.1:27017/zeroclash';

function parseLocalTarget(connectionString) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    return null;
  }
  if (url.protocol === 'mongodb+srv:') return null;
  const host = (url.hostname || '127.0.0.1').replace(/^\[|\]$/g, '');
  if (!['localhost', '127.0.0.1', '::1'].includes(host)) return null;
  const port = Number(url.port || 27017);
  return { host: host === 'localhost' ? '127.0.0.1' : host, port };
}

function findMongod() {
  const fromEnv = process.env.MONGOD_BIN;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const cacheDir = path.join(os.homedir(), '.cache', 'mongodb-binaries');
  if (fs.existsSync(cacheDir)) {
    const cached = fs
      .readdirSync(cacheDir)
      .filter((name) => /^mongod/i.test(name) && !/\.(md5|lock|log)$/i.test(name))
      .sort()
      .reverse()
      .map((name) => path.join(cacheDir, name))
      .find((file) => fs.existsSync(file) && fs.statSync(file).isFile());
    if (cached) return cached;
  }

  const probe = spawnSync('mongod', ['--version'], { stdio: 'ignore', shell: false });
  if (probe.status === 0) return 'mongod';

  return null;
}

function portOpen(host, port, timeoutMs = 700) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (open) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function logTail(lines = 8) {
  try {
    return fs.readFileSync(logFile, 'utf8').trim().split(/\r?\n/).slice(-lines).join('\n');
  } catch {
    return '';
  }
}

async function main() {
  const target = parseLocalTarget(uri);
  const production = process.env.NODE_ENV === 'production';

  if (!target) {
    if (!ensureOnly) {
      console.log('MONGODB_URI points at a remote database; no local MongoDB is needed.');
    }
    return 0;
  }

  const { host, port } = target;

  if (production) {
    // On Render and other hosts the database is remote; never start a local mongod.
    if (ensureOnly) return 0;
  }

  if (await portOpen(host, port)) {
    if (ensureOnly) {
      console.log(`MongoDB is already running on ${host}:${port}.`);
    } else {
      console.log(`MongoDB is already running on ${host}:${port} — nothing to start.`);
    }
    return 0;
  }

  const binary = findMongod();
  if (!binary) {
    const message =
      'No local MongoDB found. Install MongoDB Community Edition, or run `npm test --workspace server`\n' +
      'once so mongodb-memory-server downloads a mongod binary, or set MONGOD_BIN to its path.';
    if (ensureOnly) {
      console.warn(`Warning: ${message}`);
      return 0;
    }
    console.error(message);
    return 1;
  }

  fs.mkdirSync(dbDir, { recursive: true });
  const args = [
    '--dbpath',
    dbDir,
    '--port',
    String(port),
    '--bind_ip',
    '127.0.0.1',
    '--logpath',
    logFile,
    '--logappend',
  ];

  if (ensureOnly) {
    const child = spawn(binary, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();

    const deadline = Date.now() + 20_000;
    while (Date.now() < deadline) {
      if (await portOpen(host, port)) {
        console.log(`Started local MongoDB (pid ${child.pid}) on mongodb://${host}:${port}`);
        return 0;
      }
      await sleep(250);
    }

    console.error('MongoDB did not start within 20 seconds.');
    const tail = logTail();
    if (tail) console.error(tail);
    return 1;
  }

  console.log(`Starting local MongoDB on mongodb://${host}:${port}`);
  console.log(`Data: ${dbDir}`);
  console.log(`Log:  ${logFile}`);
  console.log('Press Ctrl+C to stop.');

  const child = spawn(binary, args, { stdio: 'inherit' });
  const forward = (signal) => {
    if (!child.killed) child.kill(signal);
  };
  process.on('SIGINT', () => forward('SIGINT'));
  process.on('SIGTERM', () => forward('SIGTERM'));

  return await new Promise((resolve) => {
    child.once('error', (error) => {
      console.error(`Failed to start mongod: ${error.message}`);
      resolve(1);
    });
    child.once('exit', (code) => {
      if (code && code !== 0) {
        const tail = logTail();
        if (tail) console.error(tail);
      }
      resolve(code ?? 0);
    });
  });
}

main().then(
  (code) => process.exit(code),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
