// Benchmark scores for the Models page, from Epoch AI's public benchmarking hub
// (https://epoch.ai/benchmarks — free under CC BY 4.0), supplemented by official public
// leaderboards (scripts/bench-sources.mjs) and verified maker-reported scores
// (data/reported-scores.json). Independently measured results always beat maker-reported ones.

import { readFile } from 'node:fs/promises';
import { inflateRawSync } from 'node:zlib';
import { fetchExternalSources } from './bench-sources.mjs';

const ZIP = 'https://epoch.ai/data/benchmark_data.zip';
const UA = 'Mozilla/5.0 (compatible)';
const REPORTED_PATH = new URL('../data/reported-scores.json', import.meta.url);

export const BENCH_SOURCE = { name: 'Epoch AI', url: 'https://epoch.ai/benchmarks', licence: 'CC BY 4.0' };

// Every benchmark the site shows, grouped by what it measures. Descriptions follow Epoch's benchmark registry.
// file: Epoch's CSV (null for rows fed only by a leaderboard in bench-sources.mjs);
// col: the CSV's score column; scale: multiplier applied to it (so 'pct' values end up 0–1).
// unit: 'pct' (0–1 → %), 'min' (minutes), 'elo' (arena rating), 'usd' (dollars), 'of10' (0–10 rubric).
const B = (id, name, desc, file, col, unit = 'pct', scale = 1) => ({ id, name, desc, file, col, unit, scale });
const BEST = 'Best score (across scorers)';
export const BENCHMARKS = [
  // Software engineering
  B('fswe', 'FrontierSWE', 'Ultra-long-horizon engineering tasks with a 20-hour budget each', 'frontierswe_external.csv', 'Score'),
  B('dswe', 'DeepSWE', 'Original long-horizon tasks across active open-source repos', 'deepswe_external.csv', 'Pass@1'),
  B('cursor', 'CursorBench', 'Ambiguous multi-file tasks drawn from real Cursor sessions', 'cursorbench_external.csv', 'Score'),
  B('fcode', 'FrontierCode 1.0', 'Mergeable fixes for hard open-source issues', 'frontiercode_external.csv', 'Main score'),
  B('fcode2', 'FrontierCode 2.0', 'Mergeable fixes for hard open-source issues (version 2.0)', null, null),
  B('swe', 'SWE-bench Verified', 'Real GitHub issues fixed in Python repos', 'swe_bench_verified.csv', BEST),
  B('tb', 'Terminal-Bench 2.0', 'Tasks completed with the programs in a real terminal (best agent)', 'terminalbench_external.csv', 'Accuracy mean'),
  B('tb4', 'Terminal-Bench 4.1', 'Version 4.1 tasks completed in a real terminal (best agent)', null, null),
  B('mirror', 'MirrorCode', 'Reimplement whole programs end-to-end without the source', 'mirrorcode.csv', BEST),
  B('gba', 'GBAEval', 'Build a Game Boy Advance emulator from scratch', 'gbaeval_external.csv', 'Overall score'),
  B('gso', 'GSO', 'Optimize real code to make it significantly faster', 'gso_external.csv', 'Score OPT@1'),
  B('scicode', 'SciCode', 'Research-coding problems from the natural sciences', 'scicode_external.csv', 'Score'),
  B('aider', 'Aider Polyglot', 'Hard Exercism problems in many languages', 'aider_polyglot_external.csv', 'Percent correct', 'pct', 0.01),
  B('weirdml', 'WeirdML v3', 'Unfamiliar ML and data tasks with vague goals', 'weirdml_v3_external.csv', 'Score'),
  B('metr', 'METR time horizon', 'Length of software task solved more often than not', 'metr_time_horizons_external.csv', 'Time horizon', 'min'),
  // Agents & computer use
  B('apex', 'APEX-Agents', 'Long professional tasks in banking, consulting and law', 'apex_agents_external.csv', 'Pass@1 score'),
  B('rli', 'Remote Labor Index', 'Real paid freelance projects done end-to-end', 'rli_external.csv', 'Score'),
  B('osw2', 'OSWorld 2.0', 'Long real-world desktop and web tasks', 'osworld_2_external.csv', 'Binary accuracy'),
  B('osw', 'OSWorld', 'Desktop and web tasks with keyboard and mouse', 'os_world_external.csv', 'Score', 'pct', 0.01),
  B('gdpval', 'GDPval', 'Real-world occupational tasks, win rate vs experts', 'gdpval_external.csv', 'Win Rate (%)'),
  B('vend', 'Vending-Bench 2', 'Run a simulated vending business for a year (final balance)', 'vending_bench_2_external.csv', 'Score', 'usd'),
  B('ptb', 'PostTrainBench', 'Post-train small models under a fixed compute budget', 'posttrainbench_external.csv', 'Average (%)'),
  // Writing & content
  B('write', 'Lech Mazur Writing', 'Short stories weaving 10 required elements, judged 0–10', 'lech_mazur_writing_external.csv', 'Mean score', 'of10'),
  B('fiction', 'Fiction.LiveBench', 'Understanding long creative writing (16k tokens)', 'fictionlivebench_external.csv', '16k token score'),
  B('dr', 'DeepResearch Bench', 'Find and synthesize information from the web', 'deepresearchbench_external.csv', 'Average score'),
  B('gdppdf', 'GDP.pdf', 'Answer questions about real professional PDFs', 'gdp_pdf_external.csv', 'GDP.pdf score'),
  B('sqa', 'SimpleQA Verified', 'Factual accuracy on 1,000 short questions', 'simpleqa_verified.csv', BEST),
  // Design, visual & spatial
  B('webdev', 'WebDev Arena', 'People vote on which model builds the better website (Elo)', 'webdev_arena_external.csv', 'Arena Score', 'elo'),
  B('blueprint', 'Blueprint-Bench 2', 'Turn apartment photos into 2D floor plans', 'blueprint_bench_2_external.csv', 'Score'),
  B('furniture', 'Furniture Assembly', 'Spot mistakes in photos of IKEA builds', 'furniture_assembly.csv', BEST),
  B('vpct', 'VPCT', 'Read diagrams of balls rolling down ramps', 'vpct_external.csv', 'Correct'),
  B('spatial', 'SpatialViz-Bench', 'Mental rotation, folding and other spatial puzzles', 'spatialviz_bench_external.csv', 'Overall score'),
  B('geo', 'GeoBench', 'Guess the country a photo was taken in', 'geobench_external.csv', 'ACW Country %'),
  // Cybersecurity
  B('cybench', 'Cybench', 'Find and exploit vulnerabilities in sandboxed challenges', 'cybench_external.csv', 'Unguided % Solved'),
  B('exploit', 'ExploitBench', 'Exploit real, hardened security vulnerabilities', 'exploitbench_external.csv', 'Mean capability'),
  // Reasoning & knowledge
  B('gpqa', 'GPQA Diamond', 'PhD-level biology, chemistry and physics questions', 'gpqa_diamond.csv', BEST),
  B('hle', "Humanity's Last Exam", 'Expert questions across 100+ subjects', 'hle_external.csv', 'Accuracy'),
  B('arc2', 'ARC-AGI-2', 'Few-shot abstract reasoning on grid puzzles', 'arc_agi_2_external.csv', 'Score'),
  B('arc1', 'ARC-AGI-1', 'Pattern induction from input–output examples', 'arc_agi_external.csv', 'Score'),
  B('simple', 'SimpleBench', 'Common-sense trick questions about space, time and people', 'simplebench_external.csv', 'Score (AVG@5)'),
  B('critpt', 'CritPt', 'Open-ended, research-level physics problems', 'critpt_external.csv', 'Accuracy'),
  B('critpt2', 'CritPt v2', 'Open-ended, research-level physics problems (version 2)', 'critpt_v2_external.csv', 'Accuracy'),
  B('chess', 'Chess Puzzles', 'Find the single best move in 100 new puzzles', 'chess_puzzles.csv', BEST),
  B('lmca', 'LMCA', 'Judge the quality of conceptual arguments like experts', 'lmca_external.csv', 'Score', 'pct', 0.01),
  // Maths
  B('fm', 'FrontierMath', 'Expert-written problems, undergrad to early research (tiers 1–3)', 'frontiermath_tiers_1_3_v2.csv', BEST),
  B('fm4', 'FrontierMath Tier 4', 'Exceptionally hard research-level problems', 'frontiermath_tier_4_v2.csv', BEST),
  B('proof', 'ProofBench', 'Graduate maths proofs verified in Lean 4', 'proofbench_external.csv', 'Accuracy'),
  B('aime', 'OTIS Mock AIME', 'Competition-style problems harder than MATH Level 5', 'otis_mock_aime_2024_2025.csv', BEST),
];

// Each benchmark's group is set from the first benchmark listed under it above.
const GROUP_STARTS = { fswe: 'Software engineering', apex: 'Agents & computer use', write: 'Writing & content', webdev: 'Design & visual', cybench: 'Cybersecurity', gpqa: 'Reasoning & knowledge', fm: 'Maths' };
let group;
for (const b of BENCHMARKS) b.group = group = GROUP_STARTS[b.id] || group;

export const BENCH_BY_ID = Object.fromEntries(BENCHMARKS.map((b) => [b.id, b]));

// Sanity range bounds per benchmark unit (used during merge and validation).
export const UNIT_RANGES = {
  pct: [0, 1],
  elo: [500, 3500],
  of10: [0, 10],
  min: [0, 100000],
  usd: [-10000, 1000000],
};

export function isScoreInRange(benchId, value) {
  const b = BENCH_BY_ID[benchId];
  if (!b || typeof value !== 'number' || !Number.isFinite(value)) return false;
  const [lo, hi] = UNIT_RANGES[b.unit] || [0, 1];
  if (b.unit === 'min') return value > lo && value <= hi;
  return value >= lo && value <= hi;
}

// Ready-made sets for the showdown; the first is the default view.
export const BENCH_SETS = [
  { id: 'overview', name: 'Overview', ids: ['fswe', 'dswe', 'fcode2', 'tb4', 'webdev', 'gpqa', 'hle', 'arc2', 'fm'] },
  { id: 'coding', name: 'Coding', ids: ['fswe', 'dswe', 'cursor', 'fcode', 'fcode2', 'swe', 'tb', 'tb4', 'mirror', 'gba', 'gso', 'scicode', 'aider', 'webdev', 'metr'] },
  { id: 'agents', name: 'Agents & computer use', ids: ['apex', 'rli', 'osw2', 'osw', 'gdpval', 'vend', 'ptb', 'tb', 'tb4', 'metr'] },
  { id: 'writing', name: 'Writing & content', ids: ['write', 'fiction', 'dr', 'gdppdf', 'sqa', 'gdpval'] },
  { id: 'design', name: 'Design & visual', ids: ['webdev', 'blueprint', 'furniture', 'vpct', 'spatial', 'geo'] },
  { id: 'security', name: 'Cybersecurity', ids: ['cybench', 'exploit', 'tb', 'tb4'] },
  { id: 'reasoning', name: 'Reasoning & knowledge', ids: ['gpqa', 'hle', 'arc2', 'arc1', 'simple', 'critpt', 'critpt2', 'sqa', 'chess', 'lmca'] },
  { id: 'math', name: 'Maths', ids: ['fm', 'fm4', 'proof', 'aime'] },
];

// Explicit, reviewed alias table mapping normalized upstream keys to canonical model keys.
// Every entry maps verified identical checkpoints/releases (never preview vs final when both exist,
// never quantized vs full-precision, never different sizes or base vs pro/max/fast/fallback tiers).
export const BENCH_ALIASES = Object.freeze({
  // Mistral 5 Flash / Nano (Dec 17, 2026)
  'mistral-5-0-flash': 'mistral-5-flash',
  'mistral-5-0-nano': 'mistral-5-nano',
  // Amazon Ergo (Dec 1, 2026, Amazon-FMR/Ergo)
  'ergo-1-0': 'ergo',
  'ergo-1': 'ergo',
  'amazon-ergo': 'ergo',
  'amazon-ergo-1-0': 'ergo',
  // Meta Muse family (exact single-size releases; GGUF INT4 and Wonder Full kept separate)
  'muse-glimmer-1-5-30b': 'muse-glimmer-1-5',
  'muse-glimmer': 'muse-glimmer-30b',
  'muse-ember-1-0': 'muse-ember',
  'muse-ember-1': 'muse-ember',
  'muse-wonder-1-0': 'muse-wonder',
  'muse-wonder-1': 'muse-wonder',
  'muse-spark-open-816b-a42b': 'muse-spark-open',
  // Google Gemini / Gemma exact equivalents
  'gemini-4-helium': 'gemini-helium',
  'gemma-4-26b-a4b': 'gemma-4-26b-a4b-it',
  // NVIDIA Nemotron 3
  'nemotron-3-ultra-550b-a55b': 'nemotron-3-ultra',
  'nemotron-3-super-120b-a12b': 'nemotron-3-super',
  // Cohere Command family
  'command-a-plus-05-2026': 'command-a-plus',
  'c4ai-command-a-03-2025': 'command-a',
  'c4ai-command-r-08-2024': 'command-r-08-2024',
  'c4ai-command-r-plus-08-2024': 'command-r-plus-08-2024',
  // Mistral exact version mappings (kept separate across generations)
  'mistral-medium-2604': 'mistral-medium-3-5',
  'mistral-large-4': 'mistral-large-4-0',
  'mistral-large-3': 'mistral-large-2512',
  'mistral-small-3-2501': 'mistral-small-24b-instruct-2501',
  'mistral-small-2501': 'mistral-small-24b-instruct-2501',
  'mistral-small-3-1-2503': 'mistral-small-3-1-24b-instruct',
  'mistral-small-2503': 'mistral-small-3-1-24b-instruct',
  'mistral-small-3-2-2506': 'mistral-small-3-2-24b-instruct',
  'mistral-small-2506': 'mistral-small-3-2-24b-instruct',
  'open-mistral-nemo-2407': 'mistral-nemo',
  // ByteDance Seed
  'doubao-seed-2-1-turbo-260628': 'seed-2-1-turbo',
  'doubao-seed-2-0-lite-260428': 'seed-2-0-lite',
  'seed-2-lite': 'seed-2-0-lite',
  // xAI Grok 4.20 (distinct from grok-4.20-multi-agent)
  'grok-4-20-0309-reasoning': 'grok-4-20',
  // Qwen exact equivalents
  'qwen3-5-flash-02-23': 'qwen3-5-flash',
  'qwen3-coder-480b-a35b-instruct': 'qwen3-coder',
  'qwen3-235b-a22b-instruct-2507': 'qwen3-235b-a22b-2507',
  'parasail-qwen3-235b-a22b-instruct-2507': 'qwen3-235b-a22b-2507',
  'qwen-2-5-72b-instruct': 'qwen2-5-72b-instruct',
  'qwen-2-5-coder-32b-instruct': 'qwen2-5-coder-32b-instruct',
  // Meta Llama 4 (non-quantized only; FP8 kept separate)
  'llama-4-maverick-17b-128e-instruct': 'llama-4-maverick',
  'llama-4-scout-17b-16e-instruct': 'llama-4-scout',
  'llama-4-scout-17b-16e instruct': 'llama-4-scout',
  // Amazon Nova v1 Bedrock IDs
  'amazon-nova-lite-v1:0': 'nova-lite-v1',
  'amazon-nova-micro-v1:0': 'nova-micro-v1',
  'amazon-nova-pro-v1:0': 'nova-pro-v1',
  // Fireworks / provider shorthand IDs
  'deepseek-v3p2': 'deepseek-v3-2',
  'kimi-k2p5': 'kimi-k2-5',
  // DeepSeek exact snapshot mappings (distinct from deepseek-v3 Dec 2024 and v3.1-terminus)
  'deepseek-chat-v3-1': 'deepseek-v3-1',
  'deepseek-chat-v3-0324': 'deepseek-v3-0324',
  'deepseek-v3-03-24': 'deepseek-v3-0324',
  // Anthropic / Gemini display-name equivalents from external leaderboards
  'claude-fable': 'claude-fable-5',
  'gemini-3-1-pro': 'gemini-3-1-pro-preview',
  'gemini-3-flash': 'gemini-3-flash-preview',
});

// Narrow, safe key normalization giving the same canonical key for OpenRouter IDs and benchmark IDs:
// - drops provider prefix ("openai/"), Epoch effort suffix ("_max", "_16k"), and hosting suffixes
//   ("-together", "-fp8-modal", "-self-hosted")
// - preserves Pro tier encoded by Epoch as "_promax"/"_proxhigh"/"_prounknown" -> "-pro"
// - drops full 8-digit release dates ("-2026-03-05", "-20251101") and "-latest", while preserving
//   4-digit snapshot tags ("-1214", "-1017", "-2512", "-2603") and "-preview"/"-exp"/"-fallback"
// - maps dots to hyphens and applies the explicit reviewed BENCH_ALIASES table
export function benchKey(id) {
  let s = String(id || '').trim().toLowerCase().split('/').pop();
  s = s.replace(/_pro(?:max|xhigh|high|medium|low|minimal|none|unknown)$/, '-pro');
  s = s.replace(/_(?:max|xhigh|high|medium|low|minimal|none|unknown|thinking|\d+k)$/, '');
  s = s.replace(/-(?:together|fp8-modal|self-hosted)$/, '');
  s = s.replace(/-\d{4}-?\d{2}-?\d{2}$/, '');
  s = s.replace(/-latest$/, '');
  s = s.replace(/\./g, '-');
  return BENCH_ALIASES[s] || s;
}

// Extract reasoning effort tag from an Epoch row (either explicit column or Model version suffix).
function extractEpochEffort(row) {
  const col = (row['Reasoning effort'] || row['Reasoning level'] || row['Reasoning'] || '').trim().toLowerCase();
  if (col && col !== 'unknown' && col !== 'default') return col;
  const mv = String(row['Model version'] || '').trim().toLowerCase();
  const proM = mv.match(/_pro(max|xhigh|high|medium|low|minimal|none)$/);
  if (proM) return proM[1];
  const m = mv.match(/_(max|xhigh|high|medium|low|minimal|none|thinking|\d+k)$/);
  return m ? m[1] : undefined;
}

// Extract the evaluation's own date (never release date or fetch date) from an Epoch CSV row.
function extractEpochDate(row) {
  for (const col of ['Run date', 'Evaluation date', 'Date of evaluation', 'Graded at', 'Started at', 'Last updated']) {
    const val = row[col];
    if (!val) continue;
    const m = String(val).match(/(?:^|[^0-9])(\d{4}-\d{2}-\d{2})(?:$|[^0-9])/);
    if (m) return m[1];
  }
  return undefined;
}

function extractEpochUrl(row) {
  for (const col of ['Source link', 'Source Link', 'Source link (site from table)', 'Source']) {
    const val = String(row[col] || '').trim();
    if (/^https?:\/\//i.test(val)) return val;
  }
  return undefined;
}

// Minimal reader for the zip's central directory (stored or deflated entries).
export function unzip(buf) {
  const files = {};
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(eocd + 16);
  for (let n = buf.readUInt16LE(eocd + 10); n--;) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const fullName = buf.toString('utf8', p + 46, p + 46 + nameLen);
    const name = fullName.split('/').pop();
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    const content = (method === 8 ? inflateRawSync(raw) : raw).toString('utf8');
    files[name] = content;
    if (fullName !== name) files[fullName] = content;
    p += 46 + nameLen + extraLen + commentLen;
  }
  return files;
}

export function parseCsv(text) {
  const rows = [];
  let row = [], f = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
    else f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  const [head, ...body] = rows;
  if (!head) return [];
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((k, i) => [k, r[i]])));
}

// Parse Epoch's CSV files into normalized independent entries + missing list + ECI index.
export function parseEpochFiles(files) {
  const entries = [];
  const missing = [];
  for (const b of BENCHMARKS) {
    if (!b.file) continue;
    if (!files[b.file]) { missing.push(b.file); continue; }
    for (const r of parseCsv(files[b.file])) {
      if (!r['Model version'] || r[b.col] === '' || r[b.col] == null) continue;
      const v = Number(r[b.col]) * b.scale;
      if (!Number.isFinite(v)) continue;
      entries.push({
        model: r['Model version'],
        bench: b.id,
        value: v,
        source: 'epoch',
        url: extractEpochUrl(r),
        date: extractEpochDate(r),
        effort: extractEpochEffort(r),
        reported: false,
      });
    }
  }
  if (missing.length === BENCHMARKS.filter((b) => b.file).length) throw new Error('no benchmark files found');
  const index = parseEciIndex(files);
  return { entries, missing, index };
}

// Parse Epoch Capabilities Index (epoch_capabilities_index/eci_scores.csv) keyed by benchKey.
// Uses processed_data_for_eci.csv and model_metadata.csv from the same zip to map each ECI Model
// group name to its exact model_version key(s), skipping fallback and pre-release variants when
// a primary key exists.
export function parseEciIndex(files) {
  const eciText = files['epoch_capabilities_index/eci_scores.csv'] || files['eci_scores.csv'];
  if (!eciText) return {};

  const nameToKeys = new Map();
  const addKey = (name, mv) => {
    if (!name || !mv) return;
    const k = benchKey(mv);
    if (!k) return;
    let set = nameToKeys.get(name);
    if (!set) { set = new Set(); nameToKeys.set(name, set); }
    set.add(k);
  };

  const procText = files['epoch_capabilities_index/processed_data_for_eci.csv'] || files['processed_data_for_eci.csv'];
  if (procText) {
    for (const r of parseCsv(procText)) addKey(r.Model, r.model_version);
  }
  const metaText = files['model_metadata.csv'];
  if (metaText) {
    for (const r of parseCsv(metaText)) addKey(r.model_group, r.model_version);
  }

  const index = {};
  const round2 = (n) => Math.round(n * 100) / 100;
  for (const r of parseCsv(eciText)) {
    const v = Number(r.eci);
    if (!r.Model || !Number.isFinite(v)) continue;
    const lo = Number(r.eci_ci_low);
    const hi = Number(r.eci_ci_high);
    const rec = { v: round2(v) };
    if (Number.isFinite(lo) && Number.isFinite(hi)) {
      rec.lo = round2(lo);
      rec.hi = round2(hi);
    }
    const rawKeys = [...(nameToKeys.get(r.Model) || [])];
    // Prefer primary model keys over -fallback / -pre-release / -web-app variants
    const primary = rawKeys.filter((k) => !/-(fallback|pre-release|web-app)$/.test(k));
    const targets = primary.length ? primary : (rawKeys.length ? rawKeys : [benchKey(r.Model.replace(/\s+/g, '-'))]);
    for (const k of targets) {
      if (!index[k] || rec.v > index[k].v) index[k] = { ...rec };
    }
  }
  return index;
}

// Pure merge function for offline testing and live refreshes.
// Precedence per (benchKey, benchId):
//   1. Independently measured (reported !== true) ALWAYS beats maker-reported (reported === true),
//      even when the independent score is lower.
//   2. Among independent results for the same benchmark, keep the highest score. Exception: Elo
//      ratings from different dates are not comparable, so a live leaderboard rating replaces
//      Epoch's even when lower (the highest still wins within the live source).
//   3. Among maker-reported results (only used if no independent score exists), keep the highest.
// Guarantees `scores` and `meta` have identical (key, bench) entries and valid in-range values.
export function mergeBenchmarks({ entries = [], reported = [], sources = {}, index = {} } = {}) {
  const scores = {};
  const meta = {};
  const allSources = {
    epoch: { ...BENCH_SOURCE },
    ...sources,
  };

  const consider = (raw, isReported) => {
    if (!raw || !raw.bench) return;
    const bench = raw.bench;
    const value = Number(raw.value);
    if (!isScoreInRange(bench, value)) return;
    const key = raw.key || benchKey(raw.model);
    if (!key) return;
    const rounded = Math.round(value * 1e4) / 1e4;
    const sMap = (scores[key] ||= {});
    const mMap = (meta[key] ||= {});
    const curVal = sMap[bench];
    const curMeta = mMap[bench];

    const source = raw.source || (isReported ? 'reported' : 'epoch');
    const isElo = BENCH_BY_ID[bench].unit === 'elo';

    let replace = false;
    if (curVal === undefined) {
      replace = true;
    } else if (curMeta?.r === 1 && !isReported) {
      // Independent ALWAYS beats maker-reported, even when lower.
      replace = true;
    } else if (curMeta?.r !== 1 && isReported) {
      // Maker-reported NEVER beats independent.
      replace = false;
    } else if (isElo && !isReported && (source === 'epoch') !== (curMeta.s === 'epoch')) {
      // Elo: the live rating beats Epoch's copy whatever the values or input order.
      replace = source !== 'epoch';
    } else if (rounded > curVal) {
      // Same tier (both independent or both maker-reported): keep the best.
      replace = true;
    }

    if (!replace) return;
    sMap[bench] = rounded;
    const m = { s: source };
    if (raw.url && /^https?:\/\//i.test(raw.url)) m.u = raw.url;
    const d = raw.date || raw.published;
    if (d && /^\d{4}-\d{2}-\d{2}$/.test(d)) m.d = d;
    if (raw.effort) m.e = String(raw.effort);
    if (isReported) m.r = 1;
    mMap[bench] = m;
  };

  for (const e of entries) consider(e, Boolean(e?.reported));

  let hasReported = false;
  for (const r of reported) {
    consider({
      model: r.model,
      key: r.key,
      bench: r.bench,
      value: r.value,
      source: r.source || 'reported',
      url: r.url,
      date: r.published || r.date,
      effort: r.effort,
    }, true);
    if (meta[r.key || benchKey(r.model)]?.[r.bench]?.r === 1) hasReported = true;
  }

  if (hasReported && !allSources.reported) {
    allSources.reported = { name: 'Model maker report', url: '' };
  }

  // Drop any empty model buckets (if all entries were invalid)
  for (const k of Object.keys(scores)) {
    if (!Object.keys(scores[k]).length) {
      delete scores[k];
      delete meta[k];
    }
  }

  return { scores, meta, sources: allSources, index };
}

async function download(attempt = 1, fetchImpl = globalThis.fetch) {
  try {
    const res = await fetchImpl(ZIP, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(60000) });
    if (!res.ok) throw new Error(`${res.status} ${ZIP}`);
    return Buffer.from(await res.arrayBuffer());
  } catch (e) {
    if (attempt >= 3) throw e;
    await new Promise((r) => setTimeout(r, 2000 * attempt));
    return download(attempt + 1, fetchImpl);
  }
}

async function loadReportedScores() {
  try {
    const raw = await readFile(REPORTED_PATH, 'utf8');
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// → { scores, missing, meta, sources, index }
// `scores` keeps its exact shape { benchKey: { benchId: number } }.
export async function fetchBenchmarks({ fetchImpl = globalThis.fetch, includeExternal = true } = {}) {
  const [epochBuf, external, reported] = await Promise.all([
    download(1, fetchImpl),
    includeExternal ? fetchExternalSources({ fetchImpl }) : Promise.resolve({ entries: [], sources: {}, errors: [] }),
    loadReportedScores(),
  ]);

  const files = unzip(epochBuf);
  const { entries: epochEntries, missing, index } = parseEpochFiles(files);
  const merged = mergeBenchmarks({
    entries: [...epochEntries, ...external.entries],
    reported,
    sources: external.sources,
    index,
  });

  return { ...merged, missing };
}
