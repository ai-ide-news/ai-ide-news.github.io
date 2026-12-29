// Official public leaderboard fetchers for benchmarks that lag in Epoch AI's zip.
// Every source uses a public, robots-permitted URL (JSON, CSV, YAML, or simple SSR HTML),
// a generic User-Agent with no personal/project details, a 20 s timeout, strict layout
// validation (throws on unrecognized layout instead of returning garbage), and isolated
// failure handling so one broken upstream never breaks the refresh or erases Epoch scores.

const UA = 'Mozilla/5.0 (compatible)';
const TIMEOUT_MS = 20000;

async function fetchText(url, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': UA, Accept: 'text/html,application/json,text/plain,text/csv,*/*' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.text();
}

async function fetchJson(url, fetchImpl = globalThis.fetch) {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': UA, Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`);
  return res.json();
}

function extractRsc(html) {
  const parts = [];
  const re = /self\.__next_f\.push\(\[1,"([\s\S]*?)"\]\)/g;
  let m;
  while ((m = re.exec(html))) {
    try { parts.push(JSON.parse(`"${m[1]}"`)); } catch { /* skip malformed chunk */ }
  }
  return parts.join('');
}

function parseCsvSimple(text) {
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; }
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(f); rows.push(row); row = []; f = '';
    } else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  if (!head || head.length < 2) return [];
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((k, i) => [k, r[i] ?? ''])));
}

function stripTags(html) {
  return html.replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ').trim();
}

function isoDate(s) {
  const m = String(s || '').match(/(?:^|[^0-9])(\d{4}-\d{2}-\d{2})(?:$|[^0-9])/);
  return m ? m[1] : undefined;
}

const EFFORT_WORDS = new Set(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'extra high', 'max', 'thinking', 'non-thinking', 'thinking high', 'thinking medium', 'thinking low', 'thinking max', 'xhigh thinking', 'high thinking']);

function normEffort(e) {
  if (!e) return undefined;
  const s = String(e).trim().toLowerCase().replace(/^thinking\s+/, '').replace(/\s+thinking$/, '');
  if (!s || s === 'unknown' || s === '—' || s === '-' || s === 'default') return undefined;
  if (s === 'extra high') return 'xhigh';
  if (s === 'non-thinking') return 'none';
  return s;
}

// Convert a human-readable leaderboard model label into a slug suitable for benchKey().
// Strips parenthetical effort/thinking/date annotations (returning effort separately) while
// preserving distinct model tiers (pro, max, flash, mini, nano, full, fallback, preview)
// and 4-digit snapshot tags (-1214, -1017, -0731, -0813, -0902, -0324, -2507).
export function normalizeDisplayModel(rawName, explicitEffort = undefined) {
  let name = String(rawName || '').replace(/\s+/g, ' ').trim();
  // Avoid slashes in display dates (e.g. "DeepSeek-R1-05/28" -> "DeepSeek-R1-0528") before stripping provider/
  name = name.replace(/(?<=-|\s)(\d{2})\/(\d{2})(?=$|\s|\))/g, '$1$2');
  // Strip OpenRouter-style "provider/" prefix (e.g. "anthropic/claude-fable-5.2")
  if (/^[a-z][a-z0-9_-]*\//i.test(name) && !/\(\d{2}\/\d{2}\)/.test(name)) {
    name = name.slice(name.indexOf('/') + 1);
  }
  let effort = normEffort(explicitEffort);
  let snapshotTag = '';

  // Handle trailing parenthetical annotations such as:
  //   "GPT-6.3 Astra (Max)", "Claude Opus 4.5 (High, 32k, 20251101)",
  //   "DeepSeek-V4.1-Flash (1214)", "DeepSeek-V4-Pro (High, 20260813)",
  //   "GPT-5.5 (xHigh, Codex harness)", "gemini-3.1-pro-preview (02/26)"
  const paren = name.match(/\s*\(([^)]+)\)\s*$/);
  if (paren) {
    const parts = paren[1].split(',').map((p) => p.trim()).filter(Boolean);
    let allConsumed = true;
    for (const part of parts) {
      const low = part.toLowerCase();
      if (EFFORT_WORDS.has(low) || /^(?:extra high|xhigh|high|medium|low|minimal|max)\s+effort$/.test(low)) {
        if (!effort) effort = normEffort(low.replace(/\s+effort$/, ''));
      } else if (/^\d+k$/i.test(low) || /harness$/i.test(low)) {
        if (!effort && /^\d+k$/i.test(low)) effort = low;
      } else if (low === 'preview') {
        snapshotTag = 'preview';
      } else if (/^20\d{6}$/.test(part)) {
        // Preserve MMDD snapshot date for DeepSeek V4/V4.1 family (where 0731/0813/1017/1214 are distinct models)
        if (/^deepseek-v4/i.test(name)) snapshotTag = part.slice(4);
      } else if (/^\d{4}$/.test(part)) {
        snapshotTag = part;
      } else if (/^\d{2}\/\d{2}$/.test(part)) {
        // e.g. "(02/26)" month/year display note
      } else {
        allConsumed = false;
      }
    }
    if (allConsumed) name = name.slice(0, paren.index).trim();
  }

  // Handle DeepSeek snapshot 8-digit dates before slugifying (e.g. DeepSeek-V4.1-Flash-20261214 -> deepseek-v4.1-flash-1214)
  name = name.replace(/^(deepseek-v\d(?:\.\d)?-(?:flash|pro))[- ]20\d{2}(\d{4})$/i, '$1-$2');
  // Avoid slashes in display dates (e.g. "DeepSeek-R1-05/28" -> "DeepSeek-R1-0528")
  name = name.replace(/(\d{2})\/(\d{2})\b/g, '$1$2');
  if (snapshotTag && !name.endsWith(`-${snapshotTag}`)) name = `${name}-${snapshotTag}`;

  // Normalize common leaderboard short names to canonical family prefixes
  let slug = name.toLowerCase()
    .replace(/^opus\s+(\d)/, 'claude opus $1')
    .replace(/^sonnet\s+(\d)/, 'claude sonnet $1')
    .replace(/^haiku\s+(\d)/, 'claude haiku $1')
    .replace(/^fable\s+(\d)/, 'claude fable $1')
    .replace(/^claude[- ](\d+(?:[.-]\d+)?)[- ](opus|sonnet|haiku)\b/, 'claude $2 $1')
    .replace(/^gemini\s+(neon|carbon|hydrogen|argon)\b/, 'gemini 4 $1')
    .replace(/^wonder$/, 'muse wonder')
    .replace(/^wonder full$/, 'muse wonder full')
    .replace(/\s+/g, '-')
    .replace(/\//g, '-');

  // Strip Scale-style "-thinking" / "-thinking-max" suffix on Claude 4.x models (never on Qwen3 Thinking models)
  const claudeThink = slug.match(/^(claude-(?:opus|sonnet|haiku)-4(?:[.-]\d+)?(?:-\d{8})?)-thinking(?:-(max|xhigh|high|medium|low))?$/);
  if (claudeThink) {
    slug = claudeThink[1];
    if (!effort) effort = claudeThink[2] || 'thinking';
  }

  return { model: slug, effort };
}

function parseJsonObjectAt(str, startIdx) {
  let depth = 0, inStr = false, esc = false;
  for (let i = startIdx; i < str.length; i++) {
    const ch = str[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return JSON.parse(str.slice(startIdx, i + 1));
    }
  }
  throw new Error('unterminated JSON object');
}

// ── 1. WebDev Arena via Hugging Face lmarena-ai/leaderboard-dataset (CC BY 4.0) ──
const HF_WEBDEV_BASE = 'https://datasets-server.huggingface.co/rows?dataset=lmarena-ai/leaderboard-dataset&config=webdev&split=latest';
export const SOURCE_WEBDEV = {
  id: 'arena-webdev',
  name: 'LMArena (WebDev Arena)',
  url: 'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset',
  licence: 'CC BY 4.0',
};

export function parseWebdevRows(rows) {
  if (!Array.isArray(rows) || !rows.length) throw new Error('arena-webdev: empty rows');
  const entries = [];
  for (const item of rows) {
    const r = item?.row || item;
    if (!r || typeof r !== 'object' || !('model_name' in r) || !('rating' in r)) {
      throw new Error('arena-webdev: unrecognized row layout');
    }
    if (r.category !== 'overall') continue;
    const value = Number(r.rating);
    if (!Number.isFinite(value) || value < 500 || value > 3500) continue;
    const { model, effort } = normalizeDisplayModel(r.model_name);
    if (!model) continue;
    entries.push({
      model,
      bench: 'webdev',
      value,
      source: SOURCE_WEBDEV.id,
      url: SOURCE_WEBDEV.url,
      date: isoDate(r.leaderboard_publish_date),
      effort,
    });
  }
  if (!entries.length) throw new Error('arena-webdev: no overall entries parsed');
  return entries;
}

export async function fetchWebdevArena(fetchImpl = globalThis.fetch) {
  const allRows = [];
  for (let offset = 0; offset < 1200; offset += 100) {
    const page = await fetchJson(`${HF_WEBDEV_BASE}&offset=${offset}&length=100`, fetchImpl);
    if (!page || !Array.isArray(page.rows)) throw new Error('arena-webdev: unrecognized HF API response');
    allRows.push(...page.rows);
    if (page.rows.length < 100 || (page.num_rows_total && allRows.length >= page.num_rows_total)) break;
  }
  return { source: SOURCE_WEBDEV, entries: parseWebdevRows(allRows) };
}

// ── 2. FrontierSWE V2 (frontierswe.com, robots.txt Allow: /) ──
export const SOURCE_FRONTIERSWE = {
  id: 'frontierswe',
  name: 'FrontierSWE V2',
  url: 'https://www.frontierswe.com/',
};

export function parseFrontierSweHtml(html) {
  const rsc = extractRsc(html);
  const marker = rsc.indexOf('"entries":{"abs"');
  if (marker < 0) throw new Error('frontierswe: unrecognized layout (missing entries.abs)');
  const objStart = rsc.indexOf('{', marker + 10);
  const entriesObj = parseJsonObjectAt(rsc, objStart);
  const meanList = entriesObj?.abs?.mean;
  if (!Array.isArray(meanList) || !meanList.length) throw new Error('frontierswe: missing abs.mean list');
  const entries = [];
  for (const e of meanList) {
    if (!e?.model || e.overall == null) continue;
    const raw = Number(e.overall);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;
    const { model, effort } = normalizeDisplayModel(e.model);
    entries.push({
      model,
      bench: 'fswe',
      value: raw / 100,
      source: SOURCE_FRONTIERSWE.id,
      url: SOURCE_FRONTIERSWE.url,
      effort,
    });
  }
  if (!entries.length) throw new Error('frontierswe: parsed 0 valid entries');
  return entries;
}

export async function fetchFrontierSwe(fetchImpl = globalThis.fetch) {
  const html = await fetchText(SOURCE_FRONTIERSWE.url, fetchImpl);
  return { source: SOURCE_FRONTIERSWE, entries: parseFrontierSweHtml(html) };
}

// ── 3. DeepSWE v1.1 (deepswe.datacurve.ai/artifacts/v1.1/leaderboard-live.json, robots.txt Allow: /) ──
export const SOURCE_DEEPSWE = {
  id: 'deepswe',
  name: 'DeepSWE v1.1 (Datacurve)',
  url: 'https://deepswe.datacurve.ai/',
};
const DEEPSWE_JSON_URL = 'https://deepswe.datacurve.ai/artifacts/v1.1/leaderboard-live.json';

export function parseDeepSweJson(data) {
  const rows = data?.rows;
  if (!Array.isArray(rows) || !rows.length) throw new Error('deepswe: unrecognized JSON layout (missing rows)');
  const entries = [];
  for (const r of rows) {
    if (!r?.model || r.pass_at_1 == null) continue;
    const value = Number(r.pass_at_1);
    if (!Number.isFinite(value) || value < 0 || value > 1) continue;
    entries.push({
      model: String(r.model).trim(),
      bench: 'dswe',
      value,
      source: SOURCE_DEEPSWE.id,
      url: SOURCE_DEEPSWE.url,
      date: isoDate(r.finished_at),
      effort: normEffort(r.reasoning_effort),
    });
  }
  if (!entries.length) throw new Error('deepswe: parsed 0 valid entries');
  return entries;
}

export async function fetchDeepSwe(fetchImpl = globalThis.fetch) {
  const data = await fetchJson(DEEPSWE_JSON_URL, fetchImpl);
  return { source: SOURCE_DEEPSWE, entries: parseDeepSweJson(data) };
}

// ── 4. ARC Prize (ARC-AGI-1 & ARC-AGI-2, arcprize.org/leaderboard, robots.txt Allow: /) ──
export const SOURCE_ARCPRIZE = {
  id: 'arcprize',
  name: 'ARC Prize Leaderboard',
  url: 'https://arcprize.org/leaderboard',
};

export function parseArcPrizeHtml(html) {
  const rsc = extractRsc(html);
  if (!rsc.includes('v2_Semi_Private') && !rsc.includes('v1_Semi_Private')) {
    throw new Error('arcprize: unrecognized layout (missing Semi_Private datasets)');
  }
  // Map every modelId (primary + otherEfforts) to its clean display name and effort level
  const idInfo = new Map();
  const groupRe = /\{"benchmark":"v[12]_Semi_Private","groupKey":"(?:\\.|[^"\\])*","name":"([^"]+)","providerName":"([^"]+)","modelId":"([^"]+)","otherEfforts":(\[[^\]]*\]),"effort":"([^"]*)"/g;
  let m;
  while ((m = groupRe.exec(rsc))) {
    const [, name, , primaryId, othersRaw, primaryEffort] = m;
    if (/human/i.test(name)) continue;
    idInfo.set(primaryId, { name, effort: normEffort(primaryEffort) });
    try {
      for (const o of JSON.parse(othersRaw)) {
        if (o?.modelId) idInfo.set(o.modelId, { name, effort: normEffort(o.effort) });
      }
    } catch { /* skip malformed otherEfforts */ }
  }

  const evalRe = /\{"datasetId":"(v[12]_Semi_Private)","modelId":"([^"]+)","score":([0-9.]+)(?:,"costPerTask":[0-9.eE+-]+)?(?:,"resultsUrl":"([^"]*)")?/g;
  const entries = [];
  while ((m = evalRe.exec(rsc))) {
    const [, datasetId, modelId, scoreStr, resultsUrl] = m;
    const info = idInfo.get(modelId);
    if (!info) continue; // skip unmapped / human panel baselines
    const value = Number(scoreStr);
    if (!Number.isFinite(value) || value < 0 || value > 1) continue;
    const { model, effort } = normalizeDisplayModel(info.name, info.effort);
    entries.push({
      model,
      bench: datasetId === 'v2_Semi_Private' ? 'arc2' : 'arc1',
      value,
      source: SOURCE_ARCPRIZE.id,
      url: resultsUrl ? `https://arcprize.org${resultsUrl}` : SOURCE_ARCPRIZE.url,
      effort,
    });
  }
  if (!entries.length) throw new Error('arcprize: parsed 0 valid entries');
  return entries;
}

export async function fetchArcPrize(fetchImpl = globalThis.fetch) {
  const html = await fetchText(SOURCE_ARCPRIZE.url, fetchImpl);
  return { source: SOURCE_ARCPRIZE, entries: parseArcPrizeHtml(html) };
}

// ── 5. Scale Labs HLE (Full 2,500-question HLE without tools, scale.com, robots.txt Allow: /) ──
export const SOURCE_HLE = {
  id: 'scale-hle',
  name: "Scale SEAL — Humanity's Last Exam",
  url: 'https://scale.com/leaderboard/humanitys_last_exam',
};

export function parseScaleHleHtml(html) {
  const rsc = extractRsc(html);
  const re = /\{"model":"([^"]+)","version":"[^"]*","rank":\d+,"score":([0-9.]+)[^}]*\}/g;
  const entries = [];
  let m;
  while ((m = re.exec(rsc))) {
    let obj;
    try { obj = JSON.parse(m[0]); } catch { continue; }
    if (obj.deprecated) continue;
    const raw = Number(obj.score);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;
    const { model, effort } = normalizeDisplayModel(obj.model);
    if (!model) continue;
    entries.push({
      model,
      bench: 'hle',
      value: Math.round((raw / 100) * 1e6) / 1e6,
      source: SOURCE_HLE.id,
      url: SOURCE_HLE.url,
      date: isoDate(obj.createdAt),
      effort,
    });
  }
  if (!entries.length) throw new Error('scale-hle: unrecognized layout (parsed 0 entries)');
  return entries;
}

export async function fetchScaleHle(fetchImpl = globalThis.fetch) {
  const html = await fetchText(SOURCE_HLE.url, fetchImpl);
  return { source: SOURCE_HLE, entries: parseScaleHleHtml(html) };
}

// ── 6. Official SWE-bench Verified leaderboard JSON (GitHub SWE-bench/swe-bench.github.io) ──
export const SOURCE_SWEBENCH = {
  id: 'swebench',
  name: 'SWE-bench Verified Leaderboard',
  url: 'https://www.swebench.com/',
  licence: 'MIT',
};
const SWEBENCH_JSON_URL = 'https://raw.githubusercontent.com/SWE-bench/swe-bench.github.io/master/data/leaderboards.json';

export function parseSweBenchJson(data) {
  const boards = data?.leaderboards;
  if (!Array.isArray(boards)) throw new Error('swebench: unrecognized JSON layout (missing leaderboards)');
  const verified = boards.find((b) => b?.name === 'Verified');
  if (!verified || !Array.isArray(verified.results)) throw new Error('swebench: missing Verified leaderboard');
  const entries = [];
  for (const r of verified.results) {
    const raw = Number(r?.resolved);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;
    const modelTags = (r.tags || []).filter((t) => typeof t === 'string' && t.startsWith('Model:'));
    // Skip multi-model ensembles or untagged entries
    if (modelTags.length !== 1) continue;
    const tagModel = modelTags[0].slice('Model:'.length).trim();
    if (!tagModel || /,|\/|\+|\band\b/i.test(tagModel)) continue;
    // Extract effort from display name if present (e.g. "Claude 4.5 Opus (high)")
    const { effort } = normalizeDisplayModel(r.name || '');
    const { model } = normalizeDisplayModel(tagModel);
    if (!model) continue;
    entries.push({
      model,
      bench: 'swe',
      value: raw / 100,
      source: SOURCE_SWEBENCH.id,
      url: SOURCE_SWEBENCH.url,
      date: isoDate(r.date),
      effort,
    });
  }
  if (!entries.length) throw new Error('swebench: parsed 0 single-model Verified entries');
  return entries;
}

export async function fetchSweBench(fetchImpl = globalThis.fetch) {
  const data = await fetchJson(SWEBENCH_JSON_URL, fetchImpl);
  return { source: SOURCE_SWEBENCH, entries: parseSweBenchJson(data) };
}

// ── 7. CursorBench (cursor.com/cursorbench, robots.txt Allow: /) ──
export const SOURCE_CURSORBENCH = {
  id: 'cursorbench',
  name: 'CursorBench',
  url: 'https://cursor.com/cursorbench',
};

const CURSOR_EFFORT_TAIL = /\s+(extra high|xhigh|high|medium|low|minimal|none|max)$/i;

export function parseCursorBenchHtml(html) {
  const trs = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  if (trs.length < 5) throw new Error('cursorbench: unrecognized layout (missing table rows)');
  const head = [...trs[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((x) => stripTags(x[1]).toLowerCase());
  const modelIdx = head.findIndex((h) => h.includes('model'));
  const scoreIdx = head.findIndex((h) => h.includes('score'));
  if (modelIdx < 0 || scoreIdx < 0) throw new Error('cursorbench: unrecognized table headers');
  const entries = [];
  for (const tr of trs.slice(1)) {
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => stripTags(x[1]));
    if (cells.length <= Math.max(modelIdx, scoreIdx)) continue;
    let label = cells[modelIdx];
    const scoreM = cells[scoreIdx].match(/([0-9]+(?:\.[0-9]+)?)\s*%/);
    if (!label || !scoreM) continue;
    const raw = Number(scoreM[1]);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;
    let effort;
    const effM = label.match(CURSOR_EFFORT_TAIL);
    // Keep "Max" when it is part of a model name like "Qwen4 Max" (only strip effort when preceded by a model that takes efforts)
    if (effM && !/^qwen[\d.]*\s*max$/i.test(label) && !/codex\s*max$/i.test(label)) {
      effort = normEffort(effM[1]);
      label = label.slice(0, effM.index).trim();
    }
    const { model } = normalizeDisplayModel(label);
    if (!model) continue;
    entries.push({
      model,
      bench: 'cursor',
      value: raw / 100,
      source: SOURCE_CURSORBENCH.id,
      url: SOURCE_CURSORBENCH.url,
      effort,
    });
  }
  if (!entries.length) throw new Error('cursorbench: parsed 0 valid entries');
  return entries;
}

export async function fetchCursorBench(fetchImpl = globalThis.fetch) {
  const html = await fetchText(SOURCE_CURSORBENCH.url, fetchImpl);
  return { source: SOURCE_CURSORBENCH, entries: parseCursorBenchHtml(html) };
}

// ── 8. SimpleBench (simple-bench.com/static/js/leaderboard-data.js) ──
export const SOURCE_SIMPLEBENCH = {
  id: 'simplebench',
  name: 'SimpleBench',
  url: 'https://simple-bench.com/',
};
const SIMPLEBENCH_JS_URL = 'https://simple-bench.com/static/js/leaderboard-data.js';

export function parseSimpleBenchJs(js) {
  if (!js.includes('leaderboardData')) throw new Error('simplebench: unrecognized JS layout');
  const re = /\{[^{}]*model:\s*"([^"]+)"[^{}]*score:\s*"([0-9.]+)%"[^{}]*dateAdded:\s*(null|"([^"]+)")[^{}]*\}/g;
  const entries = [];
  let m;
  while ((m = re.exec(js))) {
    const [, rawModel, scoreStr, , dateStr] = m;
    if (/human/i.test(rawModel)) continue;
    const raw = Number(scoreStr);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;
    const { model, effort } = normalizeDisplayModel(rawModel);
    if (!model) continue;
    entries.push({
      model,
      bench: 'simple',
      value: raw / 100,
      source: SOURCE_SIMPLEBENCH.id,
      url: SOURCE_SIMPLEBENCH.url,
      date: isoDate(dateStr),
      effort,
    });
  }
  if (!entries.length) throw new Error('simplebench: parsed 0 valid entries');
  return entries;
}

export async function fetchSimpleBench(fetchImpl = globalThis.fetch) {
  const js = await fetchText(SIMPLEBENCH_JS_URL, fetchImpl);
  return { source: SOURCE_SIMPLEBENCH, entries: parseSimpleBenchJs(js) };
}

// ── 9. Vals AI ProofBench v1.1 (vals.ai/benchmarks/proof_bench, robots.txt Allow: /) ──
export const SOURCE_PROOFBENCH = {
  id: 'vals-proofbench',
  name: 'Vals AI ProofBench',
  url: 'https://www.vals.ai/benchmarks/proof_bench',
};

export function parseProofBenchHtml(html) {
  const trs = html.match(/<tr[^>]*>[\s\S]*?<\/tr>/gi) || [];
  if (trs.length < 5) throw new Error('vals-proofbench: unrecognized layout (missing table rows)');
  const head = [...trs[0].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((x) => stripTags(x[1]).toLowerCase());
  const modelIdx = head.findIndex((h) => h.includes('model'));
  const accIdx = head.findIndex((h) => h.includes('accuracy'));
  if (modelIdx < 0 || accIdx < 0) throw new Error('vals-proofbench: unrecognized table headers');
  const entries = [];
  for (const tr of trs.slice(1)) {
    const cells = [...tr.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((x) => stripTags(x[1]));
    if (cells.length <= Math.max(modelIdx, accIdx)) continue;
    const rawModel = cells[modelIdx];
    const accM = cells[accIdx].match(/([0-9]+(?:\.[0-9]+)?)\s*%/);
    if (!rawModel || !accM) continue;
    const raw = Number(accM[1]);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;
    const { model, effort } = normalizeDisplayModel(rawModel);
    if (!model) continue;
    entries.push({
      model,
      bench: 'proof',
      value: raw / 100,
      source: SOURCE_PROOFBENCH.id,
      url: SOURCE_PROOFBENCH.url,
      effort,
    });
  }
  if (!entries.length) throw new Error('vals-proofbench: parsed 0 valid entries');
  return entries;
}

export async function fetchProofBench(fetchImpl = globalThis.fetch) {
  const html = await fetchText(SOURCE_PROOFBENCH.url, fetchImpl);
  return { source: SOURCE_PROOFBENCH, entries: parseProofBenchHtml(html) };
}

// ── 10. WeirdML v3 (htihle.github.io/assets/data/weirdml_v3.json) ──
export const SOURCE_WEIRDML = {
  id: 'weirdml',
  name: 'WeirdML v3',
  url: 'https://htihle.github.io/weirdml.html',
};
const WEIRDML_JSON_URL = 'https://htihle.github.io/assets/data/weirdml_v3.json';

export function parseWeirdMlJson(data) {
  const models = data?.models;
  if (!Array.isArray(models) || !models.length) throw new Error('weirdml: unrecognized JSON layout (missing models)');
  const entries = [];
  for (const m of models) {
    if (m?.synthetic) continue;
    const value = Number(m?.score);
    if (!Number.isFinite(value) || value < 0 || value > 1) continue;
    const rawId = m.slug || m.name;
    if (!rawId) continue;
    const { model, effort } = normalizeDisplayModel(rawId, m.reasoning_effort);
    entries.push({
      model,
      bench: 'weirdml',
      value,
      source: SOURCE_WEIRDML.id,
      url: SOURCE_WEIRDML.url,
      effort,
    });
  }
  if (!entries.length) throw new Error('weirdml: parsed 0 valid entries');
  return entries;
}

export async function fetchWeirdMl(fetchImpl = globalThis.fetch) {
  const data = await fetchJson(WEIRDML_JSON_URL, fetchImpl);
  return { source: SOURCE_WEIRDML, entries: parseWeirdMlJson(data) };
}

// ── 11. LMCA (Conceptual Reasoning Index, conceptualreasoning.ai/data/cri-scores.csv, robots.txt Allow: /) ──
export const SOURCE_LMCA = {
  id: 'lmca',
  name: 'Conceptual Reasoning Index (LMCA)',
  url: 'https://conceptualreasoning.ai/lmca',
};
const LMCA_CSV_URL = 'https://conceptualreasoning.ai/data/cri-scores.csv';

export function parseLmcaCsv(csvText) {
  const rows = parseCsvSimple(csvText);
  if (!rows.length || !('lmca' in rows[0]) || !('model' in rows[0])) {
    throw new Error('lmca: unrecognized CSV layout');
  }
  const entries = [];
  for (const r of rows) {
    if (r.lmca === '' || r.lmca == null) continue;
    const raw = Number(r.lmca);
    if (!Number.isFinite(raw) || raw < 0 || raw > 100) continue;
    const base = r.base_model || r.model;
    if (!base) continue;
    const { model, effort } = normalizeDisplayModel(base, r.effort);
    entries.push({
      model,
      bench: 'lmca',
      value: raw / 100,
      source: SOURCE_LMCA.id,
      url: SOURCE_LMCA.url,
      effort,
    });
  }
  if (!entries.length) throw new Error('lmca: parsed 0 valid entries');
  return entries;
}

export async function fetchLmca(fetchImpl = globalThis.fetch) {
  const csv = await fetchText(LMCA_CSV_URL, fetchImpl);
  return { source: SOURCE_LMCA, entries: parseLmcaCsv(csv) };
}

// ── 12. METR Time Horizons v1.1 (metr.org/assets/benchmark_results_1_1.yaml, robots.txt permitted) ──
export const SOURCE_METR = {
  id: 'metr',
  name: 'METR Time Horizons',
  url: 'https://metr.org/time-horizons/',
};
const METR_YAML_URL = 'https://metr.org/assets/benchmark_results_1_1.yaml';

export function parseMetrYaml(yaml) {
  if (!yaml.includes('p50_horizon_length') || !yaml.includes('\nresults:')) {
    throw new Error('metr: unrecognized YAML layout');
  }
  const resultsPart = yaml.slice(yaml.indexOf('\nresults:') + 9);
  const blocks = resultsPart.split(/\n(?=  [A-Za-z0-9_.-]+:\s*$)/m);
  const entries = [];
  for (const block of blocks) {
    const keyM = block.match(/^\s{2}([A-Za-z0-9_.-]+):\s*$/m);
    const p50M = block.match(/p50_horizon_length:\s*\n(?:\s+[a-z_]+:.*\n)*?\s+estimate:\s*([0-9.]+)/);
    if (!keyM || !p50M) continue;
    const value = Number(p50M[1]);
    if (!Number.isFinite(value) || value <= 0 || value > 100000) continue;
    const rawKey = keyM[1].replace(/_inspect$/, '').replace(/_/g, '-');
    const { model } = normalizeDisplayModel(rawKey);
    entries.push({
      model,
      bench: 'metr',
      value,
      source: SOURCE_METR.id,
      url: SOURCE_METR.url,
    });
  }
  if (!entries.length) throw new Error('metr: parsed 0 valid entries');
  return entries;
}

export async function fetchMetr(fetchImpl = globalThis.fetch) {
  const yaml = await fetchText(METR_YAML_URL, fetchImpl);
  return { source: SOURCE_METR, entries: parseMetrYaml(yaml) };
}

// ── 13. Terminal-Bench 4.1 official leaderboard (tbench.ai, robots.txt allows /; embedded SSR data) ──
export const SOURCE_TBENCH = {
  id: 'tbench',
  name: 'Terminal-Bench 4.1 leaderboard',
  url: 'https://www.tbench.ai/',
};

// Best accuracy per model across agents and efforts. Routers/ensembles are not single models.
// Only version 4.1 is accepted, so a later version never lands in the 'tb4' row.
export function parseTbenchHtml(html) {
  const rsc = extractRsc(html);
  const start = rsc.indexOf('{"leaderboard":{');
  if (start < 0) throw new Error('tbench: leaderboard data not found');
  const { leaderboard, rows } = parseJsonObjectAt(rsc, start);
  if (leaderboard?.title !== 'Terminal-Bench 4.1' || !/^4-1(-|$)/.test(leaderboard.name)) {
    throw new Error(`tbench: leaderboard is not version 4.1 (${leaderboard?.title})`);
  }
  if (!Array.isArray(rows) || !rows.length) throw new Error('tbench: missing rows');
  const best = new Map();
  for (const r of rows) {
    const meta = r?.metadata;
    const label = meta?.model_display?.label;
    const accuracy = r?.metrics?.accuracy;
    if (!label || typeof accuracy !== 'number' || accuracy < 0 || accuracy > 100) {
      throw new Error('tbench: unrecognized row layout');
    }
    if (r.status !== 'display' || meta.is_router || /[+,&]/.test(label)) continue;
    const { model, effort } = normalizeDisplayModel(label, meta.reasoning_effort);
    const value = accuracy / 100;
    if (best.has(model) && best.get(model).value >= value) continue;
    best.set(model, {
      model,
      bench: 'tb4',
      value,
      source: SOURCE_TBENCH.id,
      url: SOURCE_TBENCH.url,
      effort,
    });
  }
  if (!best.size) throw new Error('tbench: parsed 0 valid entries');
  return [...best.values()];
}

export async function fetchTbench(fetchImpl = globalThis.fetch) {
  const html = await fetchText(SOURCE_TBENCH.url, fetchImpl);
  return { source: SOURCE_TBENCH, entries: parseTbenchHtml(html) };
}

// ── 14. FrontierCode 2.0 (cognition.com/frontiercode, robots.txt allows /; SSR data + ld+json) ──
export const SOURCE_FRONTIERCODE = {
  id: 'frontiercode',
  name: 'FrontierCode 2.0 (Cognition)',
  url: 'https://cognition.com/frontiercode',
};

// The visible ld+json list (top 10) names the version. The embedded chart payload has every
// model; its main.new_score is used only if the best effort matches every ld+json score.
export function parseFrontierCodeHtml(html) {
  let list;
  for (const m of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let data;
    try { data = JSON.parse(m[1]); } catch { continue; }
    if (data?.['@type'] === 'ItemList') list = data;
  }
  if (list?.name !== 'FrontierCode 2.0 Leaderboard') {
    throw new Error(`frontiercode: not a FrontierCode 2.0 leaderboard (${list?.name || 'no ItemList'})`);
  }
  const top = (list.itemListElement || []).map((item) => {
    const score = String(item?.description || '').match(/^Score (\d+(?:\.\d+)?)%$/);
    if (!item?.name || !score || Number(score[1]) > 100) throw new Error('frontiercode: unrecognized ItemList layout');
    return { name: item.name, pct: Number(score[1]) };
  });
  if (!top.length) throw new Error('frontiercode: empty ItemList');

  const best = new Map();
  const rsc = extractRsc(html);
  const marker = '"payload":';
  const start = rsc.indexOf(`${marker}{"models":[`);
  if (start >= 0) {
    const { models, data } = parseJsonObjectAt(rsc, start + marker.length);
    for (const name of models) {
      for (const [effort, subsets] of Object.entries(data?.[name] || {})) {
        const value = subsets?.main?.new_score;
        if (typeof value !== 'number' || value < 0 || value > 1) continue;
        if (!best.has(name) || value > best.get(name).value) best.set(name, { value, effort });
      }
    }
  }
  // ld+json is rounded to one decimal place of a percentage.
  const matches = top.every((t) => best.has(t.name) && Math.abs(best.get(t.name).value * 100 - t.pct) <= 0.0501);
  const picked = matches
    ? [...best]
    : top.map((t) => [t.name, { value: Number((t.pct / 100).toFixed(3)) }]);

  return picked.map(([name, { value, effort }]) => {
    const norm = normalizeDisplayModel(name, effort === 'na' ? undefined : effort);
    return {
      model: norm.model,
      bench: 'fcode2',
      value,
      source: SOURCE_FRONTIERCODE.id,
      url: SOURCE_FRONTIERCODE.url,
      effort: norm.effort,
    };
  });
}

export async function fetchFrontierCode(fetchImpl = globalThis.fetch) {
  const html = await fetchText(SOURCE_FRONTIERCODE.url, fetchImpl);
  return { source: SOURCE_FRONTIERCODE, entries: parseFrontierCodeHtml(html) };
}

// Registry of all enabled automated upstream leaderboard fetchers.
export const EXTERNAL_FETCHERS = [
  { id: SOURCE_WEBDEV.id, fn: fetchWebdevArena },
  { id: SOURCE_FRONTIERSWE.id, fn: fetchFrontierSwe },
  { id: SOURCE_DEEPSWE.id, fn: fetchDeepSwe },
  { id: SOURCE_ARCPRIZE.id, fn: fetchArcPrize },
  { id: SOURCE_HLE.id, fn: fetchScaleHle },
  { id: SOURCE_SWEBENCH.id, fn: fetchSweBench },
  { id: SOURCE_CURSORBENCH.id, fn: fetchCursorBench },
  { id: SOURCE_SIMPLEBENCH.id, fn: fetchSimpleBench },
  { id: SOURCE_PROOFBENCH.id, fn: fetchProofBench },
  { id: SOURCE_WEIRDML.id, fn: fetchWeirdMl },
  { id: SOURCE_LMCA.id, fn: fetchLmca },
  { id: SOURCE_METR.id, fn: fetchMetr },
  { id: SOURCE_TBENCH.id, fn: fetchTbench },
  { id: SOURCE_FRONTIERCODE.id, fn: fetchFrontierCode },
];

// Runs all fetchers in parallel with full failure isolation.
export async function fetchExternalSources({ fetchImpl = globalThis.fetch, fetchers = EXTERNAL_FETCHERS } = {}) {
  const settled = await Promise.allSettled(fetchers.map((f) => f.fn(fetchImpl)));
  const entries = [];
  const sources = {};
  const errors = [];
  for (let i = 0; i < settled.length; i++) {
    const r = settled[i];
    if (r.status === 'fulfilled') {
      const { source, entries: rows } = r.value;
      sources[source.id] = {
        name: source.name,
        url: source.url,
        ...(source.licence ? { licence: source.licence } : {}),
      };
      entries.push(...rows);
    } else {
      errors.push({ id: fetchers[i].id, message: r.reason?.message || String(r.reason) });
    }
  }
  return { entries, sources, errors };
}
