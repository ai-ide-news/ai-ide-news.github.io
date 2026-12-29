// Auto-discovers trending open-source AI coding tools (agents, CLIs, IDEs, editor extensions)
// via the GitHub Search API, so the site grows beyond the hand-curated list in sources.mjs.
// A repo qualifies only if it looks like an actual coding tool (not a skill pack, guide, MCP
// server or proxy), is actively maintained and ships real GitHub Releases we can show.
import { TOOLS, DISCOVERY, DAILY } from './sources.mjs';
import { isSuspiciousRepo } from './daily.mjs';

const DAY = 86400e3;
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);

// What counts as "our niche": the description has to say it's a coding agent / AI editor.
const POSITIVE = /\b(ai|llm|agentic|autonomous)\b.*\b(cod(e|ing)|programm\w*|software engineer\w*|developer)\b.*\b(agent|assistant|editor|ide|cli|copilot|pair[- ]program\w*)\b|\bcoding (agent|assistant|cli)\b|\bagentic (ide|coding|engineering|editor)\b|\bai (code|coding) (editor|ide|agent|assistant)\b|\b(agent|assistant)\b.*\b(in|for) (your|the) terminal\b|\bterminal\b.*\b(coding|ai) agent\b|\bpair program\w*\b.*\b(ai|llm)\b|\bcode assistant\b/i;
// Things that live in the ecosystem but aren't tools with a changelog worth tracking here.
const NEGATIVE = /\bawesome\b|\bskills?\b|\bguides?\b|tutorial|\btips\b|best[- ]practice|\bprompts?\b|system prompt|\bmcp( server|[- ]toolkit)?\b|\bproxy\b|\bgateway\b|\brouter\b|\btoken (usage|cost|consumption)|\bcourses?\b|\bbook\b|\blist of\b|\bcollection\b|\bcurated\b|\bhandbook\b|\bcheat ?sheet|\bwrapper\b|\bmonitor\b|\bdashboard\b|\bhistory viewer|\bguard\b|\bhook\b|\bmemory\b|\bcontext (engine|gateway)\b|\bbenchmark|\bdataset|\bpaper\b|\bresearch\b|教程|合集|中转|\bobservability\b|\bevals?\b|\bworkshop\b|\btemplates?\b|\brules\b|claude\.md|\bweb ui\b|menu bar|\bnotch\b|\bharness for\b|(terminal|window) manager|\bdeploy|\bintercept|\bvideo\b|\bavatar\b|\bslides?\b|\bkanban\b|\bannotate|\bturbocharge|\bport of\b|\bbridge\b/i;
// "…for your coding agent" / "works with Claude Code, Codex…" → a companion utility, not a tool itself.
const COMPANION = /\b(for|to|with|from|your|any|every|other|of) (ai |local ai |the |all )?(ai )?(coding agents?|ai coding assistants?)\b|\bcoding agents'|\breview (ai )?coding|claude code\b.*\b(codex|cursor|gemini)/i;
const STRONG = /\bagentic ide\b|\bai (code )?editor\b/i;

const CATEGORY = (r) => {
  const s = `${r.description} ${(r.topics || []).join(' ')}`.toLowerCase();
  if (/vs ?code|vscode-extension|xcode|jetbrains|neovim|nvim|emacs|\bextension\b|\bplugin\b/.test(s)) return 'extension';
  if (/\bdesktop\b|\belectron\b|\btauri\b|\bmacos app\b/.test(s)) return 'desktop';
  if (/\bide\b|\beditor\b|\bworkspace\b/.test(s)) return 'ide';
  return 'cli';
};

const ACRONYMS = new Set(['ai', 'cli', 'ide', 'gui', 'swe', 'llm', 'ui', 'tui']);
const pretty = (r) => DISCOVERY.names[r.full_name.toLowerCase()]
  || (/[A-Z]/.test(r.name) ? r.name : r.name.split(/[-_]/).filter(Boolean).map((w) => (ACRONYMS.has(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1))).join(' '));

// Stable, readable accent derived from the repo name.
const colorFor = (s) => {
  let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `hsl(${h % 360} 70% 62%)`;
};

/** Returns candidate repos (search results) that pass the niche filter, best first. */
export async function searchCandidates(get, ghHeaders) {
  const pushed = iso(Date.now() - DISCOVERY.maxIdleDays * DAY);
  const created = iso(Date.now() - 180 * DAY);
  const known = new Set(TOOLS.filter((t) => t.github).map((t) => t.github.toLowerCase()));
  const deny = new Set(DISCOVERY.deny.map((s) => s.toLowerCase()));
  const base = `stars:>${DISCOVERY.minStars} pushed:>${pushed} archived:false fork:false`;
  const queries = [
    ...DISCOVERY.topics.map((t) => `topic:${t} ${base}`),
    `"coding agent" in:description ${base}`,
    `"AI code editor" in:description ${base}`,
    `"agentic IDE" in:description ${base}`,
    `"coding assistant" in:description ${base}`,
    // Rising: young repos gaining stars fast.
    `"coding agent" in:description created:>${created} stars:>${Math.round(DISCOVERY.minStars / 2)} archived:false fork:false`,
  ];
  const seen = new Map();
  for (const q of queries) { // sequential: the Search API allows ~30 req/min
    const res = await get(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100`, { json: true, headers: ghHeaders() });
    for (const r of res.items || []) seen.set(r.full_name.toLowerCase(), r);
  }
  return [...seen.values()].filter((r) => {
    const key = r.full_name.toLowerCase();
    if (known.has(key) || deny.has(key)) return false;
    if (DISCOVERY.allow.some((a) => a.toLowerCase() === key)) return true;
    const desc = r.description || '';
    if (r.stargazers_count < DISCOVERY.minStars) return false;
    if (STRONG.test(desc)) return !NEGATIVE.test(desc);
    return POSITIVE.test(desc) && !NEGATIVE.test(`${desc} ${r.name}`) && !COMPANION.test(desc);
  });
}

/** Turns a qualifying repo into a tool entry shaped like those in sources.mjs. */
export function toTool(r) {
  let domain = null;
  try { if (r.homepage) domain = new URL(r.homepage).hostname.replace(/^www\./, ''); } catch {}
  return {
    id: `gh-${r.full_name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name: pretty(r), vendor: r.owner.login, category: CATEGORY(r),
    site: r.homepage && /^https?:/.test(r.homepage) ? r.homepage : r.html_url,
    domain, avatar: r.owner.avatar_url, color: colorFor(r.full_name),
    blurb: (r.description || '').replace(/\s+/g, ' ').trim(),
    github: r.full_name, discovered: true,
    createdAt: r.created_at,
  };
}

// ── Broader daily CLI & application discovery ──────────────
// Finds AI developer CLIs/terminal tools and AI desktop/web/mobile apps with lower star bars for young repos.
const DAILY_AI = /\b(ai|llms?|agents?|agentic|claude|codex|cursor|copilot|gemini|opencode|ollama|openai|anthropic|deepseek|vlm|coding agent|local model)\b/i;
const CLI_SIGNAL = /\b(cli|tui|terminal|command[- ]line|shell|tmux)\b/i;
const APP_STRONG = /\b(desktop app|macos app|windows app|native app|web app|mobile app|ios app|android app|swiftui|tauri|electron|gui client|desktop studio|local ai studio|desktop inspector|obsidian)\b/i;
const APP_SIGNAL = /\b(desktop|macos|ios|android|gui|workbench|workspace|dashboard|studio|control plane|mission control|menu ?bar)\b/i;
// Exclude non-tool repos: lists, courses, papers, skill packs, MCP servers, proxy/account spam and unrelated consumer apps.
const DAILY_EXCLUDE = /\bawesome\b|\bcurated list\b|\blist of\b|\bcollection of\b|\btutorials?\b|\bcourses?\b|\bcurriculum\b|\bworkshop\b|\bhandbook\b|\bcheat ?sheet|\btextbook\b|\bebook\b|\broadmap\b|\binterview\b|\bstudy guide\b|\bpractical guide\b|\bguide to\b|\bpaper\b|\barxiv\b|\bconference\b|\bbenchmarks?\b|\bdatasets?\b|\bsystem prompts?\b|\bboilerplate\b|\bstarter template\b|\bauto[- ]register\b|\bapi proxy\b|\bproxy wrapper\b|\bnovel downloader\b|\bmastering suite\b|\bmultitrack audio\b|\bshort drama\b|\bmotion comic\b|\brss reader\b|\bjob search\b|\bstudy copilot\b|\bcanvas students\b|\bgame engine\b|\bgame ui\b|\bphoto ai\b|\bvideostudio\b|\busdt\b|\bvirtual cards?\b|\bcracked\b|\bkeygen\b|教程|合集|指南|课程|论文|卡网|发卡|小说下载|字幕|桌宠|技能|đa tài khoản/i;
const SKILL_OR_MCP = /\bmcp server\b|\bmodel context protocol server\b|\bstdio mcp\b|\bagent skills?\b|\bskill\.md\b|\bclaude(-code)?-skills?\b|\bskills? for\b/i;
const TOOL_MANAGER = /\b(manager|sync|orchestrat\w*|dashboard|workspace|studio|harness|runner)\b/i;

function meetsDailyStars(r, cfg, now) {
  const ageDays = Math.max(0, (now - Date.parse(r.created_at)) / DAY);
  if (ageDays <= cfg.freshDays) return r.stargazers_count >= cfg.freshMinStars;
  if (ageDays <= cfg.youngDays) return r.stargazers_count >= cfg.youngMinStars;
  return r.stargazers_count >= cfg.minStars;
}

export function buildDailyQuery(spec, cfg, now) {
  if (spec.window === 'fresh') return `${spec.q} created:>${iso(now - cfg.freshDays * DAY)} stars:>=${cfg.freshMinStars} archived:false fork:false`;
  if (spec.window === 'young') return `${spec.q} created:>${iso(now - cfg.youngDays * DAY)} stars:>=${cfg.youngMinStars} archived:false fork:false`;
  return `${spec.q} stars:>=${cfg.minStars} pushed:>${iso(now - cfg.maxIdleDays * DAY)} archived:false fork:false`;
}

/** Classifies a GitHub repo into at most one of 'cli' or 'app', or null if excluded. */
export function classifyDailyRepo(r, { now = Date.now(), skipRepos = new Set(), known, allowCli, allowApp, denyCli, denyApp } = {}) {
  const key = r.full_name?.toLowerCase();
  if (!key || r.fork || r.archived) return null;
  const knownSet = known || new Set(TOOLS.filter((t) => t.github).map((t) => t.github.toLowerCase()));
  if (knownSet.has(key) || skipRepos.has(key)) return null;
  const aCli = allowCli || new Set((DAILY.cli.allow || []).map((s) => s.toLowerCase()));
  const aApp = allowApp || new Set((DAILY.app.allow || []).map((s) => s.toLowerCase()));
  const dCli = denyCli || new Set((DAILY.cli.deny || []).map((s) => s.toLowerCase()));
  const dApp = denyApp || new Set((DAILY.app.deny || []).map((s) => s.toLowerCase()));
  if (aCli.has(key) && !dCli.has(key)) return 'cli';
  if (aApp.has(key) && !dApp.has(key)) return 'app';
  if (!r.language) return null; // skips README-only lists, guides and SEO spam
  const desc = (r.description || '').replace(/\s+/g, ' ').trim();
  if (desc.length < 15 || isSuspiciousRepo(r)) return null;
  const text = `${r.name} ${desc} ${(r.topics || []).join(' ')}`;
  if (!DAILY_AI.test(text) || DAILY_EXCLUDE.test(text)) return null;
  const isManager = TOOL_MANAGER.test(desc);
  if (/(^|[-_])(mcp|skills?)($|[-_])/i.test(r.name) && !isManager) return null;
  if (SKILL_OR_MCP.test(text) && !isManager) return null;

  const canApp = !dApp.has(key) && meetsDailyStars(r, DAILY.app, now);
  const canCli = !dCli.has(key) && meetsDailyStars(r, DAILY.cli, now);
  if (APP_STRONG.test(text)) return canApp ? 'app' : null;
  if (CLI_SIGNAL.test(text)) return canCli ? 'cli' : null;
  if (APP_SIGNAL.test(text)) return canApp ? 'app' : null;
  return null;
}

const prettyDaily = (r, type) => DAILY[type]?.names?.[r.full_name.toLowerCase()] || pretty(r);

function toDailyRepo(r, type, now) {
  const id = r.full_name.toLowerCase();
  const ageDays = Math.max(1, (now - Date.parse(r.created_at)) / DAY);
  return {
    id,
    name: prettyDaily(r, type),
    owner: r.owner?.login || r.full_name.split('/')[0],
    avatar: r.owner?.avatar_url || null,
    description: (r.description || '').replace(/\s+/g, ' ').trim(),
    url: r.html_url || `https://github.com/${r.full_name}`,
    homepage: r.homepage && /^https?:/.test(r.homepage) ? r.homepage : null,
    repo: r.full_name,
    language: r.language || null,
    license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : null,
    topics: (r.topics || []).slice(0, 8),
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    createdAt: r.created_at || null,
    pushedAt: r.pushed_at || null,
    score: Math.round((r.stargazers_count / ageDays) * 7),
  };
}

/** Searches GitHub for AI CLIs/terminal tools and AI developer apps. Sequential and rate-limited. */
export async function searchDailyTools({ get, ghHeaders, now = Date.now(), report = [], skipRepos = new Set(), delayMs = 2100 }) {
  const raw = new Map();
  const failed = new Set();
  let calls = 0;

  for (const type of ['cli', 'app']) {
    const cfg = DAILY[type];
    let ok = 0;
    let lastErr = null;
    for (const spec of cfg.queries) {
      if (calls++ && delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));
      const q = buildDailyQuery(spec, cfg, now);
      try {
        const res = await get(`https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=50`, { json: true, headers: ghHeaders() });
        for (const r of res.items || []) if (r?.full_name) raw.set(r.full_name.toLowerCase(), r);
        ok++;
      } catch (e) { lastErr = e; }
    }
    for (const repo of cfg.allow || []) {
      const k = repo.toLowerCase();
      if (raw.has(k)) continue;
      try {
        const r = await get(`https://api.github.com/repos/${repo}`, { json: true, headers: ghHeaders() });
        if (r?.full_name) raw.set(r.full_name.toLowerCase(), r);
      } catch { /* ignore unavailable allow-list repo */ }
    }
    if (lastErr) {
      if (ok === 0) failed.add(type);
      report.push(`⚠ Daily ${type === 'cli' ? 'CLIs' : 'apps'}: ${lastErr.message} (${ok}/${cfg.queries.length} queries succeeded)`);
    }
  }

  const known = new Set(TOOLS.filter((t) => t.github).map((t) => t.github.toLowerCase()));
  const opts = {
    now, skipRepos, known,
    allowCli: new Set((DAILY.cli.allow || []).map((s) => s.toLowerCase())),
    allowApp: new Set((DAILY.app.allow || []).map((s) => s.toLowerCase())),
    denyCli: new Set((DAILY.cli.deny || []).map((s) => s.toLowerCase())),
    denyApp: new Set((DAILY.app.deny || []).map((s) => s.toLowerCase())),
  };
  const cli = [], app = [];
  for (const r of raw.values()) {
    const type = classifyDailyRepo(r, opts);
    if (type === 'cli') cli.push(toDailyRepo(r, 'cli', now));
    else if (type === 'app') app.push(toDailyRepo(r, 'app', now));
  }
  cli.sort((a, b) => b.stars - a.stars);
  app.sort((a, b) => b.stars - a.stars);
  if (!failed.has('cli')) report.push(`✓ Daily CLIs             ${cli.length} qualifying repos`);
  if (!failed.has('app')) report.push(`✓ Daily apps             ${app.length} qualifying repos`);
  return { cli, app, failed };
}
