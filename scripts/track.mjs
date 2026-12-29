// Permanent catalog & tracker for every discovered skill, MCP server, AI CLI and AI app.
// Persists items in data/tracked.json (one item per line for compact git diffs), never drops
// finds when they leave the 60-day daily feed or fall below a star threshold, follows repo
// renames without changing site IDs, and refreshes GitHub metrics in batched GraphQL queries.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { TOOLS, TRACKING } from './sources.mjs';
import { repoFromUrl, itemKey, isSuspiciousRepo } from './daily.mjs';

const DAY = 86400e3;
const UA = 'Mozilla/5.0 (compatible; AI-IDE-News/1.0; +https://aiticker.site)';
const TYPES = new Set(['cli', 'app', 'skill', 'mcp']);

export const TRACKED_PATH = new URL('../data/tracked.json', import.meta.url);

const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const clean = (s = '') => String(s || '').replace(/\s+/g, ' ').trim();
const safeUrl = (u) => {
  if (!u || typeof u !== 'string') return null;
  try {
    const parsed = new URL(u.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch { return null; }
};

/** UTC Monday ("YYYY-MM-DD") for a YYYY-MM-DD date string, used to thin older star history weekly. */
function weekKey(dateStr) {
  const ms = Date.parse(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  const diff = (d.getUTCDay() + 6) % 7; // Monday = 0, Sunday = 6
  return iso(ms - diff * DAY);
}

/**
 * Updates and compacts a repo's star history:
 * - At most one point per UTC day; latest count wins for the same day.
 * - Keeps daily points for the recent `dailyDays` (~90) days.
 * - Thins older points to one point per UTC week (latest in each week) rather than dropping history.
 */
export function compactStars(history = [], today = null, count = null, now = Date.now(), dailyDays = TRACKING.dailyStarDays) {
  const byDay = new Map();
  for (const pt of Array.isArray(history) ? history : []) {
    if (!Array.isArray(pt) || pt.length < 2) continue;
    const d = typeof pt[0] === 'string' ? pt[0].slice(0, 10) : null;
    const n = Number(pt[1]);
    if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(n) || n < 0) continue;
    byDay.set(d, Math.round(n));
  }
  if (today && /^\d{4}-\d{2}-\d{2}$/.test(today) && typeof count === 'number' && Number.isFinite(count) && count >= 0) {
    byDay.set(today, Math.round(count));
  }
  const sorted = [...byDay.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const cutoff = iso(now - dailyDays * DAY);
  const olderByWeek = new Map();
  const recent = [];
  for (const pt of sorted) {
    if (pt[0] >= cutoff) {
      recent.push(pt);
    } else {
      const wk = weekKey(pt[0]);
      if (wk) olderByWeek.set(wk, pt); // sorted ascending, so latest point in each week wins
    }
  }
  return [...olderByWeek.values(), ...recent];
}

/** 8-day star velocity matching scripts/ecosystem.mjs and scripts/fetch.mjs. */
export function starVelocity(history, now = Date.now()) {
  const recent = (Array.isArray(history) ? history : []).filter(([d]) => now - Date.parse(d) <= 8 * DAY);
  if (recent.length < 2) return null;
  const [d0, s0] = recent[0];
  const [d1, s1] = recent[recent.length - 1];
  const days = (Date.parse(d1) - Date.parse(d0)) / DAY;
  return days >= 1 ? Math.round(((s1 - s0) / days) * 7) : null;
}

/** Computes ranking score matching snapshot.ecosystem.skills/mcp. */
export function calcScore({ count = null, createdAt = null, starsPerWeek = null, status = 'active', now = Date.now() }) {
  if (status === 'gone') return 0;
  if (typeof starsPerWeek === 'number' && Number.isFinite(starsPerWeek)) return starsPerWeek;
  if (typeof count === 'number' && Number.isFinite(count)) {
    const createdMs = createdAt ? Date.parse(createdAt) : NaN;
    const ageDays = Number.isFinite(createdMs) ? Math.max(30, (now - createdMs) / DAY) : 30;
    return Math.round((count / ageDays) * 7);
  }
  return 0;
}

/** Set of lowercase GitHub owner/name slugs belonging to curated TOOLS or snapshot.discovered. */
export function excludedRepos({ tools = TOOLS, discovered = [] } = {}) {
  const out = new Set();
  for (const t of tools || []) if (t?.github) out.add(t.github.toLowerCase());
  for (const d of discovered || []) if (d?.github) out.add(d.github.toLowerCase());
  return out;
}

/** Compact one-item-per-line JSON sorted by key so git diffs stay small. */
export function serializeTracked(tracked) {
  const items = [...(tracked?.items || [])].sort((a, b) => a.key.localeCompare(b.key));
  const head = `{\n"updatedAt":${JSON.stringify(tracked?.updatedAt || null)},\n"items":[`;
  if (!items.length) return `${head}]\n}\n`;
  return `${head}\n${items.map((it) => JSON.stringify(it)).join(',\n')}\n]\n}\n`;
}

export async function loadTracked(path = TRACKED_PATH) {
  try {
    const parsed = JSON.parse(await readFile(path, 'utf8'));
    if (parsed && Array.isArray(parsed.items)) {
      return { updatedAt: parsed.updatedAt || null, items: parsed.items };
    }
  } catch { /* missing or unreadable: start fresh */ }
  return { updatedAt: null, items: [] };
}

export async function saveTracked(tracked, path = TRACKED_PATH) {
  await mkdir(new URL('.', path), { recursive: true });
  await writeFile(path, serializeTracked(tracked), 'utf8');
}

function normalizeRelease(rel) {
  if (!rel || !rel.tag) return null;
  const url = safeUrl(rel.url);
  if (!url) return null;
  return {
    tag: clean(rel.tag),
    name: clean(rel.name || ''),
    url,
    date: rel.date || null,
  };
}

function makeTrackedRecord(raw, { type, seen = {}, ecoById = new Map(), now = Date.now(), nowIso }) {
  const finalType = TYPES.has(type) ? type : (TYPES.has(raw.type) ? raw.type : null);
  if (!finalType) return null;
  const repo = repoFromUrl(raw.repo || raw.full_name);
  const source = raw.source || (repo ? 'github' : 'registry');
  const key = raw.key ? String(raw.key).toLowerCase() : itemKey({ repo, source, id: raw.id, name: raw.name });
  const id = repo ? repo.toLowerCase() : String(raw.id || raw.name || key);
  const eco = repo ? ecoById.get(repo.toLowerCase()) : null;

  const ghUrl = repo ? `https://github.com/${repo}` : null;
  const rawUrl = safeUrl(raw.url);
  const url = ghUrl || rawUrl;
  if (!url) return null;

  const rawHome = safeUrl(raw.homepage) || (!ghUrl ? null : (rawUrl && rawUrl !== ghUrl ? rawUrl : null)) || safeUrl(eco?.homepage);
  const homepage = rawHome && rawHome !== url ? rawHome : null;

  const count = typeof raw.count === 'number' ? raw.count
    : typeof raw.stars === 'number' ? raw.stars
      : typeof eco?.count === 'number' ? eco.count : null;
  const forks = typeof raw.forks === 'number' ? raw.forks
    : typeof eco?.forks === 'number' ? eco.forks : null;
  const createdAt = raw.createdAt || eco?.createdAt || null;
  const pushedAt = raw.pushedAt || eco?.pushedAt || null;
  const firstSeen = seen[key] || raw.firstSeen || raw.foundAt || eco?.firstSeen || nowIso;
  const today = nowIso.slice(0, 10);
  const seedHistory = Array.isArray(raw.stars) ? raw.stars : (Array.isArray(eco?.stars) ? eco.stars : []);
  const stars = compactStars(seedHistory, count != null ? today : null, count, now);
  const starsPerWeek = starVelocity(stars, now);
  const status = raw.status === 'archived' || raw.status === 'gone' ? raw.status : 'active';
  const score = calcScore({ count, createdAt, starsPerWeek, status, now });
  const topics = [...new Set((Array.isArray(raw.topics) && raw.topics.length ? raw.topics : (eco?.topics || []))
    .filter((t) => typeof t === 'string' && t.trim()).map((t) => t.trim()))].slice(0, 8);
  const lic = raw.license || eco?.license || null;

  const rec = {
    key,
    type: finalType,
    id,
    name: clean(raw.name || eco?.name || (repo ? repo.split('/')[1] : id)),
    owner: clean(raw.owner || eco?.owner || (repo ? repo.split('/')[0] : '')),
    avatar: safeUrl(raw.avatar) || safeUrl(eco?.avatar) || null,
    repo: repo || null,
    url,
    homepage,
    description: clean(raw.description || eco?.description || ''),
    language: raw.language || eco?.language || null,
    license: lic && lic !== 'NOASSERTION' ? lic : null,
    topics,
    count: typeof count === 'number' && Number.isFinite(count) ? count : null,
    forks: typeof forks === 'number' && Number.isFinite(forks) ? forks : null,
    createdAt,
    pushedAt,
    firstSeen,
    stars,
    starsPerWeek,
    score,
    release: normalizeRelease(raw.release),
    status,
    checkedAt: raw.checkedAt || null,
    source,
  };
  if (typeof raw.missed === 'number' && raw.missed > 0 && status !== 'gone') rec.missed = raw.missed;
  return rec;
}

/**
 * Merges existing tracked items with data/daily.json and all currently qualifying CLIs/apps.
 * - Never deletes existing tracked items.
 * - Enforces one type per key and preserves original key/id across renames.
 * - Excludes curated TOOLS, snapshot.discovered, and suspicious lookalike/star-farm repos.
 */
export function mergeTracked({
  prev = { updatedAt: null, items: [] },
  daily = { days: [] },
  cli = [],
  app = [],
  seen = {},
  ecosystem = null,
  excludeRepos = excludedRepos(),
  now = Date.now(),
}) {
  const nowIso = new Date(now).toISOString();
  const ecoById = new Map();
  for (const r of [...(ecosystem?.skills || []), ...(ecosystem?.mcp || [])]) {
    if (r?.id) ecoById.set(r.id.toLowerCase(), r);
  }

  const byKey = new Map();
  const byCurrentRepo = new Map();
  for (const existing of prev?.items || []) {
    if (!existing?.key || byKey.has(existing.key)) continue;
    const copy = {
      ...existing,
      topics: Array.isArray(existing.topics) ? [...existing.topics] : [],
      stars: Array.isArray(existing.stars) ? existing.stars.map((p) => [...p]) : [],
      release: existing.release ? { ...existing.release } : null,
    };
    byKey.set(copy.key, copy);
    if (copy.repo) byCurrentRepo.set(`repo:${copy.repo.toLowerCase()}`, copy.key);
  }

  let added = 0;
  const admit = (raw, typeOverride = null) => {
    if (!raw || typeof raw !== 'object') return;
    const repo = repoFromUrl(raw.repo || raw.full_name);
    if (repo && excludeRepos.has(repo.toLowerCase())) return;
    const source = raw.source || (repo ? 'github' : 'registry');
    const key = raw.key ? String(raw.key).toLowerCase() : itemKey({ repo, source, id: raw.id, name: raw.name });
    if (byKey.has(key)) return;
    if (repo && byCurrentRepo.has(`repo:${repo.toLowerCase()}`)) return;

    // Check suspicious signals using both the raw record and any matching ecosystem snapshot metadata.
    const eco = repo ? ecoById.get(repo.toLowerCase()) : null;
    if (repo && (isSuspiciousRepo(raw) || (eco && isSuspiciousRepo(eco)))) return;

    const rec = makeTrackedRecord(raw, { type: typeOverride || raw.type, seen, ecoById, now, nowIso });
    if (!rec) return;
    if (repo && isSuspiciousRepo(rec)) return;
    byKey.set(rec.key, rec);
    if (rec.repo) byCurrentRepo.set(`repo:${rec.repo.toLowerCase()}`, rec.key);
    added++;
  };

  // Admit everything in data/daily.json first (preserving their assigned types).
  for (const day of daily?.days || []) {
    for (const it of day?.items || []) admit(it, it.type);
  }
  // Admit ALL currently qualifying CLIs and apps from searchDailyTools, not only brand-new ones.
  for (const r of cli || []) admit({ ...r, source: 'github' }, 'cli');
  for (const r of app || []) admit({ ...r, source: 'github' }, 'app');

  const items = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
  return {
    tracked: { updatedAt: prev?.updatedAt || nowIso, items },
    added,
  };
}

/** Builds a batched GitHub GraphQL query with aliases r0..r{n-1}. */
export function buildGraphqlQuery(batch) {
  const fields = batch.map((it, j) => {
    const [owner, name] = it.repo.split('/');
    return `r${j}: repository(owner: ${JSON.stringify(owner)}, name: ${JSON.stringify(name)}) {
      nameWithOwner
      name
      url
      homepageUrl
      description
      stargazerCount
      forkCount
      createdAt
      pushedAt
      isArchived
      primaryLanguage { name }
      licenseInfo { spdxId }
      owner { login avatarUrl }
      repositoryTopics(first: 8) { nodes { topic { name } } }
      latestRelease { tagName name url publishedAt createdAt isDraft }
    }`;
  }).join('\n');
  return `query {\n${fields}\n}`;
}

async function defaultGraphql(query, token, attempt = 1) {
  try {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: {
        'User-Agent': UA,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout(30000),
    });
    const text = await res.text();
    if (!res.ok) {
      const err = Object.assign(new Error(`GraphQL HTTP ${res.status}`), { status: res.status });
      const isSecondaryLimit = res.status === 403 && (res.headers.get('retry-after') || /secondary rate limit|abuse/i.test(text));
      if ((res.status >= 500 || res.status === 429 || isSecondaryLimit) && attempt < 3) {
        const retrySec = Number(res.headers.get('retry-after'));
        const waitMs = Number.isFinite(retrySec) && retrySec > 0 ? Math.min(retrySec * 1000, 15000) : 2000 * attempt;
        await new Promise((r) => setTimeout(r, waitMs));
        return defaultGraphql(query, token, attempt + 1);
      }
      throw err;
    }
    return JSON.parse(text);
  } catch (e) {
    if (e.status && e.status >= 400 && e.status < 500 && e.status !== 429) throw e;
    if (attempt >= 3) throw e;
    await new Promise((r) => setTimeout(r, 1500 * attempt));
    return defaultGraphql(query, token, attempt + 1);
  }
}

async function runPool(list, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => {
    while (i < list.length) await fn(list[i++]);
  }));
}

/**
 * Refreshes all GitHub-backed items in `tracked` via batched GitHub GraphQL queries.
 * - Preserves `key` and `id` across repo renames/transfers while updating `repo` and `url`.
 * - Only marks an item `"gone"` after `goneAfter` consecutive confirmed `NOT_FOUND` answers.
 * - Never corrupts data on network outages, rate limits, or partial GraphQL errors.
 * - Drops never-before-checked items that turn out to be lookalikes/star-farms once hydrated.
 */
export async function refreshTracked({
  tracked,
  graphql = null,
  token = '',
  now = Date.now(),
  report = [],
  batchSize = TRACKING.batchSize,
  concurrency = TRACKING.concurrency,
  goneAfter = TRACKING.goneAfter,
  goneRecheckDays = TRACKING.goneRecheckDays,
  dailyDays = TRACKING.dailyStarDays,
}) {
  const nowIso = new Date(now).toISOString();
  const today = nowIso.slice(0, 10);
  const items = (tracked?.items || []).map((it) => ({
    ...it,
    topics: Array.isArray(it.topics) ? [...it.topics] : [],
    stars: Array.isArray(it.stars) ? it.stars.map((p) => [...p]) : [],
    release: it.release ? { ...it.release } : null,
  }));

  const targets = items.filter((it) => {
    if (!it.repo || !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/i.test(it.repo)) return false;
    if (it.status === 'gone' && it.checkedAt && (now - Date.parse(it.checkedAt)) < goneRecheckDays * DAY) return false;
    return true;
  });

  if (!targets.length) {
    return { tracked: { updatedAt: nowIso, items }, refreshed: 0, gone: 0, droppedSuspicious: 0, failedBatches: 0, partialErrors: 0, apiCalls: 0 };
  }

  const runQuery = graphql || (token ? (q) => defaultGraphql(q, token) : null);
  if (!runQuery) {
    report.push('⚠ Tracked items: no GITHUB_TOKEN (kept previous)');
    return { tracked: { updatedAt: tracked?.updatedAt || nowIso, items }, refreshed: 0, gone: 0, droppedSuspicious: 0, failedBatches: 0, partialErrors: 0, apiCalls: 0 };
  }

  const batches = [];
  for (let i = 0; i < targets.length; i += batchSize) batches.push(targets.slice(i, i + batchSize));

  let refreshed = 0;
  let newlyGone = 0;
  let failedBatches = 0;
  let partialErrors = 0;
  let apiCalls = 0;
  let lastError = null;
  const suspiciousNewKeys = new Set();

  await runPool(batches, concurrency, async (batch) => {
    apiCalls++;
    let res;
    try {
      res = await runQuery(buildGraphqlQuery(batch));
    } catch (e) {
      failedBatches++;
      lastError = e;
      return;
    }
    if (!res || typeof res !== 'object' || !res.data || typeof res.data !== 'object') {
      failedBatches++;
      lastError = new Error(res?.errors?.[0]?.message || 'GraphQL response missing data');
      return;
    }

    const errorsByAlias = new Map();
    for (const err of Array.isArray(res.errors) ? res.errors : []) {
      const alias = Array.isArray(err?.path) ? err.path[0] : null;
      if (typeof alias === 'string') {
        if (!errorsByAlias.has(alias)) errorsByAlias.set(alias, []);
        errorsByAlias.get(alias).push(err);
      }
    }

    for (let j = 0; j < batch.length; j++) {
      const alias = `r${j}`;
      const it = batch[j];
      const node = res.data[alias];
      if (node && typeof node === 'object' && node.nameWithOwner) {
        const wasUnchecked = !it.checkedAt;
        const oldRepo = it.repo;
        const liveRepo = node.nameWithOwner;
        const liveUrl = safeUrl(node.url) || `https://github.com/${liveRepo}`;
        const rawHome = safeUrl(node.homepageUrl);
        const homepage = rawHome && rawHome !== liveUrl ? rawHome : (it.homepage && it.homepage !== liveUrl ? it.homepage : null);
        const lic = node.licenseInfo?.spdxId || null;
        const topics = (node.repositoryTopics?.nodes || []).map((n) => n?.topic?.name).filter(Boolean).slice(0, 8);
        const count = typeof node.stargazerCount === 'number' ? node.stargazerCount : it.count;
        const forks = typeof node.forkCount === 'number' ? node.forkCount : it.forks;
        const stars = compactStars(it.stars, today, count, now, dailyDays);
        const starsPerWeek = starVelocity(stars, now);
        const status = node.isArchived ? 'archived' : 'active';
        const createdAt = node.createdAt || it.createdAt || null;
        const pushedAt = node.pushedAt || it.pushedAt || null;
        const desc = clean(node.description || '') || it.description;
        const rel = node.latestRelease && !node.latestRelease.isDraft && node.latestRelease.tagName ? {
          tag: clean(node.latestRelease.tagName),
          name: clean(node.latestRelease.name || ''),
          url: safeUrl(node.latestRelease.url) || `${liveUrl}/releases/tag/${encodeURIComponent(node.latestRelease.tagName)}`,
          date: node.latestRelease.publishedAt || node.latestRelease.createdAt || null,
        } : null;

        // If a brand-new item (e.g. from MCP Registry with null stars in daily.json) turns out
        // to be a star-farmed lookalike or dropper once hydrated, keep it out of tracked.json.
        if (wasUnchecked && isSuspiciousRepo({
          repo: liveRepo,
          owner: node.owner?.login,
          name: node.name,
          count,
          forks,
          homepage,
          license: lic,
          topics,
          description: desc,
        })) {
          suspiciousNewKeys.add(it.key);
          continue;
        }

        // Preserve key, id, type, firstSeen, source; follow repo/url/owner on rename or transfer.
        it.repo = liveRepo;
        it.url = liveUrl;
        it.owner = node.owner?.login || liveRepo.split('/')[0];
        if (!it.name || (oldRepo && oldRepo.toLowerCase() !== liveRepo.toLowerCase() && it.name.toLowerCase() === oldRepo.split('/')[1].toLowerCase())) {
          it.name = clean(node.name) || liveRepo.split('/')[1];
        }
        it.avatar = safeUrl(node.owner?.avatarUrl) || it.avatar || null;
        it.homepage = homepage;
        it.description = desc;
        it.language = node.primaryLanguage?.name || null;
        it.license = lic && lic !== 'NOASSERTION' ? lic : null;
        it.topics = topics;
        it.count = count;
        it.forks = forks;
        it.createdAt = createdAt;
        it.pushedAt = pushedAt;
        it.stars = stars;
        it.starsPerWeek = starsPerWeek;
        it.score = calcScore({ count, createdAt, starsPerWeek, status, now });
        it.release = rel;
        it.status = status;
        it.checkedAt = nowIso;
        delete it.missed;
        refreshed++;
      } else {
        const errs = errorsByAlias.get(alias) || [];
        const confirmedNotFound = errs.some((e) => e?.type === 'NOT_FOUND');
        if (confirmedNotFound) {
          it.checkedAt = nowIso;
          if (it.status === 'gone') {
            delete it.missed;
          } else {
            const missed = (it.missed || 0) + 1;
            if (missed >= goneAfter) {
              newlyGone++;
              it.status = 'gone';
              it.starsPerWeek = null;
              it.score = 0;
              delete it.missed;
            } else {
              it.missed = missed;
            }
          }
        } else {
          // Transient / partial GraphQL error or unexplained null: keep previous item untouched.
          partialErrors++;
        }
      }
    }
  });

  const keptItems = suspiciousNewKeys.size
    ? items.filter((it) => !suspiciousNewKeys.has(it.key))
    : items;

  const byStatus = { active: 0, archived: 0, gone: 0 };
  for (const it of keptItems) byStatus[it.status] = (byStatus[it.status] || 0) + 1;

  if (failedBatches > 0 || partialErrors > 0) {
    report.push(`⚠ Tracked refresh: ${failedBatches}/${batches.length} batches failed, ${partialErrors} partial errors${lastError ? ` (${lastError.message})` : ''} (kept previous for failed items)`);
  }
  report.push(`✓ Tracked catalog        ${keptItems.length} items (${refreshed} refreshed in ${apiCalls} GraphQL calls; ${byStatus.active} active, ${byStatus.archived} archived, ${byStatus.gone} gone${suspiciousNewKeys.size ? `, ${suspiciousNewKeys.size} suspicious skipped` : ''})`);

  return {
    tracked: { updatedAt: nowIso, items: keptItems.sort((a, b) => a.key.localeCompare(b.key)) },
    refreshed,
    gone: newlyGone,
    droppedSuspicious: suspiciousNewKeys.size,
    failedBatches,
    partialErrors,
    apiCalls,
  };
}

/** Merges new finds and refreshes all GitHub-backed tracked items in one step. */
export async function updateTracked({
  prev = { updatedAt: null, items: [] },
  daily = { days: [] },
  cli = [],
  app = [],
  seen = {},
  ecosystem = null,
  excludeRepos = excludedRepos(),
  graphql = null,
  token = '',
  now = Date.now(),
  report = [],
  batchSize = TRACKING.batchSize,
  concurrency = TRACKING.concurrency,
  goneAfter = TRACKING.goneAfter,
  goneRecheckDays = TRACKING.goneRecheckDays,
  dailyDays = TRACKING.dailyStarDays,
}) {
  const merged = mergeTracked({ prev, daily, cli, app, seen, ecosystem, excludeRepos, now });
  const refreshed = await refreshTracked({
    tracked: merged.tracked,
    graphql,
    token,
    now,
    report,
    batchSize,
    concurrency,
    goneAfter,
    goneRecheckDays,
    dailyDays,
  });
  return {
    ...refreshed,
    added: Math.max(0, merged.added - refreshed.droppedSuspicious),
  };
}
