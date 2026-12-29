// Agent Skills and MCP servers: the add-ons people plug into their AI coding tools.
// Both lists come from the GitHub Search API (real repos, ranked by star velocity like trending tools);
// the MCP page also lists what was just published to the official MCP Registry.
import { TOOLS, ECOSYSTEM } from './sources.mjs';
import { isSuspiciousRepo } from './daily.mjs';

const DAY = 86400e3;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

const AI = /\b(ai|llm|agents?|agentic|claude|codex|cursor|copilot|gemini|opencode|windsurf|kiro|cline|amp|goose)\b/i;
const DIRECTORY = /\bawesome\b|\bcurated\b|\blist of\b|\bcollection of\b|\bdirectory\b|\bmarketplace\b|\bregistry\b|\bcatalog\b/i;
const LEARN = /\bbeginners?\b|curriculum|tutorial|\bcourse\b|\bguide\b|\bworkshop\b/i;

const KINDS = {
  skills: {
    match: (s) => /\bskills?\b|skill\.md/i.test(s) && AI.test(s),
    kind: (s) => (DIRECTORY.test(s) ? 'directory' : /\bskills\b|\blibrary\b|\bpack\b|\bplugins\b|\bframework\b/i.test(s) ? 'pack' : 'skill'),
    queries: (base) => [
      ...ECOSYSTEM.skills.topics.map((t) => `topic:${t} ${base}`),
      `"agent skills" in:description ${base}`,
      `"agent skill" in:description ${base}`,
      `"claude skills" in:description ${base}`,
      `"SKILL.md" in:description,readme ${base}`,
      `"Claude Code skills" in:description ${base}`,
      `"Codex skills" in:description ${base}`,
    ],
  },
  mcp: {
    match: (s) => /\bmcp\b|model context protocol/i.test(s),
    kind: (s) => (DIRECTORY.test(s) || LEARN.test(s) ? 'directory'
      : /\bsdk\b|\bframework\b|\blibrary\b|\bbuild(ing)? (mcp|model context)|\bclients?\b|\bgateway\b|\bproxy\b|\binspector\b|\bdebug|\btesting\b|\brouter\b/i.test(s) ? 'infra' : 'server'),
    queries: (base) => [
      ...ECOSYSTEM.mcp.topics.map((t) => `topic:${t} ${base}`),
      `"MCP server" in:description ${base}`,
      `"model context protocol" in:description ${base}`,
      `"MCP tools" in:description ${base}`,
    ],
  },
};

const ACRONYMS = new Set(['ai', 'mcp', 'cli', 'ide', 'ui', 'llm', 'sdk', 'api', 'db', 'sql', 'aws', 'ui']);
const pretty = (r) => ECOSYSTEM.names[r.full_name.toLowerCase()]
  || (/[A-Z]/.test(r.name) ? r.name : r.name.split(/[-_.]/).filter(Boolean).map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' '));

// Keep curated repos in the list and move any with `after` directly below that repo in the default order.
export function placeCurated(list, curated = []) {
  for (const c of curated) {
    if (!c.after) continue;
    const id = c.repo.toLowerCase(), after = c.after.toLowerCase();
    const from = list.findIndex((r) => r.id === id);
    if (from < 0) continue;
    const targetAt = list.findIndex((r) => r.id === after);
    if (targetAt < 0 || targetAt === from - 1) continue;
    const [item] = list.splice(from, 1);
    const to = list.findIndex((r) => r.id === after);
    list.splice(to + 1, 0, item);
  }
  return list;
}

function starVelocity(history, now) {
  const recent = history.filter(([d]) => now - Date.parse(d) <= 8 * DAY);
  if (recent.length < 2) return null;
  const [d0, s0] = recent[0], [d1, s1] = recent[recent.length - 1];
  const days = (Date.parse(d1) - Date.parse(d0)) / DAY;
  return days >= 1 ? Math.round(((s1 - s0) / days) * 7) : null;
}

async function searchKind(type, get, ghHeaders, prev, now, skip = new Set(), { ledger = null, collector = null, delayMs = 2100 } = {}) {
  const cfg = ECOSYSTEM[type], spec = KINDS[type];
  const base = `stars:>${cfg.minStars} pushed:>${iso(now - cfg.maxIdleDays * DAY)} archived:false fork:false`;
  const known = new Set(TOOLS.filter((t) => t.github).map((t) => t.github.toLowerCase()));
  const deny = new Set(cfg.deny.map((s) => s.toLowerCase()));
  const curated = cfg.curated || [];
  const curatedById = new Map(curated.map((c) => [c.repo.toLowerCase(), c]));
  const seen = new Map(), niche = new Set();
  const appBase = base.replace(`stars:>${cfg.minStars}`, `stars:>${ECOSYSTEM.apps.minStars}`);
  const word = type === 'mcp' ? 'mcp' : 'skill';
  const queries = [...spec.queries(base).map((q) => [q, 100]), ...ECOSYSTEM.apps[type].map((a) => [`${a} ${word} in:name,description ${appBase}`, 30, true])];
  for (const [q, per, isApp] of queries) { // sequential and spaced: the Search API allows ~30 req/min
    if (seen.size && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
    const res = await get(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${per}`, { json: true, headers: ghHeaders() });
    for (const r of res.items || []) { const k = r.full_name.toLowerCase(); seen.set(k, r); if (isApp) niche.add(k); }
  }
  // Curated repos don't have to match a search query; fetch their metadata directly when search missed them.
  for (const [key, c] of curatedById) {
    if (seen.has(key)) continue;
    try {
      const r = await get(`https://api.github.com/repos/${c.repo}`, { json: true, headers: ghHeaders() });
      if (r?.full_name && r.full_name.toLowerCase() === key) seen.set(key, r);
    } catch { /* fall back to the previous entry below */ }
  }
  const today = iso(now);
  const nowIso = new Date(now).toISOString();
  const prevById = new Map((prev || []).map((d) => [d.id, d]));
  const list = [...seen.values()]
    .filter((r) => {
      const key = r.full_name.toLowerCase();
      if (curatedById.has(key)) return true;
      if (known.has(key) || deny.has(key) || skip.has(key) || isSuspiciousRepo(r)) return false;
      return spec.match(`${r.description || ''} ${r.name}`);
    })
    .map((r) => {
      const id = r.full_name.toLowerCase();
      const c = curatedById.get(id);
      const old = prevById.get(id);
      const stars = [...(old?.stars || []).filter(([d]) => d !== today && now - Date.parse(d) < 31 * DAY), [today, r.stargazers_count]];
      const velocity = starVelocity(stars, now);
      const ageDays = Math.max(30, (now - Date.parse(r.created_at)) / DAY);
      const desc = c?.description || (r.description || '').replace(/\s+/g, ' ').trim();
      return {
        id, name: c?.name || pretty(r), owner: r.owner.login, avatar: r.owner.avatar_url, repo: r.full_name, url: r.html_url,
        homepage: r.homepage && /^https?:/.test(r.homepage) ? r.homepage : null,
        description: desc, kind: spec.kind(`${desc} ${r.name}`),
        language: r.language || null, license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : null,
        topics: (r.topics || []).slice(0, 8), count: r.stargazers_count, forks: r.forks_count,
        createdAt: r.created_at, pushedAt: r.pushed_at,
        firstSeen: ledger?.[`repo:${id}`] || old?.firstSeen || nowIso,
        stars, starsPerWeek: velocity, score: velocity ?? Math.round((r.stargazers_count / ageDays) * 7),
      };
    });
  for (const [key, c] of curatedById) {
    if (list.some((r) => r.id === key) || !prevById.has(key)) continue;
    const old = prevById.get(key);
    list.push({ ...old, firstSeen: ledger?.[`repo:${key}`] || old.firstSeen, ...(c.name ? { name: c.name } : {}), ...(c.description ? { description: c.description } : {}) });
  }
  const ranked = list.sort((a, b) => b.score - a.score);
  // Hand uncapped qualifying candidates to the daily ledger before applying the display cap.
  if (collector) collector[type] = ranked;
  return placeCurated(ranked.filter((r, i) => i < cfg.max || niche.has(r.id) || curatedById.has(r.id)), curated);
}

// The official MCP Registry lists servers alphabetically, so read the whole recent window and sort it.
async function fetchRegistry(get, now, collector = null) {
  const since = new Date(now - ECOSYSTEM.mcp.registryDays * DAY).toISOString();
  const out = new Map();
  let cursor = '';
  let page = 0;
  for (; page < 30; page++) {
    const res = await get(`https://registry.modelcontextprotocol.io/v0/servers?limit=100&version=latest&updated_since=${encodeURIComponent(since)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`, { json: true });
    for (const { server: s, _meta } of res.servers || []) {
      const m = _meta?.['io.modelcontextprotocol.registry/official'] || {};
      if (m.status && m.status !== 'active') continue;
      out.set(s.name, {
        name: s.name, title: s.title || s.name.split('/').pop(), description: (s.description || '').replace(/\s+/g, ' ').trim(),
        version: s.version, publishedAt: m.publishedAt || m.updatedAt,
        url: s.websiteUrl || s.repository?.url || null, repo: s.repository?.url || null,
        remote: !!s.remotes?.length, packages: [...new Set((s.packages || []).map((p) => p.registryType || p.registry_type).filter(Boolean))],
        // What the detail page needs to show install commands.
        pkgs: (s.packages || []).slice(0, 4).map((p) => ({
          type: p.registryType || p.registry_type, id: p.identifier || p.name, version: p.version || null, transport: p.transport?.type || null,
          env: (p.environmentVariables || p.environment_variables || []).slice(0, 10).map((e) => ({ name: e.name, required: !!e.isRequired, secret: !!e.isSecret, description: (e.description || '').slice(0, 160) })),
        })).filter((p) => p.type && p.id),
        remotes: (s.remotes || []).slice(0, 3).map((r) => ({ type: r.type || r.transport_type, url: r.url })).filter((r) => r.url),
      });
    }
    cursor = res.metadata?.nextCursor;
    if (!cursor) break;
  }
  const servers = [...out.values()].filter((s) => s.publishedAt).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  if (collector) collector.registry = servers;
  return { fetchedAt: new Date(now).toISOString(), days: ECOSYSTEM.mcp.registryDays, total: servers.length, capped: !!cursor, servers: servers.slice(0, 60) };
}

// The most-installed individual skills and servers, from the catalogs agents install from — most of these live inside
// bigger repos or are hosted services, so the GitHub repo search above never sees them.
// Skills: claude-plugins.dev (every SKILL.md on GitHub, by installs). MCP: Smithery's registry (by use count).
const POPULAR = 100, POPULAR_PAGES = 2;
async function fetchPopularSkills(get) {
  const skills = [];
  for (let p = 0; p < POPULAR_PAGES; p++) {
    const res = await get(`https://claude-plugins.dev/api/skills?limit=${POPULAR}&offset=${p * POPULAR}`, { json: true });
    skills.push(...(res.skills || []));
    if ((res.skills || []).length < POPULAR) break;
  }
  return [...new Map(skills.map((s) => [s.namespace || s.id, s])).values()].filter((s) => s.installs > 0 && s.sourceUrl).map((s) => ({
    id: s.namespace || s.id, name: s.name, owner: s.author || s.metadata?.repoOwner || '',
    repo: s.metadata?.repoOwner && s.metadata?.repoName ? `${s.metadata.repoOwner}/${s.metadata.repoName}` : null,
    url: s.sourceUrl, description: (s.description || '').replace(/\s+/g, ' ').trim(),
    installs: s.installs, stars: s.stars ?? null, updatedAt: s.updatedAt || s.createdAt || null,
  }));
}
async function fetchPopularServers(get) {
  const servers = [];
  for (let p = 1; p <= POPULAR_PAGES; p++) {
    const res = await get(`https://registry.smithery.ai/servers?pageSize=${POPULAR}&page=${p}`, { json: true });
    servers.push(...(res.servers || []));
    if (p >= (res.pagination?.totalPages || 1)) break;
  }
  return [...new Map(servers.map((s) => [s.qualifiedName, s])).values()].filter((s) => !s.unlisted && !s.inactive && s.useCount > 0).map((s) => ({
    id: s.qualifiedName, name: s.displayName || s.qualifiedName, owner: s.namespace || '',
    url: `https://smithery.ai/servers/${s.qualifiedName}`, homepage: s.homepage || null, icon: s.iconUrl || null,
    description: (s.description || '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\s+/g, ' ').trim(),
    uses: s.useCount, verified: !!s.verified, remote: !!s.remote, createdAt: s.createdAt || null,
  })).sort((a, b) => b.uses - a.uses);
}

/** Returns { skills, mcp, registry, skillsTop, mcpTop }; each part falls back to the previous snapshot on failure. */
export async function fetchEcosystem({ get, ghHeaders, prev = {}, now = Date.now(), report = [], seen = null, collector = null, delayMs = 2100 }) {
  const out = { ...prev };
  for (const type of ['skills', 'mcp']) {
    try {
      // A skill repo that only mentions MCP in passing stays on the Skills page.
      const skillPool = collector?.skills || out.skills || [];
      const skip = new Set(type === 'mcp' ? skillPool.filter((r) => !/\bmcp server|model context protocol/i.test(r.description)).map((r) => r.id) : []);
      out[type] = await searchKind(type, get, ghHeaders, prev[type], now, skip, { ledger: seen, collector, delayMs });
      report.push(`✓ ${type === 'mcp' ? 'MCP servers' : 'Agent Skills'}${' '.repeat(type === 'mcp' ? 12 : 11)}${out[type].length} repos`);
    } catch (e) {
      collector?.failed?.add(type);
      report.push(`⚠ ${type === 'mcp' ? 'MCP servers' : 'Agent Skills'}: ${e.message} (kept previous)`);
    }
  }
  try {
    out.registry = await fetchRegistry(get, now, collector);
    report.push(`✓ MCP Registry           ${out.registry.total} servers updated in ${out.registry.days} days`);
  } catch (e) {
    collector?.failed?.add('registry');
    report.push(`⚠ MCP Registry: ${e.message} (kept previous)`);
  }
  try {
    out.skillsTop = await fetchPopularSkills(get);
    if (collector) collector.skillsTop = out.skillsTop;
    report.push(`✓ Most-installed skills  ${out.skillsTop.length} from claude-plugins.dev`);
  } catch (e) {
    collector?.failed?.add('skillsTop');
    report.push(`⚠ Most-installed skills: ${e.message} (kept previous)`);
  }
  try {
    out.mcpTop = await fetchPopularServers(get);
    if (collector) collector.mcpTop = out.mcpTop;
    report.push(`✓ Most-used MCP servers  ${out.mcpTop.length} from Smithery`);
  } catch (e) {
    collector?.failed?.add('mcpTop');
    report.push(`⚠ Most-used MCP servers: ${e.message} (kept previous)`);
  }
  return out;
}
