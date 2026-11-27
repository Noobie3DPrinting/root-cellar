// Root Cellar Work Hours: small self-hosted server (no dependencies). Data lives in DATA_DIR.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || '/data';
const DB = path.join(DATA_DIR, 'work-hours.json');
const BACKUPS = path.join(DATA_DIR, 'backups');
const PUB = path.join(__dirname, 'public');
const AUTH = path.join(DATA_DIR, 'auth.json');

// Password is set from inside the app (Settings -> Password) and stored here only as a salted scrypt hash.
// Forgot it? Delete auth.json in the data folder and the app opens without a password again.
function auth() { try { const a = JSON.parse(fs.readFileSync(AUTH, 'utf8')); return a && a.hash ? a : null; } catch { return null; } }
function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 64).toString('hex'); }
function checkPw(pw) { const a = auth(); if (!a) return true; const h = Buffer.from(hashPw(pw, a.salt), 'hex'), g = Buffer.from(a.hash, 'hex'); return h.length === g.length && crypto.timingSafeEqual(h, g); }
function setPw(pw) {
  if (!pw) { try { fs.unlinkSync(AUTH); } catch {} return null; }
  const salt = crypto.randomBytes(16).toString('hex');
  const a = { salt, hash: hashPw(pw, salt), token: crypto.randomBytes(32).toString('hex') };   // new token signs every other device out
  fs.writeFileSync(AUTH, JSON.stringify(a), { mode: 0o600 });
  return a;
}
const cookie = t => `wh=${t}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000`;
let fails = 0, lockedUntil = 0;

fs.mkdirSync(BACKUPS, { recursive: true });

function load() {
  try { return JSON.parse(fs.readFileSync(DB, 'utf8')); }
  catch { return { settings: null, entries: {}, actuals: {}, updated: 0 }; }
}
function save(doc) {
  doc.updated = Date.now();
  const tmp = DB + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(doc, null, 1));
  fs.renameSync(tmp, DB);
  // one backup per day, keep 60
  const day = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(path.join(BACKUPS, `work-hours-${day}.json`), JSON.stringify(doc));
  const files = fs.readdirSync(BACKUPS).filter(f => f.endsWith('.json')).sort();
  while (files.length > 60) fs.unlinkSync(path.join(BACKUPS, files.shift()));
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };

function authed(req) {
  const a = auth(); if (!a) return true;
  const c = (req.headers.cookie || '').split(';').map(s => s.trim()).find(s => s.startsWith('wh='));
  return !!c && c.slice(3) === a.token;
}

function body(req) {
  return new Promise((res, rej) => {
    let b = ''; req.on('data', d => { b += d; if (b.length > 5e6) req.destroy(); });
    req.on('end', () => res(b)); req.on('error', rej);
  });
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, obj, type = 'application/json') => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' }); res.end(typeof obj === 'string' ? obj : JSON.stringify(obj)); };
  try {
    if (url.pathname === '/healthz') return send(200, { ok: true });
    if (url.pathname === '/api/login' && req.method === 'POST') {
      if (Date.now() < lockedUntil) return send(429, { error: 'Too many tries. Wait a minute.' });
      const { password } = JSON.parse(await body(req) || '{}');
      const a = auth();
      if (!a || checkPw(password)) {
        fails = 0;
        res.writeHead(200, { 'Set-Cookie': cookie(a ? a.token : ''), 'Content-Type': 'application/json' });
        return res.end('{"ok":true}');
      }
      if (++fails >= 8) { fails = 0; lockedUntil = Date.now() + 60000; }
      return send(401, { error: 'wrong password' });
    }
    if (url.pathname === '/api/auth' && req.method === 'GET') return send(200, { hasPassword: !!auth(), authed: authed(req) });
    if (url.pathname.startsWith('/api/')) {
      if (url.pathname === '/api/health') return send(200, { ok: true });
      if (!authed(req)) return send(401, { error: 'login' });
      if (url.pathname === '/api/data' && req.method === 'GET') return send(200, load());
      if (url.pathname === '/api/data' && req.method === 'PUT') {
        const doc = JSON.parse(await body(req));
        if (!doc || typeof doc.entries !== 'object') return send(400, { error: 'bad data' });
        save({ settings: doc.settings, entries: doc.entries, actuals: doc.actuals || {} });
        return send(200, { ok: true, updated: Date.now() });
      }
      if (url.pathname === '/api/password' && req.method === 'POST') {
        // set, change or remove the password (must already be signed in; current password required if one is set)
        const { current, password } = JSON.parse(await body(req) || '{}');
        if (auth() && !checkPw(current)) return send(403, { error: 'Current password is wrong' });
        if (password && String(password).length < 6) return send(400, { error: 'Use at least 6 characters' });
        const a = setPw(password ? String(password) : '');
        res.writeHead(200, { 'Set-Cookie': cookie(a ? a.token : ''), 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ok: true, hasPassword: !!a }));
      }
      if (url.pathname === '/api/health') return send(200, { ok: true });
      return send(404, { error: 'not found' });
    }
    let p = path.normalize(decodeURIComponent(url.pathname)).replace(/^([/\\])+/, '');
    if (!p) p = 'index.html';
    const file = path.join(PUB, p);
    if (!file.startsWith(PUB)) return send(403, 'no', 'text/plain');
    fs.readFile(file, (err, data) => {
      if (err) return fs.readFile(path.join(PUB, 'index.html'), (e2, d2) => send(200, d2.toString(), TYPES['.html']));
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': p === 'sw.js' ? 'no-cache' : 'no-cache' });
      res.end(data);
    });
  } catch (e) { send(500, { error: String(e.message || e) }); }
}).listen(PORT, () => console.log('Root Cellar Work Hours v1.1.0 listening on ' + PORT));
