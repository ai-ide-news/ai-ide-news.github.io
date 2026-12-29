import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { DatabaseSync } from 'node:sqlite';
import worker, { LIMITS, networkOf, validKey } from '../ratings/src/index.js';

const SCHEMA = readFileSync(new URL('../ratings/migrations/0001_init.sql', import.meta.url), 'utf8');
const ORIGIN = 'https://aiticker.site';
const KEYS = ['tool:cursor', 'tool:zed', 'tool:cline', 'model:openai/gpt', 'repo:owner/name'];

// The part of D1 the Worker uses, on node:sqlite.
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    execute: () => ({ results: db.prepare(sql).all(...args).map((r) => ({ ...r })) }),
    async first() { return this.execute().results[0] ?? null; },
    async all() { return this.execute(); },
    async run() { return this.execute(); },
  });
  return {
    raw: db,
    prepare: (sql) => statement(sql),
    async batch(list) {
      db.exec('BEGIN');
      try {
        const out = list.map((s) => s.execute());
        db.exec('COMMIT');
        return out;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}

// Each environment gets its own list URL, so the Worker's in-memory key cache starts empty.
let site = 0;
const lists = new Map();
globalThis.fetch = async (url) => {
  const list = lists.get(String(url));
  if (!list || list.down) throw new TypeError('fetch failed');
  list.hits += 1;
  return new Response(JSON.stringify({ keys: list.keys }));
};
function setup(extra = {}) {
  const url = `https://site${site += 1}.test/rate-keys.json`;
  const list = { keys: [...KEYS], hits: 0, down: false };
  lists.set(url, list);
  const env = { DB: fakeD1(), KEYS_URL: url, IP_SALT: 'test-salt', ALLOWED_ORIGINS: `${ORIGIN},https://www.aiticker.site`, ...extra };
  return { env, list };
}

const voter = (n = 1) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
async function call(env, method, path, { body, origin = ORIGIN, ip = '203.0.113.7', headers = {}, raw } = {}) {
  const waits = [];
  const res = await worker.fetch(new Request(`https://ratings.test${path}`, {
    method,
    headers: { ...(origin && { origin }), 'cf-connecting-ip': ip, ...((body || raw) && { 'content-type': 'application/json' }), ...headers },
    body: raw ?? (body && JSON.stringify(body)),
  }), env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits);
  return { status: res.status, headers: res.headers, body: res.status === 204 ? null : await res.json() };
}
const put = (env, key, stars, who = 1, opts) => call(env, 'PUT', '/ratings', { body: { key, stars, voter: voter(who) }, ...opts });
const del = (env, key, who = 1, opts) => call(env, 'DELETE', '/ratings', { body: { key, voter: voter(who) }, ...opts });
const get = (env, keys) => call(env, 'GET', `/ratings?keys=${keys.map(encodeURIComponent).join(',')}`);

test('create, update and delete keep the totals right', async () => {
  const { env } = setup();
  assert.deepEqual((await put(env, 'tool:cursor', 5)).body, { key: 'tool:cursor', avg: 5, count: 1, mine: 5 });
  assert.deepEqual((await put(env, 'tool:cursor', 2, 2)).body, { key: 'tool:cursor', avg: 3.5, count: 2, mine: 2 });
  assert.deepEqual((await put(env, 'tool:cursor', 3)).body, { key: 'tool:cursor', avg: 2.5, count: 2, mine: 3 });
  assert.deepEqual((await put(env, 'tool:cursor', 3)).body, { key: 'tool:cursor', avg: 2.5, count: 2, mine: 3 });
  await put(env, 'model:openai/gpt', 4);
  assert.deepEqual((await get(env, ['tool:cursor', 'model:openai/gpt', 'tool:zed', 'BAD KEY'])).body, {
    ratings: { 'tool:cursor': { avg: 2.5, count: 2 }, 'model:openai/gpt': { avg: 4, count: 1 } },
  });
  assert.deepEqual((await del(env, 'tool:cursor')).body, { key: 'tool:cursor', avg: 2, count: 1, mine: null });
  assert.deepEqual((await del(env, 'tool:cursor')).body, { key: 'tool:cursor', avg: 2, count: 1, mine: null });
  assert.equal((await del(env, 'tool:cursor', 2)).body.count, 0);
  assert.deepEqual((await get(env, ['tool:cursor'])).body, { ratings: {} });
  const totals = env.DB.raw.prepare('SELECT key, count, sum FROM totals ORDER BY key').all();
  const counted = env.DB.raw.prepare('SELECT key, COUNT(*) count, SUM(stars) sum FROM votes GROUP BY key ORDER BY key').all();
  assert.deepEqual(totals, counted);
});

test('concurrent writes stay consistent', async () => {
  const { env } = setup();
  await Promise.all(Array.from({ length: 30 }, (_, i) => put(env, 'tool:zed', (i % 5) + 1, i % 8, { ip: `198.51.100.${i % 8}` })));
  const t = env.DB.raw.prepare('SELECT count, sum FROM totals').get();
  const v = env.DB.raw.prepare('SELECT COUNT(*) count, SUM(stars) sum FROM votes').get();
  assert.deepEqual({ ...t }, { ...v });
  assert.equal(t.count, 8);
});

test('invalid stars, keys, voters and bodies are refused', async () => {
  const { env } = setup();
  for (const stars of [0, 6, 2.5, '5', null, undefined]) assert.equal((await put(env, 'tool:cursor', stars)).status, 400, `stars ${stars}`);
  for (const key of ['', 'cursor', 'app:x', 'tool:', 'tool:Cursor', 'tool:a b', 'tool:a,b', `tool:${'a'.repeat(200)}`, 5]) {
    assert.equal((await put(env, key, 4)).status, 400, `key ${key}`);
  }
  for (const v of ['abc', '', 7, undefined]) assert.equal((await call(env, 'PUT', '/ratings', { body: { key: 'tool:cursor', stars: 4, voter: v } })).status, 400);
  assert.equal((await call(env, 'PUT', '/ratings', { raw: '{nope' })).status, 400);
  assert.equal((await call(env, 'PUT', '/ratings', { raw: '[]' })).status, 400);
  assert.equal((await call(env, 'PUT', '/ratings', { raw: JSON.stringify({ pad: 'x'.repeat(LIMITS.bodyBytes) }) })).status, 413);
  assert.equal((await put(env, 'tool:cursor', 4, 1, { headers: { 'content-type': 'text/plain' } })).status, 415);
  assert.equal((await get(env, Array.from({ length: 101 }, (_, i) => `tool:${i}`))).status, 400);
  assert.equal((await get(env, Array.from({ length: 100 }, (_, i) => `tool:${i}`))).status, 200);
  assert.equal((await call(env, 'POST', '/ratings')).status, 405);
  assert.equal((await call(env, 'GET', '/nope')).status, 404);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM votes').get().n, 0);
  assert.ok(validKey('mcp:io.github.owner/server'));
  assert.ok(validKey('skill:@scope/name+x'));
});

test('unknown keys are refused; newly published ones are picked up', async (t) => {
  const { env, list } = setup();
  const res = await put(env, 'tool:nope', 4);
  assert.equal(res.status, 400);
  assert.match(res.body.error, /unknown key/);
  list.keys.push('tool:new');
  assert.equal((await put(env, 'tool:new', 4)).status, 400, 'list is only a moment old');
  const later = Date.now() + 6 * 60e3;
  t.mock.method(Date, 'now', () => later);
  assert.equal((await put(env, 'tool:new', 4)).status, 200);
  assert.equal(list.hits, 2);
});

test('key list down: rated items stay open, the rest fail closed with 503', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { env, list } = setup();
  list.down = true;
  const res = await put(env, 'tool:cursor', 4);
  assert.equal(res.status, 503);
  assert.match(res.body.error, /try again later/);
  env.DB.raw.exec(`INSERT INTO votes VALUES ('tool:zed', '${voter(9)}', 5, 'x', 0)`);
  assert.equal((await put(env, 'tool:zed', 3)).status, 200);
  assert.equal((await del(env, 'tool:zed')).status, 200);
});

test('an expired list still allows its own keys when a reload fails', async (t) => {
  t.mock.method(console, 'error', () => {});
  const { env, list } = setup();
  assert.equal((await put(env, 'tool:cursor', 4)).status, 200);
  list.down = true;
  const later = Date.now() + 2 * 3600e3;
  t.mock.method(Date, 'now', () => later);
  assert.equal((await put(env, 'tool:zed', 4)).status, 200);
  assert.equal((await put(env, 'tool:brand-new', 4)).status, 503);
});

test('writes need an allowed origin; localhost only with the dev var', async () => {
  const { env } = setup();
  for (const origin of ['https://evil.example', 'http://localhost:4173', 'https://aiticker.site.evil.example', 'null', '']) {
    const res = await put(env, 'tool:cursor', 4, 1, { origin });
    assert.equal(res.status, 403, origin);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
    assert.equal((await del(env, 'tool:cursor', 1, { origin })).status, 403);
  }
  const dev = setup({ ALLOW_LOCALHOST: '1' });
  assert.equal((await put(dev.env, 'tool:cursor', 4, 1, { origin: 'http://localhost:4173' })).status, 200);
  assert.equal((await put(dev.env, 'tool:cursor', 4, 1, { origin: 'http://localhost.evil.example' })).status, 403);
  const ok = await put(env, 'tool:cursor', 4);
  assert.equal(ok.headers.get('access-control-allow-origin'), ORIGIN);
  assert.equal(ok.headers.get('vary'), 'origin');
});

test('preflight allows PUT and DELETE with JSON', async () => {
  const { env } = setup();
  const res = await call(env, 'OPTIONS', '/ratings');
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), ORIGIN);
  assert.match(res.headers.get('access-control-allow-methods'), /PUT, DELETE/);
  assert.equal(res.headers.get('access-control-allow-headers'), 'content-type');
  assert.equal((await call(env, 'OPTIONS', '/ratings', { origin: 'https://evil.example' })).status, 403);
});

test('writes per hour are limited per network, and old rows are purged', async (t) => {
  const start = Date.now();
  let now = start;
  t.mock.method(Date, 'now', () => now);
  const { env } = setup();
  for (let i = 0; i < LIMITS.writesPerHour; i += 1) assert.equal((await put(env, 'tool:cursor', (i % 5) + 1)).status, 200);
  const res = await put(env, 'tool:cursor', 1);
  assert.equal(res.status, 429);
  assert.ok(Number(res.headers.get('retry-after')) > 0);
  assert.equal((await del(env, 'tool:cursor')).status, 429);
  assert.equal((await put(env, 'tool:cursor', 1, 2, { ip: '198.51.100.1' })).status, 200);
  now = start + 3600e3;
  assert.equal((await put(env, 'tool:cursor', 1)).status, 200);
  now = start + 30 * 3600e3;
  await worker.scheduled({}, env);
  assert.equal(env.DB.raw.prepare('SELECT COUNT(*) n FROM write_log').get().n, 0);
});

test('distinct voters per item from one network are capped', async () => {
  const { env } = setup();
  for (let i = 1; i <= LIMITS.votersPerKey; i += 1) assert.equal((await put(env, 'tool:cursor', 5, i)).status, 200);
  const res = await put(env, 'tool:cursor', 5, 99);
  assert.equal(res.status, 429);
  assert.match(res.body.error, /network/);
  assert.equal((await put(env, 'tool:cursor', 1, 1)).body.count, LIMITS.votersPerKey, 'changing a vote still works');
  assert.equal((await put(env, 'tool:zed', 5, 99)).status, 200, 'other items are unaffected');
  assert.equal((await put(env, 'tool:cursor', 5, 99, { ip: '198.51.100.1' })).status, 200, 'other networks are unaffected');
});

test('writes are refused without IP_SALT, and raw IPs are never stored', async () => {
  const bare = setup({ IP_SALT: '' });
  assert.equal((await put(bare.env, 'tool:cursor', 4)).status, 503);
  assert.equal((await del(bare.env, 'tool:cursor')).status, 503);
  const { env } = setup();
  await put(env, 'tool:cursor', 4, 1, { ip: '203.0.113.99' });
  await put(env, 'tool:zed', 4, 1, { ip: '2001:db8:1:2:aaaa::1' });
  const rows = ['votes', 'totals', 'write_log'].flatMap((name) => env.DB.raw.prepare(`SELECT * FROM ${name}`).all());
  assert.doesNotMatch(JSON.stringify(rows), /203\.0\.113|2001:db8/);
  assert.match(env.DB.raw.prepare('SELECT net FROM votes LIMIT 1').get().net, /^[0-9a-f]{64}$/);
});

test('an IPv6 /64 counts as one network', () => {
  assert.equal(networkOf('2001:db8:1:2:aaaa::1'), networkOf('2001:0db8:0001:0002:ffff:1:2:3'));
  assert.notEqual(networkOf('2001:db8:1:2::1'), networkOf('2001:db8:1:3::1'));
  assert.equal(networkOf('2001:db8::1'), '2001:db8:0:0::/64');
  assert.equal(networkOf('::ffff:203.0.113.7'), '203.0.113.7');
});

test('/top ranks by a Bayesian average and filters by type', async () => {
  const { env } = setup();
  await put(env, 'tool:zed', 5);
  for (let i = 1; i <= 10; i += 1) await put(env, 'tool:cursor', i <= 8 ? 5 : 4, i);
  await put(env, 'tool:cline', 1);
  await put(env, 'repo:owner/name', 4);
  const tools = (await call(env, 'GET', '/top?type=tool')).body.items;
  assert.deepEqual(tools.map((i) => i.key), ['tool:cursor', 'tool:zed', 'tool:cline']);
  assert.deepEqual(tools[0], { key: 'tool:cursor', avg: 4.8, count: 10 });
  assert.equal((await call(env, 'GET', '/top')).body.items.length, 4);
  assert.equal((await call(env, 'GET', '/top?limit=1')).body.items.length, 1);
  assert.equal((await call(env, 'GET', '/top?type=nope')).status, 400);
});

// ── client (src/ratings.js) ──────────────────────────────
function helpers() {
  const window = {};
  const document = { documentElement: { dataset: { ratings: 'https://ratings.test' } }, querySelectorAll: () => [], addEventListener() {} };
  const context = createContext({ window, document, localStorage: { setItem() {}, removeItem() {}, getItem: () => null } });
  runInContext(readFileSync(new URL('../src/ratings.js', import.meta.url), 'utf8'), context);
  return window.aitickerRatings.helpers;
}
const plain = (v) => JSON.parse(JSON.stringify(v)); // out of the vm's realm

test('client: does nothing without an API base', () => {
  const window = {};
  const document = { documentElement: { dataset: {} } };
  runInContext(readFileSync(new URL('../src/ratings.js', import.meta.url), 'utf8'), createContext({ window, document }));
  assert.equal(window.aitickerRatings, undefined);
});

test('client: summary, badge and star text', () => {
  const { summary, miniText, filled } = helpers();
  assert.equal(summary({ avg: 4.3, count: 12 }, 0), '4.3 from 12 ratings');
  assert.equal(summary({ avg: 4, count: 1 }, 0), '1 rating');
  assert.equal(summary({ avg: 0, count: 0 }, 0), 'No ratings yet. Be the first.');
  assert.equal(summary({ avg: 4, count: 2 }, 4), '4.0 from 2 ratings · You rated it 4');
  assert.equal(summary(undefined, 4), 'You rated it 4');
  assert.equal(miniText({ avg: 4.33, count: 12 }), '★ 4.3 (12)');
  assert.equal(miniText({ avg: 0, count: 0 }), '');
  assert.equal(filled({ avg: 3.5, count: 2 }, 0), 4);
  assert.equal(filled({ avg: 3.5, count: 2 }, 1), 1);
  assert.equal(filled(undefined, 0), 0);
});

test('client: optimistic totals and batching', () => {
  const { optimistic, chunks } = helpers();
  assert.deepEqual(plain(optimistic({ avg: 0, count: 0 }, 0, 4)), { avg: 4, count: 1 });
  assert.deepEqual(plain(optimistic({ avg: 5, count: 1 }, 0, 3)), { avg: 4, count: 2 });
  assert.deepEqual(plain(optimistic({ avg: 4, count: 2 }, 5, 3)), { avg: 3, count: 2 });
  assert.deepEqual(plain(optimistic({ avg: 4, count: 2 }, 5, 0)), { avg: 3, count: 1 });
  assert.deepEqual(plain(optimistic({ avg: 5, count: 1 }, 5, 0)), { avg: 0, count: 0 });
  assert.deepEqual(plain(chunks(Array.from({ length: 250 }, (_, i) => i)).map((c) => c.length)), [100, 100, 50]);
});
