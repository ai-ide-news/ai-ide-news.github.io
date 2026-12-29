import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  repoFromUrl, itemKey, serializeSeen, loadSeen, saveSeen,
  isQualityRegistryServer, updateDaily,
} from '../scripts/daily.mjs';
import { suspiciousReasons } from '../scripts/daily.mjs';
import { classifyDailyRepo, searchDailyTools } from '../scripts/discover.mjs';
import { fetchEcosystem } from '../scripts/ecosystem.mjs';

const DAY = 86400e3;
const T0 = Date.parse('2026-12-10T06:00:00.000Z');

const ghRepo = (fullName, overrides = {}) => {
  const [owner, name] = fullName.split('/');
  return {
    id: fullName.toLowerCase(),
    name,
    owner,
    avatar: `https://avatars.githubusercontent.com/${owner}`,
    repo: fullName,
    url: `https://github.com/${fullName}`,
    homepage: null,
    description: `Useful AI coding skill tool for ${name} developers`,
    language: 'TypeScript',
    license: 'MIT',
    count: 150,
    forks: 12,
    createdAt: '2026-12-08T00:00:00Z',
    pushedAt: '2026-12-10T00:00:00Z',
    score: 150,
    ...overrides,
  };
};

const rawGhApi = (fullName, overrides = {}) => {
  const [login, name] = fullName.split('/');
  return {
    full_name: fullName,
    name,
    owner: { login, avatar_url: `https://avatars.githubusercontent.com/${login}` },
    html_url: `https://github.com/${fullName}`,
    homepage: null,
    description: `AI terminal CLI agent for ${name} workflows`,
    language: 'Rust',
    license: { spdx_id: 'MIT' },
    topics: ['ai-cli'],
    stargazers_count: 80,
    forks_count: 6,
    fork: false,
    archived: false,
    created_at: '2026-12-08T00:00:00Z',
    pushed_at: '2026-12-10T00:00:00Z',
    ...overrides,
  };
};

const CONTRACT_KEYS = [
  'key', 'type', 'id', 'name', 'owner', 'avatar', 'description', 'url',
  'homepage', 'repo', 'language', 'license', 'stars', 'createdAt', 'foundAt', 'source',
].sort();

test('itemKey and repoFromUrl normalize GitHub repos and non-repo catalog keys', () => {
  assert.equal(repoFromUrl('https://github.com/Acme/My-Tool.git'), 'Acme/My-Tool');
  assert.equal(repoFromUrl('https://github.com/Acme/My-Tool/tree/main/skills/a'), 'Acme/My-Tool');
  assert.equal(repoFromUrl('https://github.com/topics/ai'), null);
  assert.equal(itemKey({ repo: 'https://github.com/Acme/Tool', source: 'registry', name: 'com.acme/tool' }), 'repo:acme/tool');
  assert.equal(itemKey({ repo: null, source: 'claude-plugins', id: '@Acme/SkillA' }), 'skill:@acme/skilla');
  assert.equal(itemKey({ repo: null, source: 'smithery', id: 'Acme/Server' }), 'mcp:acme/server');
  assert.equal(itemKey({ repo: null, source: 'registry', name: 'com.Acme/Bridge' }), 'registry:com.acme/bridge');
});

test('serializeSeen writes compact sorted one-entry-per-line JSON', () => {
  const txt = serializeSeen({ 'repo:b/y': '2026-12-02T00:00:00.000Z', 'mcp:a': '2026-12-01T00:00:00.000Z' });
  const lines = txt.trim().split('\n');
  assert.equal(lines.length, 4);
  assert.equal(lines[1], '"mcp:a":"2026-12-01T00:00:00.000Z",');
  assert.equal(lines[2], '"repo:b/y":"2026-12-02T00:00:00.000Z"');
  assert.deepEqual(JSON.parse(txt), { 'mcp:a': '2026-12-01T00:00:00.000Z', 'repo:b/y': '2026-12-02T00:00:00.000Z' });
});

test('returning repo is never marked new again, and ecosystem firstSeen comes from ledger', async () => {
  const firstSeen = '2026-11-15T10:00:00.000Z';
  const seen = { 'repo:acme/returning-skill': firstSeen };
  const out = updateDaily({
    seen,
    ledgerHealthy: true,
    prevDaily: { updatedAt: null, days: [] },
    candidates: { skills: [ghRepo('Acme/Returning-Skill'), ghRepo('Acme/Brand-New-Skill')] },
    now: T0,
  });
  assert.equal(out.added, 1);
  assert.deepEqual(out.daily.days[0].items.map((i) => i.key), ['repo:acme/brand-new-skill']);
  assert.equal(out.seen['repo:acme/returning-skill'], firstSeen);
  assert.deepEqual(Object.keys(out.daily.days[0].items[0]).sort(), CONTRACT_KEYS);

  // Verify fetchEcosystem uses the ledger timestamp even when prev snapshot dropped the repo.
  const apiRepo = rawGhApi('Acme/Returning-Skill', { description: 'Agent skills for coding workflows', stargazers_count: 250, forks_count: 20 });
  const get = async (url) => {
    if (url.includes('/search/repositories')) return { items: url.includes('skill') ? [apiRepo] : [] };
    if (url.includes('/repos/')) return {};
    if (url.includes('registry.modelcontextprotocol.io')) return { servers: [], metadata: {} };
    if (url.includes('claude-plugins.dev')) return { skills: [] };
    if (url.includes('registry.smithery.ai')) return { servers: [], pagination: { totalPages: 1 } };
    return {};
  };
  const collector = { failed: new Set() };
  const eco = await fetchEcosystem({ get, ghHeaders: () => ({}), prev: { skills: [], mcp: [] }, now: T0, report: [], seen, collector, delayMs: 0 });
  const found = eco.skills.find((r) => r.id === 'acme/returning-skill');
  assert.ok(found);
  assert.equal(found.firstSeen, firstSeen);
  assert.ok(collector.skills.some((r) => r.id === 'acme/returning-skill'));
});

test('second run on the same day adds new items without duplicates and never drops existing ones', () => {
  const r1 = updateDaily({
    seen: { 'repo:base/item': '2026-12-01T00:00:00.000Z' },
    ledgerHealthy: true,
    prevDaily: { updatedAt: null, days: [] },
    candidates: { skills: [ghRepo('Acme/First', { count: 120, score: 120 })] },
    now: T0,
  });
  assert.equal(r1.added, 1);

  // Second run 3 hours later: Acme/First disappears from search, Acme/Second arrives with higher stars.
  const r2 = updateDaily({
    seen: r1.seen,
    ledgerHealthy: true,
    prevDaily: r1.daily,
    candidates: { skills: [ghRepo('Acme/First', { count: 120 }), ghRepo('Acme/Second', { count: 900, score: 900 })] },
    now: T0 + 3 * 3600e3,
  });
  assert.equal(r2.added, 1);
  assert.equal(r2.daily.days.length, 1);
  assert.deepEqual(r2.daily.days[0].items.map((i) => i.key).sort(), ['repo:acme/first', 'repo:acme/second']);
});

test('day rollover creates a new UTC day entry newest first', () => {
  const r1 = updateDaily({
    seen: {},
    ledgerHealthy: true,
    prevDaily: { updatedAt: null, days: [] },
    candidates: { cli: [ghRepo('Acme/Cli-Day1', { description: 'AI CLI for developers day one' })] },
    now: T0,
  });
  const r2 = updateDaily({
    seen: r1.seen,
    ledgerHealthy: true,
    prevDaily: r1.daily,
    candidates: {
      cli: [
        ghRepo('Acme/Cli-Day1', { description: 'AI CLI for developers day one' }),
        ghRepo('Acme/Cli-Day2', { description: 'AI CLI for developers day two' }),
      ],
    },
    now: T0 + DAY,
  });
  assert.deepEqual(r2.daily.days.map((d) => d.date), ['2026-12-11', '2026-12-10']);
  assert.deepEqual(r2.daily.days[0].items.map((i) => i.key), ['repo:acme/cli-day2']);
  assert.deepEqual(r2.daily.days[1].items.map((i) => i.key), ['repo:acme/cli-day1']);
});

test('source failure keeps previous data, reports warning, and never causes false new items on recovery', async () => {
  const prevEco = {
    skills: [ghRepo('Acme/Existing-Skill', { firstSeen: '2026-12-01T00:00:00.000Z' })],
    mcp: [ghRepo('Acme/Existing-Mcp', { firstSeen: '2026-12-01T00:00:00.000Z' })],
    registry: { fetchedAt: '2026-12-09T00:00:00.000Z', days: 1, total: 0, capped: false, servers: [] },
    skillsTop: [],
    mcpTop: [],
  };
  const seen = {
    'repo:acme/existing-skill': '2026-12-01T00:00:00.000Z',
    'repo:acme/existing-mcp': '2026-12-01T00:00:00.000Z',
  };
  const report = [];
  const collector = { failed: new Set() };
  const failingGet = async () => { throw new Error('503 upstream down'); };
  const out = await fetchEcosystem({ get: failingGet, ghHeaders: () => ({}), prev: prevEco, now: T0, report, seen, collector, delayMs: 0 });
  assert.deepEqual(out.skills, prevEco.skills);
  assert.deepEqual(out.mcp, prevEco.mcp);
  assert.ok(collector.failed.has('skills'));
  assert.ok(report.some((l) => l.startsWith('⚠ Agent Skills:')));

  // Daily update during failure preserves ledger entries; recovery run next day does NOT flag existing repos new.
  const duringFail = updateDaily({ seen, ledgerHealthy: true, prevDaily: { updatedAt: null, days: [] }, candidates: {}, now: T0 });
  assert.equal(duringFail.seen['repo:acme/existing-skill'], '2026-12-01T00:00:00.000Z');
  const afterRecover = updateDaily({
    seen: duringFail.seen,
    ledgerHealthy: true,
    prevDaily: duringFail.daily,
    candidates: { skills: prevEco.skills, mcp: prevEco.mcp },
    now: T0 + DAY,
  });
  assert.equal(afterRecover.added, 0);
});

test('missing or unreadable ledger never declares everything new', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'aiticker-daily-'));
  try {
    const missing = await loadSeen(pathToFileURL(join(dir, 'nope.json')));
    assert.equal(missing.healthy, false);
    assert.equal(missing.missing, true);

    const badPath = pathToFileURL(join(dir, 'bad.json'));
    await writeFile(badPath, '{not json', 'utf8');
    const corrupt = await loadSeen(badPath);
    assert.equal(corrupt.healthy, false);
    assert.equal(corrupt.missing, false);

    const prevDaily = { updatedAt: '2026-12-09T00:00:00.000Z', days: [{ date: '2026-12-09', items: [{ key: 'repo:old/one', type: 'skill', foundAt: '2026-12-09T00:00:00.000Z' }] }] };
    const res = updateDaily({
      seen: missing.seen,
      ledgerHealthy: false,
      prevDaily,
      candidates: { skills: [ghRepo('Acme/One'), ghRepo('Acme/Two')] },
      now: T0,
    });
    assert.equal(res.added, 0);
    assert.equal(res.seededOnly, true);
    assert.equal(res.daily.days.length, 1);
    assert.equal(res.daily.days[0].date, '2026-12-09');
    assert.ok(res.seen['repo:acme/one']);
    assert.ok(res.seen['repo:old/one']);

    // Saving and reloading seen produces healthy ledger.
    const goodPath = pathToFileURL(join(dir, 'seen.json'));
    await saveSeen(res.seen, goodPath);
    const loaded = await loadSeen(goodPath);
    assert.equal(loaded.healthy, true);
    assert.ok(loaded.seen['repo:acme/one']);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('type exclusivity prevents one item from appearing under two types in same or later runs', () => {
  const dual = ghRepo('Acme/Dual-Tool', { description: 'AI agent skills and CLI tool for coding agents' });
  const r1 = updateDaily({
    seen: {},
    ledgerHealthy: true,
    prevDaily: { updatedAt: null, days: [] },
    candidates: {
      skills: [dual],
      mcp: [dual],
      cli: [dual],
      app: [dual],
      registry: [{ name: 'io.github.acme/dual-tool', title: 'Dual Tool', description: 'MCP server backed by the exact same GitHub repository', url: 'https://dual.example.dev', repo: 'https://github.com/Acme/Dual-Tool', packages: ['npm'], remote: false }],
    },
    now: T0,
  });
  assert.equal(r1.added, 1);
  assert.equal(r1.daily.days[0].items.length, 1);
  assert.equal(r1.daily.days[0].items[0].key, 'repo:acme/dual-tool');

  // Next day under another type: still skipped because key is in seen.
  const r2 = updateDaily({
    seen: r1.seen,
    ledgerHealthy: true,
    prevDaily: r1.daily,
    candidates: { app: [dual] },
    now: T0 + DAY,
  });
  assert.equal(r2.added, 0);
});

test('per-type daily cap keeps best-first items and records capped candidates in seen so they stay non-new', () => {
  const skills = Array.from({ length: 30 }, (_, i) => ghRepo(`Acme/Skill-${String(i).padStart(2, '0')}`, { count: 100 + i * 10, score: 100 + i * 10 }));
  const r1 = updateDaily({
    seen: {},
    ledgerHealthy: true,
    prevDaily: { updatedAt: null, days: [] },
    candidates: { skills },
    now: T0,
    maxPerTypePerDay: 24,
  });
  assert.equal(r1.added, 24);
  assert.equal(r1.daily.days[0].items.length, 24);
  // Best first: Skill-29 (highest score/stars) is first, Skill-00..05 are excluded from daily.json.
  assert.equal(r1.daily.days[0].items[0].key, 'repo:acme/skill-29');
  assert.ok(!r1.daily.days[0].items.some((i) => i.key === 'repo:acme/skill-00'));
  // Every qualifying candidate (all 30) was recorded in seen BEFORE the cap.
  assert.equal(Object.keys(r1.seen).length, 30);
  assert.ok(r1.seen['repo:acme/skill-00']);

  // Next day: capped items do NOT leak in as "new".
  const r2 = updateDaily({
    seen: r1.seen,
    ledgerHealthy: true,
    prevDaily: r1.daily,
    candidates: { skills },
    now: T0 + DAY,
    maxPerTypePerDay: 24,
  });
  assert.equal(r2.added, 0);
});

test('60-day retention prunes older days while keeping the latest 60 days', () => {
  const days = [];
  for (let i = 0; i < 65; i++) {
    const date = new Date(T0 - i * DAY).toISOString().slice(0, 10);
    days.push({ date, items: [{ key: `repo:acme/day-${i}`, type: 'cli', foundAt: `${date}T12:00:00.000Z` }] });
  }
  const out = updateDaily({
    seen: Object.fromEntries(days.map((d) => [d.items[0].key, d.items[0].foundAt])),
    ledgerHealthy: true,
    prevDaily: { updatedAt: null, days },
    candidates: {},
    now: T0,
    retentionDays: 60,
  });
  assert.equal(out.daily.days.length, 60);
  assert.equal(out.daily.days[0].date, '2026-12-10');
  assert.equal(out.daily.days.at(-1).date, '2026-10-12');
});

test('strict MCP registry filter rejects noisy test/demo/empty servers and caps per owner per day', () => {
  assert.equal(isQualityRegistryServer({ name: 'io.github.acme/test-mcp', title: 'Test MCP', description: 'A real looking description with plenty of words here', url: 'https://acme.dev', repo: 'https://github.com/acme/test-mcp', packages: ['npm'] }), false);
  assert.equal(isQualityRegistryServer({ name: 'io.github.acme/real', title: 'Real', description: 'Too short', url: 'https://acme.dev', repo: 'https://github.com/acme/real', packages: ['npm'] }), false);
  assert.equal(isQualityRegistryServer({ name: 'io.github.acme/real', title: 'Real', description: 'Valid long description for a server without any URL or repo', url: null, repo: null, packages: ['npm'] }), false);
  assert.equal(isQualityRegistryServer({ name: 'io.github.acme/real', title: 'Real', description: 'Valid long description pointing only at localhost dev server', url: 'http://localhost:3000', repo: null, remote: true }), false);
  assert.equal(isQualityRegistryServer({ name: 'io.github.acme/bridge', title: 'Bridge', description: 'Connects coding agents to Postgres schemas with read-only SQL checks', url: 'https://bridge.acme.dev', repo: 'https://github.com/acme/bridge', packages: ['npm'] }), true);

  // Two servers from the same owner on the same day: both recorded in seen, only 1 published to daily.json.
  const out = updateDaily({
    seen: {},
    ledgerHealthy: true,
    prevDaily: { updatedAt: null, days: [] },
    candidates: {
      registry: [
        { name: 'com.acme/one', title: 'Acme One', description: 'Connects AI agents to Acme billing and invoice workflows cleanly', url: 'https://acme.dev/one', repo: null, packages: ['npm'], remote: true },
        { name: 'com.acme/two', title: 'Acme Two', description: 'Connects AI agents to Acme analytics and event stream queries', url: 'https://acme.dev/two', repo: null, packages: ['npm'], remote: true },
      ],
    },
    now: T0,
  });
  assert.equal(out.added, 1);
  assert.ok(out.seen['registry:com.acme/one']);
  assert.ok(out.seen['registry:com.acme/two']);
});

test('CLI and app discovery filters exclusions, young star bars, fake stars, and handles partial query errors', async () => {
  const now = T0;
  // Brand-new 3-day CLI with 20 stars qualifies under freshMinStars=15
  assert.equal(classifyDailyRepo(rawGhApi('dev/fresh-cli', { stargazers_count: 20, forks_count: 2, created_at: '2026-12-07T00:00:00Z' }), { now }), 'cli');
  // Established 200-day CLI with 40 stars is below minStars=100
  assert.equal(classifyDailyRepo(rawGhApi('dev/old-small-cli', { stargazers_count: 40, forks_count: 5, created_at: '2026-05-01T00:00:00Z' }), { now }), null);
  // Desktop AI app goes to app, not cli
  assert.equal(classifyDailyRepo(rawGhApi('dev/ai-desk', { description: 'Native macOS desktop app for managing local LLM agents', stargazers_count: 40, forks_count: 4, created_at: '2026-12-06T00:00:00Z' }), { now }), 'app');
  // Exclusions: awesome list, tutorial, MCP server, skill pack, fork, archived, TOOLS, fake stars
  assert.equal(classifyDailyRepo(rawGhApi('dev/awesome-ai-cli', { description: 'Awesome curated list of AI CLI tools' }), { now }), null);
  assert.equal(classifyDailyRepo(rawGhApi('dev/ai-course', { description: 'Complete AI CLI tutorial and course for beginners' }), { now }), null);
  assert.equal(classifyDailyRepo(rawGhApi('dev/pg-mcp', { description: 'PostgreSQL MCP server CLI for coding agents' }), { now }), null);
  assert.equal(classifyDailyRepo(rawGhApi('dev/my-skills', { description: 'Agent skills pack for Claude Code terminal workflows' }), { now }), null);
  assert.equal(classifyDailyRepo(rawGhApi('dev/forked-cli', { fork: true }), { now }), null);
  assert.equal(classifyDailyRepo(rawGhApi('dev/archived-cli', { archived: true }), { now }), null);
  assert.equal(classifyDailyRepo(rawGhApi('anthropics/claude-code', { stargazers_count: 50000, forks_count: 5000 }), { now }), null);
  assert.equal(classifyDailyRepo(rawGhApi('spam/fake-stars', { stargazers_count: 500, forks_count: 0 }), { now }), null);

  // searchDailyTools tolerates partial query failures and reports warning
  let calls = 0;
  const report = [];
  const res = await searchDailyTools({
    get: async () => {
      calls++;
      if (calls === 2) throw new Error('rate limit');
      return {
        items: [
          rawGhApi('dev/fast-cli', { description: 'Fast Rust AI CLI agent for terminal refactoring', stargazers_count: 45, forks_count: 5 }),
          rawGhApi('dev/desk-studio', { description: 'Tauri desktop app for inspecting AI coding agent runs', stargazers_count: 50, forks_count: 6 }),
        ],
      };
    },
    ghHeaders: () => ({}),
    now,
    report,
    delayMs: 0,
  });
  assert.deepEqual(res.cli.map((r) => r.id), ['dev/fast-cli']);
  assert.deepEqual(res.app.map((r) => r.id), ['dev/desk-studio']);
  assert.ok(report.some((l) => l.startsWith('⚠ Daily CLIs:')));
});

test('lookalike rule spares honest beginner-friendly and full-stack projects', () => {
  const r = { id: 'acme/full-stack-agent', repo: 'acme/full-stack-agent', name: 'full-stack-agent', owner: 'acme', count: 300, forks: 20, license: 'MIT', topics: ['beginner-friendly'], description: 'Agent' };
  assert.deepEqual(suspiciousReasons(r), []);
  assert.ok(suspiciousReasons({ ...r, topics: ['beginner-guide-windows'] }).includes('spam-topic'));
});

test('blocked repos stay blocked whatever their numbers say', () => {
  assert.deepEqual(suspiciousReasons({ repo: 'Vunokfertoas/Artex', count: 900, forks: 300, license: 'MIT', topics: [], description: '' }), ['blocked']);
});
