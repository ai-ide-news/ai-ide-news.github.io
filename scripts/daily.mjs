// Permanent first-seen ledger (data/seen.json) and daily discovery feed (data/daily.json).
// Tracks newly discovered Agent Skills, MCP servers, AI CLIs and AI developer apps across
// GitHub, the official MCP Registry, Smithery and claude-plugins.dev without ever resetting
// firstSeen when a repo drops below a list cap and returns later.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { DAILY, BLOCKED_REPOS } from './sources.mjs';

const DAY = 86400e3;
const TYPES = ['skill', 'mcp', 'cli', 'app'];
const TYPE_ORDER = Object.fromEntries(TYPES.map((t, i) => [t, i]));

export const SEEN_PATH = new URL('../data/seen.json', import.meta.url);
export const DAILY_PATH = new URL('../data/daily.json', import.meta.url);

const clean = (s = '') => String(s || '').replace(/\s+/g, ' ').trim();
const safeUrl = (u) => {
  if (!u || typeof u !== 'string') return null;
  try {
    const parsed = new URL(u.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch { return null; }
};

/** Extracts "owner/name" from either a GitHub repo slug or a github.com URL, else null. */
export function repoFromUrl(v) {
  if (!v || typeof v !== 'string') return null;
  const s = v.trim();
  if (/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(s) && !s.includes('..')) return s.replace(/\.git$/i, '');
  const m = s.match(/^https?:\/\/(?:www\.)?github\.com\/([a-z0-9_.-]+\/[a-z0-9_.-]+?)(?:\.git)?(?:[/?#]|$)/i);
  if (!m) return null;
  const slug = m[1];
  const owner = slug.split('/')[0].toLowerCase();
  if (['orgs', 'users', 'topics', 'sponsors', 'features', 'marketplace', 'apps', 'settings'].includes(owner)) return null;
  return slug;
}

/** Permanent ledger key: repo:<owner/name> for GitHub-backed items, else skill:/mcp:/registry:. */
export function itemKey({ repo, source, id, name }) {
  const gh = repoFromUrl(repo);
  if (gh) return `repo:${gh.toLowerCase()}`;
  if (source === 'claude-plugins') return `skill:${String(id).toLowerCase()}`;
  if (source === 'smithery') return `mcp:${String(id).toLowerCase()}`;
  if (source === 'registry') return `registry:${String(name || id).toLowerCase()}`;
  return `repo:${String(id).toLowerCase()}`;
}

/** Compact one-entry-per-line JSON sorted by key so git diffs stay small. */
export function serializeSeen(seen) {
  const keys = Object.keys(seen).sort();
  if (!keys.length) return '{}\n';
  return `{\n${keys.map((k) => `${JSON.stringify(k)}:${JSON.stringify(seen[k])}`).join(',\n')}\n}\n`;
}

export async function loadSeen(path = SEEN_PATH) {
  try {
    const raw = await readFile(path, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { seen: {}, healthy: false, missing: false, error: 'seen.json is not a JSON object' };
    }
    const seen = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof k === 'string' && typeof v === 'string' && !Number.isNaN(Date.parse(v))) seen[k.toLowerCase()] = v;
    }
    return { seen, healthy: true, missing: false };
  } catch (e) {
    if (e?.code === 'ENOENT') return { seen: {}, healthy: false, missing: true, error: 'missing' };
    return { seen: {}, healthy: false, missing: false, error: e.message };
  }
}

export async function saveSeen(seen, path = SEEN_PATH) {
  await mkdir(new URL('.', path), { recursive: true });
  await writeFile(path, serializeSeen(seen), 'utf8');
}

export async function loadDaily(path = DAILY_PATH) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));
    if (parsed && Array.isArray(parsed.days)) return parsed;
  } catch { /* missing or unreadable: start fresh */ }
  return { updatedAt: null, days: [] };
}

export async function saveDaily(daily, path = DAILY_PATH) {
  await mkdir(new URL('.', path), { recursive: true });
  await writeFile(path, `${JSON.stringify(daily, null, 1)}\n`, 'utf8');
}

// ── Quality filters for catalog sources ────────────────────
const BAD_NAME = /(^|[\/._-])(test|tests|testing|demo|demos|example|examples|sample|sandbox|playground|temp|tmp|hello[-_]?world|foo|bar|baz|my[-_]?(first|test|mcp|server)|dummy|fake|poc|practice|learning|tutorial|quickstart|starter|template|boilerplate|eval|bench|smoke|canary|staging|dev[-_]?test|ci[-_]?test|e2e)([\/._-]|$)/i;
const BAD_DESC = /^(todo|tbd|test|testing|demo|example|sample|hello world|my |a simple mcp|mcp server\.?$|description|no description|n\/a|placeholder)/i;
const BAD_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|example\.(com|org|net)|your[-_]?domain|test\.com)$/i;

function isRealUrl(u) {
  const href = safeUrl(u);
  if (!href) return false;
  try { return !BAD_HOST.test(new URL(href).hostname); } catch { return false; }
}

/** Strict quality filter for official MCP Registry servers (which publish thousands of noisy entries/day). */
export function isQualityRegistryServer(s) {
  if (!s?.name) return false;
  const desc = clean(s.description);
  const cfg = DAILY.registry;
  if (desc.length < cfg.minDescLen) return false;
  if (desc.split(/\s+/).length < cfg.minDescWords) return false;
  if (BAD_DESC.test(desc) || /\blorem ipsum\b/i.test(desc)) return false;
  if (desc.toLowerCase() === clean(s.title).toLowerCase() || desc.toLowerCase() === s.name.toLowerCase()) return false;
  if (BAD_NAME.test(s.name) || BAD_NAME.test(s.title || '')) return false;
  const hasUrl = isRealUrl(s.url);
  const hasRepo = isRealUrl(s.repo);
  if (!hasUrl && !hasRepo) return false;
  const hasDelivery = !!repoFromUrl(s.repo) || !!s.remote || !!(s.packages && s.packages.length);
  return hasDelivery;
}

function registryOwner(s, repo) {
  if (repo) return repo.split('/')[0];
  const ns = String(s.name || '').split('/')[0];
  if (ns.startsWith('io.github.')) return ns.slice('io.github.'.length);
  const parts = ns.split('.').filter(Boolean);
  return parts.length >= 2 ? parts[parts.length - 1] : ns;
}

const SPAM_TOPIC = /(^|-)(windows-1[01]|for-pc|for-beginners|workflow-tips|advanced-tutorial|full-version|cracked|keygen|basics)$|^beginner-(?!friendly)/i;
const SPAM_NAME = /(^|-)(usdt|vcc|cracked|keygen|unlimited)(-|$)|-full$/i;
const DROPPER_DESC = /\bwindows 10\/11\b|\bfree download\b.*\bwindows\b/i;

/**
 * Evidence-based lookalike / star-farm / malware-dropper detector for GitHub repos.
 * Works on both raw GitHub REST/Search API records and normalized ecosystem/daily/tracked records.
 * Returns an array of triggered signal names (empty means clean).
 */
export function suspiciousReasons(r) {
  if (!r || typeof r !== 'object') return [];
  const stars = typeof r.stargazers_count === 'number' ? r.stargazers_count
    : typeof r.count === 'number' ? r.count
      : typeof r.stars === 'number' ? r.stars : null;
  const forks = typeof r.forks_count === 'number' ? r.forks_count
    : typeof r.forks === 'number' ? r.forks : null;
  const slug = repoFromUrl(r.full_name || r.repo || (typeof r.id === 'string' && r.id.includes('/') ? r.id : null));
  const [owner = r.owner?.login || (typeof r.owner === 'string' ? r.owner : ''), name = r.name || ''] = slug ? slug.split('/') : [];
  const topics = Array.isArray(r.topics) ? r.topics : [];
  const desc = typeof r.description === 'string' ? r.description : '';
  const hp = typeof r.homepage === 'string' ? r.homepage.trim().toLowerCase() : '';
  const lic = r.license && typeof r.license === 'object' ? (r.license.spdx_id || null) : (r.license || null);
  const noValidLicense = !lic || lic === 'NOASSERTION';
  const ownGhPages = !!(owner && name && /^https?:\/\//.test(hp) && hp.replace(/^http:\/\//, 'https://').startsWith(`https://${owner.toLowerCase()}.github.io/${name.toLowerCase()}`));

  const reasons = [];
  if (slug && BLOCKED_REPOS.has(slug.toLowerCase())) reasons.push('blocked');
  if (stars !== null && forks !== null) {
    if (stars >= 60 && forks === 0) reasons.push('zero-forks');
    if (stars >= 200 && forks < 2) reasons.push('sub-2-forks');
    // Lookalike/malware droppers consistently combine a self-hosted <owner>.github.io/<repo> landing page,
    // missing or NOASSERTION license, >=150 stars and <5% fork ratio (catches both 0-fork and fake-fork campaigns).
    if (ownGhPages && noValidLicense && stars >= 150 && (forks / stars) < 0.05) {
      reasons.push('ghpages-nolicense-dropper');
    }
  }
  if (topics.some((t) => typeof t === 'string' && SPAM_TOPIC.test(t))) reasons.push('spam-topic');
  if (name && SPAM_NAME.test(name)) reasons.push('spam-name');
  if (desc && DROPPER_DESC.test(desc)) reasons.push('dropper-desc');
  return reasons;
}

export const isSuspiciousRepo = (r) => suspiciousReasons(r).length > 0;

function makeItem({ key, type, id, name, owner, avatar = null, description, url, homepage = null, repo = null, language = null, license = null, stars = null, createdAt = null, foundAt, source }) {
  return {
    key, type, id, name, owner,
    avatar: safeUrl(avatar),
    description: clean(description),
    url,
    homepage: safeUrl(homepage),
    repo: repo || null,
    language: language || null,
    license: license && license !== 'NOASSERTION' ? license : null,
    stars: typeof stars === 'number' && Number.isFinite(stars) ? stars : null,
    createdAt: createdAt || null,
    foundAt,
    source,
  };
}

function normalizeGithub(r, type, foundAt) {
  const repo = repoFromUrl(r.repo || r.full_name || r.id);
  if (!repo) return null;
  const desc = clean(r.description);
  if (desc.length < 10 || isSuspiciousRepo(r)) return null;
  const stars = typeof r.count === 'number' ? r.count : (typeof r.stars === 'number' ? r.stars : null);
  const key = itemKey({ repo, source: 'github', id: repo });
  const url = safeUrl(r.url) || `https://github.com/${repo}`;
  const homepage = safeUrl(r.homepage);
  return {
    item: makeItem({
      key, type, id: repo.toLowerCase(), name: clean(r.name) || repo.split('/')[1],
      owner: r.owner || repo.split('/')[0], avatar: r.avatar || null, description: desc,
      url, homepage: homepage && homepage !== url ? homepage : null, repo,
      language: r.language || null, license: r.license || null, stars,
      createdAt: r.createdAt || null, foundAt, source: 'github',
    }),
    rank: 1e9 + (r.score ?? stars ?? 0),
    ownerKey: (r.owner || repo.split('/')[0]).toLowerCase(),
    fromRegistry: false,
  };
}

function normalizeSkillTop(s, foundAt) {
  const desc = clean(s.description);
  if (!s?.id || (s.installs ?? 0) < DAILY.claudePlugins.minInstalls || desc.length < DAILY.claudePlugins.minDescLen) return null;
  if (!isRealUrl(s.url) || BAD_NAME.test(s.name || '') || BAD_NAME.test(s.id)) return null;
  const repo = repoFromUrl(s.repo);
  const key = itemKey({ repo, source: 'claude-plugins', id: s.id });
  const owner = s.owner || (repo ? repo.split('/')[0] : '');
  return {
    item: makeItem({
      key, type: 'skill', id: s.id, name: clean(s.name) || s.id, owner,
      avatar: null, description: desc, url: safeUrl(s.url), homepage: null, repo,
      language: null, license: null, stars: typeof s.stars === 'number' ? s.stars : null,
      createdAt: null, foundAt, source: 'claude-plugins',
    }),
    rank: 1e6 + (s.installs || 0),
    ownerKey: owner.toLowerCase(),
    fromRegistry: false,
  };
}

function normalizeSmithery(s, foundAt) {
  const desc = clean(s.description);
  if (!s?.id || (s.uses ?? 0) < DAILY.smithery.minUses || desc.length < DAILY.smithery.minDescLen) return null;
  if (!isRealUrl(s.url) || BAD_NAME.test(s.id) || BAD_NAME.test(s.name || '')) return null;
  const repo = repoFromUrl(s.homepage);
  const key = itemKey({ repo, source: 'smithery', id: s.id });
  const owner = s.owner || (repo ? repo.split('/')[0] : '');
  const url = safeUrl(s.url);
  const homepage = safeUrl(s.homepage);
  return {
    item: makeItem({
      key, type: 'mcp', id: s.id, name: clean(s.name) || s.id, owner,
      avatar: s.icon || null, description: desc, url,
      homepage: homepage && homepage !== url ? homepage : null, repo,
      language: null, license: null, stars: null,
      createdAt: s.createdAt || null, foundAt, source: 'smithery',
    }),
    rank: 1e6 + (s.uses || 0),
    ownerKey: owner.toLowerCase(),
    fromRegistry: false,
  };
}

function normalizeRegistry(s, foundAt) {
  if (!isQualityRegistryServer(s)) return null;
  const repo = repoFromUrl(s.repo);
  const ghUrl = repo ? `https://github.com/${repo}` : null;
  const url = isRealUrl(s.url) ? safeUrl(s.url) : ghUrl;
  if (!url) return null;
  const homepage = isRealUrl(s.url) && safeUrl(s.url) !== ghUrl ? safeUrl(s.url) : null;
  const owner = registryOwner(s, repo);
  const desc = clean(s.description);
  const key = itemKey({ repo, source: 'registry', name: s.name });
  const score = (repo ? 200 : 0) + (homepage ? 100 : 0) + ((s.packages?.length || 0) * 40) + (s.remote ? 40 : 0) + Math.min(desc.length, 120);
  return {
    item: makeItem({
      key, type: 'mcp', id: s.name, name: clean(s.title) || s.name.split('/').pop(), owner,
      avatar: null, description: desc, url, homepage, repo,
      language: null, license: null, stars: null,
      createdAt: null, foundAt, source: 'registry',
    }),
    rank: score,
    ownerKey: owner.toLowerCase(),
    fromRegistry: true,
  };
}

/**
 * Merges newly discovered qualifying candidates into the permanent seen ledger and daily.json.
 * - Records EVERY qualifying candidate in seen BEFORE applying daily caps.
 * - Never deletes ledger entries and never drops items already listed for today.
 * - Enforces global key uniqueness across types and across days.
 * - If ledgerHealthy is false (missing/unreadable seen.json), never declares everything new.
 */
export function updateDaily({
  seen = {},
  ledgerHealthy = true,
  prevDaily = { updatedAt: null, days: [] },
  candidates = {},
  now = Date.now(),
  maxPerTypePerDay = DAILY.maxPerTypePerDay,
  retentionDays = DAILY.retentionDays,
}) {
  const nowIso = new Date(now).toISOString();
  const today = nowIso.slice(0, 10);
  const cutoff = new Date(now - (retentionDays - 1) * DAY).toISOString().slice(0, 10);

  const nextSeen = { ...seen };
  const prevDays = Array.isArray(prevDaily?.days) ? prevDaily.days.map((d) => ({ date: d.date, items: (d.items || []).filter((r) => !isSuspiciousRepo(r)) })) : [];
  const alreadyInDaily = new Set();
  for (const d of prevDays) {
    for (const it of d.items) {
      if (!it?.key) continue;
      alreadyInDaily.add(it.key);
      if (!nextSeen[it.key] && it.foundAt) nextSeen[it.key] = it.foundAt;
    }
  }

  // Normalize all qualifying candidates, enforcing strict one-type-per-key exclusivity.
  const mcpRepoKeys = new Set(
    (candidates.mcp || [])
      .filter((r) => /\bmcp server|model context protocol/i.test(r.description || '') && !/\bagent skills?\b/i.test(r.description || ''))
      .map((r) => { const g = repoFromUrl(r.repo || r.id); return g ? `repo:${g.toLowerCase()}` : null; })
      .filter(Boolean),
  );

  const claimed = new Set();
  const qualified = [];
  const accept = (entry) => {
    if (!entry) return;
    if (claimed.has(entry.item.key)) return;
    claimed.add(entry.item.key);
    qualified.push(entry);
  };

  for (const r of candidates.skills || []) {
    const e = normalizeGithub(r, 'skill', nowIso);
    if (e && !mcpRepoKeys.has(e.item.key)) accept(e);
  }
  for (const r of candidates.mcp || []) accept(normalizeGithub(r, 'mcp', nowIso));
  for (const s of candidates.skillsTop || []) accept(normalizeSkillTop(s, nowIso));
  for (const s of candidates.mcpTop || []) accept(normalizeSmithery(s, nowIso));
  for (const s of candidates.registry || []) accept(normalizeRegistry(s, nowIso));
  for (const r of candidates.cli || []) accept(normalizeGithub(r, 'cli', nowIso));
  for (const r of candidates.app || []) accept(normalizeGithub(r, 'app', nowIso));

  // Missing or unreadable ledger: seed baseline keys in nextSeen only, never flood daily.json.
  if (!ledgerHealthy) {
    for (const c of qualified) if (!nextSeen[c.item.key]) nextSeen[c.item.key] = nowIso;
    const keptDays = prevDays.filter((d) => d.date >= cutoff).sort((a, b) => b.date.localeCompare(a.date)).slice(0, retentionDays);
    return {
      seen: nextSeen,
      daily: { updatedAt: prevDaily?.updatedAt || nowIso, days: keptDays },
      added: 0,
      addedByType: { skill: 0, mcp: 0, cli: 0, app: 0 },
      seededOnly: true,
    };
  }

  // Record every qualifying candidate BEFORE the per-day cap so falling out & returning is never "new".
  const freshByType = { skill: [], mcp: [], cli: [], app: [] };
  for (const c of qualified) {
    const isNew = !Object.hasOwn(seen, c.item.key) && !alreadyInDaily.has(c.item.key);
    if (!Object.hasOwn(nextSeen, c.item.key)) nextSeen[c.item.key] = nowIso;
    if (isNew) {
      c.item.foundAt = nextSeen[c.item.key];
      freshByType[c.item.type].push(c);
    }
  }

  const dayMap = new Map(prevDays.map((d) => [d.date, d]));
  const todayEntry = dayMap.get(today) || { date: today, items: [] };
  const counts = { skill: 0, mcp: 0, cli: 0, app: 0 };
  const regOwnerCounts = new Map();
  for (const it of todayEntry.items) {
    if (counts[it.type] != null) counts[it.type]++;
    if (it.source === 'registry' && it.owner) {
      const k = it.owner.toLowerCase();
      regOwnerCounts.set(k, (regOwnerCounts.get(k) || 0) + 1);
    }
  }

  let added = 0;
  const addedByType = { skill: 0, mcp: 0, cli: 0, app: 0 };
  for (const type of TYPES) {
    const list = freshByType[type].sort((a, b) => b.rank - a.rank || a.item.key.localeCompare(b.item.key));
    let remaining = Math.max(0, maxPerTypePerDay - counts[type]);
    for (const c of list) {
      if (remaining <= 0) break;
      if (c.fromRegistry && c.ownerKey) {
        const used = regOwnerCounts.get(c.ownerKey) || 0;
        if (used >= DAILY.registry.maxPerOwnerPerDay) continue;
        regOwnerCounts.set(c.ownerKey, used + 1);
      }
      todayEntry.items.push(c.item);
      alreadyInDaily.add(c.item.key);
      counts[type]++;
      added++;
      addedByType[type]++;
      remaining--;
    }
  }

  if (todayEntry.items.length) {
    // Keep existing and newly added items cleanly grouped by type and best-first without dropping anything.
    todayEntry.items.sort((a, b) =>
      (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9)
      || (b.stars ?? -1) - (a.stars ?? -1)
      || b.foundAt.localeCompare(a.foundAt)
      || a.key.localeCompare(b.key),
    );
    dayMap.set(today, todayEntry);
  }

  const days = [...dayMap.values()]
    .filter((d) => d.date >= cutoff && d.items.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, retentionDays);

  return {
    seen: nextSeen,
    daily: { updatedAt: nowIso, days },
    added,
    addedByType,
    seededOnly: false,
  };
}
