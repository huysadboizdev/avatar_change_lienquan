import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
import { openStats, pollTelegram } from './stats.mjs';

const envFile = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
const stats = openStats(process.env.STATS_DB_PATH || fileURLToPath(new URL('../data/stats.sqlite', import.meta.url)));

const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || '127.0.0.1';
const assets = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/gioi-thieu', ['demo.html', 'text/html; charset=utf-8']],
  ['/demo.js', ['demo.js', 'text/javascript']],
  ['/check-image.js', ['check-image.js', 'text/javascript']],
  ['/coffee-qr.png', ['coffee-qr.png', 'image/png']],
  ['/style.css', ['style.css', 'text/css']],
  ['/app.js', ['app.js', 'text/javascript']],
].map(([path, [file, type]]) => [path, [readFileSync(new URL(file, import.meta.url)), type]]));
const executable = 'avatar-web-worker' + (process.platform === 'win32' ? '.exe' : '');
const workerPath = ['release', 'debug']
  .map(mode => fileURLToPath(new URL('../target/' + mode + '/' + executable, import.meta.url)))
  .find(existsSync);
const sessions = new Map();
const accountSalt = randomBytes(32);
const pendingAccounts = new Set();
const cooldowns = new Map();
const cooldownSeconds = Number(process.env.AVATAR_COOLDOWN_SECONDS || 60);
if (!Number.isInteger(cooldownSeconds) || cooldownSeconds < 1 || cooldownSeconds > 86400)
  throw new Error('AVATAR_COOLDOWN_SECONDS phải là số nguyên từ 1 đến 86400.');
let active = 0;
const maxImage = 32 * 1024 * 1024;

function fail(status, code) {
  return Object.assign(new Error(code), { status, code });
}

async function body(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw fail(413, 'image_too_large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function openWorker(accountKey) {
  const workerEnv = { ...process.env };
  delete workerEnv.TELEGRAM_BOT_TOKEN;
  const child = spawn(workerPath, [], { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true, env: workerEnv });
  pendingAccounts.add(accountKey);
  const session = { child, accountKey, lines: createInterface({input: child.stdout})[Symbol.asyncIterator](),
    token: randomBytes(32).toString('hex'), timer: null, busy: false };
  child.on('error', () => child.stdout.destroy());
  child.stdin.on('error', () => child.kill());
  child.once('close', () => {
    pendingAccounts.delete(accountKey);
    sessions.delete(session.token);
    clearTimeout(session.timer);
    active--;
  });
  return session;
}

function expire(session, delay) {
  clearTimeout(session.timer);
  session.timer = setTimeout(() => session.child.kill(), delay);
}

async function step(session, input, res) {
  session.busy = true;
  expire(session, 90_000);
  const stop = () => session.child.kill();
  res.once('close', stop);
  try {
    session.child.stdin.write(JSON.stringify(input) + '\n');
    const line = await session.lines.next();
    if (line.done) throw fail(502, 'network_error');
    const result = JSON.parse(line.value);
    if (result.ok === true && result.code === 'done') {
      stats.count('successes');
      const until = Date.now() + cooldownSeconds * 1000;
      const key = session.accountKey;
      cooldowns.set(key, until);
      setTimeout(() => {
        if (cooldowns.get(key) === until) cooldowns.delete(key);
      }, cooldownSeconds * 1000).unref();
      result.retryAfter = cooldownSeconds;
    }
    if (result.code === 'captcha_required') {
      sessions.set(session.token, session);
      result.session = session.token;
      expire(session, 180_000);
    } else {
      sessions.delete(session.token);
      session.child.stdin.end();
    }
    return result;
  } catch (error) {
    stop();
    throw error;
  } finally {
    session.busy = false;
    res.off('close', stop);
  }
}

async function api(req, res) {
  if (req.headers['x-avatar-request'] !== '1') throw fail(403, 'invalid_argument');
  if (req.url === '/api/change') {
    if (active >= 4) throw fail(429, 'busy');
    active++;
    let worker;
    try {
      const bytes = await body(req, maxImage + 16384);
      const form = await new Response(bytes, {headers: {'content-type': req.headers['content-type'] || ''}})
        .formData().catch(() => { throw fail(400, 'invalid_argument'); });
      const account = form.get('account'), password = form.get('password'), image = form.get('image');
      if (form.get('consent') !== 'v4') throw fail(400, 'terms_required');
      if (typeof account !== 'string' || !account.trim() || account.length > 256 ||
          typeof password !== 'string' || !password || password.length > 1024 ||
          !(image instanceof Blob) || !image.size) throw fail(400, 'invalid_argument');
      if (image.size > maxImage) throw fail(413, 'image_too_large');
      if (!workerPath) throw fail(503, 'worker_missing');
      const encoded = Buffer.from(await image.arrayBuffer()).toString('base64');
      const key = createHmac('sha256', accountSalt).update(account.trim().toLowerCase()).digest('hex');
      const remaining = Math.ceil(((cooldowns.get(key) || 0) - Date.now()) / 1000);
      if (remaining > 0) {
        res.setHeader('Retry-After', String(remaining));
        throw fail(429, 'account_cooldown');
      }
      if (pendingAccounts.has(key)) throw fail(409, 'account_pending');
      worker = openWorker(key);
      stats.count('attempts');
      return await step(worker, {account: account.trim(), password, image: encoded}, res);
    } finally {
      if (!worker) active--;
    }
  }
  if (!['/api/captcha', '/api/cancel'].includes(req.url)) throw fail(404, 'invalid_argument');
  let input;
  try { input = JSON.parse((await body(req, 4096)).toString()); }
  catch { throw fail(400, 'invalid_argument'); }
  const session = sessions.get(input?.session);
  if (!session) throw fail(410, 'invalid_state');
  if (session.busy) throw fail(409, 'busy');
  if (req.url === '/api/cancel') {
    sessions.delete(session.token);
    const closed = once(session.child, 'close');
    session.child.kill();
    await closed;
    return {ok: true, code: 'cancelled'};
  }
  if (typeof input.answer !== 'string' || !input.answer.trim() || input.answer.length > 128)
    throw fail(400, 'invalid_argument');
  return step(session, input.answer.trim(), res);
}

const server = http.createServer({ requestTimeout: 60_000 }, async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
  const path = req.url.split('?')[0];
  const asset = assets.get(path);
  if (req.method === 'GET' && asset) {
    if (path === '/' || path === '/gioi-thieu') {
      res.once('finish', () => stats.count(path === '/' ? 'home' : 'demo'));
    }
    res.writeHead(200, {'Content-Type': asset[1]}).end(asset[0]);
    return;
  }
  res.setHeader('Content-Type', 'application/json');
  try {
    if (req.method !== 'POST') throw fail(404, 'invalid_argument');
    res.end(JSON.stringify(await api(req, res)));
  } catch (error) {
    res.statusCode = error.status || 500;
    res.end(JSON.stringify({ok:false, code:error.status ? error.code : 'internal_error'}));
  }
});
server.listen(port, host);
await once(server, 'listening');
console.log('Avatar Studio — http://' + host + ':' + server.address().port);
if (!workerPath) console.warn('Build the Rust worker to enable avatar changes.');
const token = process.env.TELEGRAM_BOT_TOKEN;
const adminId = process.env.TELEGRAM_ADMIN_ID;
if (token && /^\d+$/.test(adminId || '')) void pollTelegram(token, adminId, stats);
else if (token || adminId) console.warn('Telegram chưa bật. Kiểm tra token và ID Telegram dạng số trong .env.');
