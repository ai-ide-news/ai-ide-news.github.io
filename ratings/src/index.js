// Star ratings for the site (src/ratings.js). No accounts: a voter is a random UUID kept in the
// visitor's browser. Storage is D1; per-item totals are kept by triggers (migrations/0001_init.sql).
//   GET    /ratings?keys=a,b,c          →  { ratings: { key: { avg, count } } }   (unrated keys omitted)
//   GET    /top?type=&limit=            →  { items: [{ key, avg, count }] }       (Bayesian ranking)
//   PUT    /ratings  { key, stars, voter }  →  { key, avg, count, mine }
//   DELETE /ratings  { key, voter }         →  { key, avg, count, mine: null }
// Errors are { error }. Raw IP addresses are never stored.

export const LIMITS = {
  writesPerHour: 60, // per network: enough for a household or office rating many things
  votersPerKey: 10, // distinct voters per item from one network
  keysPerRead: 100,
  bodyBytes: 1024,
  keyLength: 200,
};
const KEYS_TTL = 3600e3; // how long the published key list is trusted
const KEYS_RECHECK = 300e3; // an unknown key may reload a list older than this (newly published items)
const KEYS_RETRY = 60e3; // wait after a failed load
const PRIOR_WEIGHT = 5; // /top: every item starts with this many imaginary votes...
const PRIOR_MEAN = 3; // ...of this many stars

// Lowercase; no commas or spaces, so keys can be joined with "," in a query string.
const KEY_RE = /^(model|tool|repo|skill|mcp|registry|company):[a-z0-9@][a-z0-9._~+@:/-]*$/;
const TYPES = ['model', 'tool', 'repo', 'skill', 'mcp', 'registry', 'company'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const validKey = (k) => typeof k === 'string' && k.length <= LIMITS.keyLength && KEY_RE.test(k);

class HttpError extends Error {
  constructor(status, message, headers) { super(message); this.status = status; this.headers = headers; }
}

export default {
  async fetch(req, env, ctx) {
    const origin = req.headers.get('origin') || '';
    const allowed = (env.ALLOWED_ORIGINS || 'https://aiticker.site').split(',').map((s) => s.trim()).filter(Boolean);
    const local = ['1', 'true'].includes(String(env.ALLOW_LOCALHOST)) && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin);
    const okOrigin = allowed.includes(origin) || local;
    const cors = { vary: 'origin', ...(okOrigin && { 'access-control-allow-origin': origin }) };

    try {
      const url = new URL(req.url);
      if (url.pathname !== '/ratings' && url.pathname !== '/top') throw new HttpError(404, 'Not found');
      if (req.method === 'OPTIONS') {
        if (!okOrigin) throw new HttpError(403, 'Origin not allowed');
        return new Response(null, {
          status: 204,
          headers: { ...cors, 'access-control-allow-methods': 'GET, PUT, DELETE, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' },
        });
      }
      if (req.method === 'GET') {
        const out = url.pathname === '/top' ? await top(url, env) : await read(url, env);
        return json(out, 200, { ...cors, 'cache-control': 'public, max-age=30' });
      }
      if (url.pathname !== '/ratings' || (req.method !== 'PUT' && req.method !== 'DELETE')) throw new HttpError(405, 'Method not allowed');
      if (!okOrigin) throw new HttpError(403, 'Origin not allowed');
      return json(await write(req, env, ctx), 200, { ...cors, 'cache-control': 'no-store' });
    } catch (e) {
      const known = e instanceof HttpError;
      if (!known) console.error(e);
      return json({ error: known ? e.message : 'Something went wrong. Please try again later.' }, known ? e.status : 500, { ...cors, ...(known && e.headers) });
    }
  },

  async scheduled(_event, env) {
    await purge(env);
  },
};

const json = (body, status, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...headers } });
const avg = (sum, count) => (count ? Math.round((sum / count) * 100) / 100 : 0);
const totalsFor = (env, key) => env.DB.prepare('SELECT count, sum FROM totals WHERE key = ?1').bind(key);

// ── reads ────────────────────────────────────────────────
async function read(url, env) {
  const asked = [...new Set((url.searchParams.get('keys') || '').split(',').filter(Boolean))];
  if (asked.length > LIMITS.keysPerRead) throw new HttpError(400, `Ask for at most ${LIMITS.keysPerRead} keys at a time.`);
  const keys = asked.filter(validKey); // one bad key must not break the rest of the batch
  const ratings = {};
  if (keys.length) {
    const marks = keys.map(() => '?').join(',');
    const { results } = await env.DB.prepare(`SELECT key, count, sum FROM totals WHERE count > 0 AND key IN (${marks})`).bind(...keys).all();
    for (const r of results) ratings[r.key] = { avg: avg(r.sum, r.count), count: r.count };
  }
  return { ratings };
}

async function top(url, env) {
  const type = url.searchParams.get('type') || '';
  if (type && !TYPES.includes(type)) throw new HttpError(400, `type must be one of ${TYPES.join(', ')}.`);
  const limit = Math.min(100, Math.max(1, Math.floor(Number(url.searchParams.get('limit')) || 10)));
  // ";" is the character after ":", so [type + ":", type + ";") is every key of that type.
  const [from, to] = type ? [`${type}:`, `${type};`] : ['', '\u007f'];
  const { results } = await env.DB.prepare(
    `SELECT key, count, sum FROM totals WHERE count > 0 AND key >= ?1 AND key < ?2
     ORDER BY (sum + ?3) * 1.0 / (count + ?4) DESC, count DESC, key LIMIT ?5`,
  ).bind(from, to, PRIOR_MEAN * PRIOR_WEIGHT, PRIOR_WEIGHT, limit).all();
  return { items: results.map((r) => ({ key: r.key, avg: avg(r.sum, r.count), count: r.count })) };
}

// ── writes ───────────────────────────────────────────────
async function write(req, env, ctx) {
  const removing = req.method === 'DELETE';
  const body = await readBody(req);
  const { key, stars } = body;
  if (!validKey(key)) throw new HttpError(400, 'That item can\'t be rated (bad key).');
  if (typeof body.voter !== 'string' || !UUID_RE.test(body.voter)) throw new HttpError(400, 'Bad voter id.');
  const voter = body.voter.toLowerCase();
  if (!removing && !(Number.isInteger(stars) && stars >= 1 && stars <= 5)) throw new HttpError(400, 'Stars must be a whole number from 1 to 5.');
  if (!env.IP_SALT) throw new HttpError(503, 'Ratings are read-only right now.');

  const net = await networkHash(req.headers.get('cf-connecting-ip') || 'unknown', env.IP_SALT);
  const now = Date.now();
  await countWrite(env, net, now);
  ctx.waitUntil(purge(env, now).catch((e) => console.error(e)));

  // Removing only ever touches the caller's own vote, so it works even for retired items.
  if (!removing) await assertKnown(env, key);

  // A batch is one transaction, so the totals returned always include this change.
  const change = removing
    ? env.DB.prepare('DELETE FROM votes WHERE key = ?1 AND voter = ?2').bind(key, voter)
    // The WHERE makes the per-network voter cap atomic. `net` keeps its first value on update.
    : env.DB.prepare(
      `INSERT INTO votes (key, voter, stars, net, updated_at)
       SELECT ?1, ?2, ?3, ?4, ?5
       WHERE EXISTS (SELECT 1 FROM votes WHERE key = ?1 AND voter = ?2)
          OR (SELECT COUNT(*) FROM votes WHERE key = ?1 AND net = ?4) < ?6
       ON CONFLICT (key, voter) DO UPDATE SET stars = excluded.stars, updated_at = excluded.updated_at`,
    ).bind(key, voter, stars, net, now, LIMITS.votersPerKey);
  const [, totals, mine] = await env.DB.batch([
    change,
    totalsFor(env, key),
    env.DB.prepare('SELECT stars FROM votes WHERE key = ?1 AND voter = ?2').bind(key, voter),
  ]);
  if (!removing && !mine.results[0]) throw new HttpError(429, 'Too many people on your network have already rated this.');
  const t = totals.results[0] || { count: 0, sum: 0 };
  return { key, avg: avg(t.sum, t.count), count: t.count, mine: mine.results[0]?.stars ?? null };
}

async function readBody(req) {
  if (!/^application\/json\b/i.test(req.headers.get('content-type') || '')) throw new HttpError(415, 'Send JSON.');
  const tooBig = () => new HttpError(413, 'Request is too large.');
  if (Number(req.headers.get('content-length')) > LIMITS.bodyBytes) throw tooBig();
  // Count while reading: content-length can be missing.
  let size = 0;
  let text = '';
  const decoder = new TextDecoder();
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > LIMITS.bodyBytes) { await reader.cancel(); throw tooBig(); }
    text += decoder.decode(value, { stream: true });
  }
  let body;
  try { body = JSON.parse(text + decoder.decode()); } catch { throw new HttpError(400, 'Bad JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new HttpError(400, 'Bad JSON.');
  return body;
}

// ── abuse limits ─────────────────────────────────────────
// IPv6 users can pick any address inside their /64, so that prefix is what counts as one network.
export function networkOf(ip) {
  if (!ip.includes(':') || ip.includes('.')) return ip.replace(/^::ffff:/i, '');
  const [head, tail] = ip.toLowerCase().split('::');
  const a = head ? head.split(':') : [];
  const b = tail ? tail.split(':') : [];
  const groups = tail === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill('0'), ...b];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

async function networkHash(ip, salt) {
  const enc = new TextEncoder();
  const hmac = await crypto.subtle.importKey('raw', enc.encode(salt), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', hmac, enc.encode(networkOf(ip)));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function countWrite(env, net, now) {
  const hour = Math.floor(now / 3600e3);
  const row = await env.DB.prepare(
    'INSERT INTO write_log (net, hour, writes) VALUES (?1, ?2, 1) ON CONFLICT (net, hour) DO UPDATE SET writes = writes + 1 RETURNING writes',
  ).bind(net, hour).first();
  if (row.writes > LIMITS.writesPerHour) {
    const wait = Math.ceil(((hour + 1) * 3600e3 - now) / 1000);
    throw new HttpError(429, 'Too many ratings from your network. Please try again in an hour.', { 'retry-after': String(wait) });
  }
}

const purge = (env, now = Date.now()) => env.DB.prepare('DELETE FROM write_log WHERE hour < ?1').bind(Math.floor(now / 3600e3) - 24).run();

// ── the published list of rateable keys ──────────────────
let list = { url: '', keys: null, loaded: 0, failed: 0 };

async function loadKeys(env, maxAge) {
  const url = env.KEYS_URL || '';
  if (list.url !== url) list = { url, keys: null, loaded: 0, failed: 0 };
  const now = Date.now();
  const fresh = list.keys && now - list.loaded < maxAge;
  if (!fresh && now - list.failed >= KEYS_RETRY) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const { keys } = await res.json();
      if (!Array.isArray(keys) || !keys.length) throw new Error('no keys in the list');
      list = { url, keys: new Set(keys), loaded: now, failed: 0 };
    } catch (e) {
      console.error(`Can't load ${url}: ${e.message}`);
      list.failed = now;
    }
  }
  // "current" is false when all we have is an expired list (or nothing).
  return { keys: list.keys, current: !!list.keys && Date.now() - list.loaded < KEYS_TTL };
}

async function assertKnown(env, key) {
  let { keys, current } = await loadKeys(env, KEYS_TTL);
  if (current && !keys.has(key)) ({ keys, current } = await loadKeys(env, KEYS_RECHECK));
  if (keys?.has(key)) return;
  if (current) throw new HttpError(400, 'That item can\'t be rated (unknown key).');
  // No usable list: only items that already have ratings stay open.
  if (await totalsFor(env, key).first()) return;
  throw new HttpError(503, 'New ratings can\'t be checked right now. Please try again later.', { 'retry-after': '60' });
}
