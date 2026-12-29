import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  BENCHMARKS,
  BENCH_BY_ID,
  benchKey,
  isScoreInRange,
  mergeBenchmarks,
  parseEpochFiles,
  parseEciIndex,
} from '../scripts/benchmarks.mjs';
import {
  fetchExternalSources,
  normalizeDisplayModel,
  parseWebdevRows,
  parseFrontierSweHtml,
  parseDeepSweJson,
  parseArcPrizeHtml,
  parseScaleHleHtml,
  parseSweBenchJson,
  parseCursorBenchHtml,
  parseSimpleBenchJs,
  parseProofBenchHtml,
  parseWeirdMlJson,
  parseLmcaCsv,
  parseMetrYaml,
  parseTbenchHtml,
  parseFrontierCodeHtml,
} from '../scripts/bench-sources.mjs';

const ROOT = new URL('../', import.meta.url);

// ── 1. Aliases match on both sides (OpenRouter IDs and upstream IDs) ──

test('benchKey matches verified aliases identically from both sides', () => {
  const pairs = [
    ['mistralai/mistral-5-flash', 'mistral-5-0-flash_max'],
    ['mistralai/mistral-5-nano', 'mistral-5-0-nano_max'],
    ['amazon/ergo-1.0', 'Ergo'],
    ['meta/muse-glimmer-1.5', 'Muse-Glimmer-1.5-30B_xhigh'],
    ['meta/muse-glimmer-30b', 'muse-glimmer_high'],
    ['meta/muse-ember', 'muse-ember-1.0_max'],
    ['meta/muse-wonder', 'muse-wonder-1.0_max'],
    ['meta/muse-spark-open', 'Muse-Spark-Open-816B-A42B_xhigh'],
    ['tencent/hy4', 'hy4-fp8-modal_high'],
    ['moonshotai/kimi-k3.1-pro', 'kimi-k3.1-pro-together_max'],
    ['moonshotai/kimi-k3', 'kimi-k3-together_max'],
    ['google/gemma-4-31b-it', 'gemma-4-31B-it-self-hosted'],
    ['google/gemma-4-26b-a4b-it', 'gemma-4-26b-a4b'],
    ['google/gemini-helium', 'Gemini-4-Helium'],
    ['nvidia/nemotron-3-ultra-550b-a55b', 'nemotron-3-ultra'],
    ['nvidia/nemotron-3-super-120b-a12b', 'nemotron-3-super'],
    ['cohere/command-a-plus', 'command-a-plus-05-2026'],
    ['cohere/command-a', 'c4ai-command-a-03-2025'],
    ['mistralai/mistral-medium-3-5', 'mistral-medium-2604'],
    ['bytedance-seed/seed-2-1-turbo', 'doubao-seed-2.1-turbo-260628_high'],
    ['bytedance-seed/seed-2.0-lite', 'doubao-seed-2.0-lite-260428_high'],
    ['x-ai/grok-4.20', 'grok-4.20-0309-reasoning'],
    ['qwen/qwen3.5-flash-02-23', 'qwen3.5-flash'],
    ['qwen/qwen3-coder', 'Qwen3-Coder-480B-A35B-Instruct'],
    ['meta-llama/llama-4-maverick', 'Llama-4-Maverick-17B-128E-Instruct'],
    ['meta-llama/llama-4-scout', 'Llama-4-Scout-17B-16E-Instruct'],
    ['amazon/nova-pro-v1', 'amazon.nova-pro-v1:0'],
    ['deepseek/deepseek-v3.2', 'fireworks/deepseek-v3p2'],
    ['moonshotai/kimi-k2.5', 'fireworks/kimi-k2p5'],
    ['openai/gpt-6.2-astra-pro', 'gpt-6.2-astra_promax'],
    ['openai/gpt-5.6-sol-pro', 'gpt-5.6-sol_proxhigh'],
    ['openai/gpt-5.4', 'gpt-5.4-2026-03-05_xhigh'],
  ];
  for (const [a, b] of pairs) {
    assert.equal(benchKey(a), benchKey(b), `expected ${a} and ${b} to share benchKey`);
  }
});

// ── 2. Distinct models, tiers, previews, quantized builds and snapshots never merge ──

test('benchKey never merges distinct models, tiers, previews, quantized builds, or snapshots', () => {
  const distinct = [
    // Preview vs final where both exist
    ['tencent/hy4', 'hy4-preview_unknown'],
    ['stepfun/step-5', 'step-5-preview_high'],
    ['deepseek/deepseek-v3.2', 'deepseek/deepseek-v3.2-exp'],
    ['mistralai/mistral-large-4-0', 'mistral-large-4-0-oss_high'],
    // Base vs pro / max / fast / fallback / full / multi-agent
    ['openai/gpt-6.2-astra', 'openai/gpt-6.2-astra-pro'],
    ['openai/gpt-6.2-astra', 'gpt-6.2-astra_promax'],
    ['openai/gpt-6-astra', 'gpt-6-astra_promax'],
    ['anthropic/claude-fable-5.2', 'claude-fable-5-2-fallback_max'],
    ['anthropic/claude-opus-5.5', 'claude-opus-5-5-fallback_max'],
    ['meta/muse-wonder', 'muse-wonder-full'],
    ['x-ai/grok-4.20', 'x-ai/grok-4.20-multi-agent'],
    // Quantized vs full-precision
    ['meta/muse-glimmer-1.5', 'Muse-Glimmer-1.5-30B-GGUF_xhigh'],
    ['google/gemma-4-31b-it', 'gemma-4-31B-it-qat-w4a16-ct'],
    ['meta-llama/llama-4-maverick', 'Llama-4-Maverick-17B-128E-Instruct-FP8'],
    // Different generations / versions / snapshots
    ['xiaomi/mimo-v2.6-pro', 'mimo-v2.5-pro'],
    ['qwen/qwen3.7-max', 'qwen3.6-max-preview'],
    ['qwen/qwen3.6-plus', 'qwen3.6-max-preview'],
    ['deepseek/deepseek-v4.1-flash-1214', 'deepseek/deepseek-v4.1-flash-1017'],
    ['deepseek/deepseek-v4.1-flash-1017', 'deepseek/deepseek-v4.1-flash'],
    ['deepseek/deepseek-v4-pro-0813', 'deepseek/deepseek-v4-pro'],
    ['mistralai/mistral-small-2603', 'mistral-small-2506'],
    ['mistralai/mistral-large-2512', 'mistral-large-2411'],
    ['mistralai/mistral-medium-3-5', 'mistral-medium-2508'],
    ['qwen/qwen3.8-max-0902', 'qwen3.8-max_xhigh'],
    ['meta/muse-ember', 'meta/muse-ember-1.1'],
    ['qwen/qwen3-235b-a22b-2507', 'Qwen3-235B-A22B-Thinking-2507'],
  ];
  for (const [a, b] of distinct) {
    assert.notEqual(benchKey(a), benchKey(b), `expected ${a} and ${b} NOT to merge (both gave ${benchKey(a)})`);
  }
});

// ── 3. Precedence and scores/meta agreement in mergeBenchmarks ──

test('mergeBenchmarks: independent always beats maker-reported even when lower, best independent wins', () => {
  const res = mergeBenchmarks({
    entries: [
      // Independent score lower than maker-reported: must STILL win
      { model: 'moonshotai/kimi-k3.1-pro', bench: 'gpqa', value: 0.91, source: 'epoch', effort: 'max' },
      // Two independent scores for same bench: highest wins
      { model: 'openai/gpt-6.3-astra', bench: 'webdev', value: 1850, source: 'epoch', date: '2026-12-12' },
      { model: 'gpt-6.3-astra', bench: 'webdev', value: 1936.1, source: 'arena-webdev', url: 'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset', date: '2026-12-28', effort: 'max' },
      // Out-of-range garbage value must be ignored
      { model: 'openai/gpt-6.3-astra', bench: 'gpqa', value: 96.5, source: 'broken' },
      { model: 'openai/gpt-6.3-astra', bench: 'webdev', value: 99999, source: 'broken' },
    ],
    reported: [
      // Higher than independent 0.91 -> must NOT overwrite
      { model: 'moonshotai/kimi-k3.1-pro', bench: 'gpqa', value: 0.942, url: 'https://huggingface.co/moonshotai/Kimi-K3.1-Pro', published: '2026-10-23' },
      // Blank cell -> must fill with r: 1
      { model: 'moonshotai/kimi-k3.1-pro', bench: 'hle', value: 0.511, url: 'https://huggingface.co/moonshotai/Kimi-K3.1-Pro', published: '2026-10-23' },
    ],
    sources: {
      'arena-webdev': { name: 'LMArena WebDev Arena', url: 'https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset', licence: 'CC BY 4.0' },
    },
  });

  // Independent (0.91) beats higher maker-reported (0.942)
  assert.equal(res.scores['kimi-k3-1-pro'].gpqa, 0.91);
  assert.equal(res.meta['kimi-k3-1-pro'].gpqa.s, 'epoch');
  assert.equal(res.meta['kimi-k3-1-pro'].gpqa.r, undefined);

  // Maker-reported fills blank cell with r: 1, url and published date
  assert.equal(res.scores['kimi-k3-1-pro'].hle, 0.511);
  assert.deepEqual(res.meta['kimi-k3-1-pro'].hle, {
    s: 'reported',
    u: 'https://huggingface.co/moonshotai/Kimi-K3.1-Pro',
    d: '2026-10-23',
    r: 1,
  });

  // Higher independent wins across sources; out-of-range values rejected
  assert.equal(res.scores['gpt-6-3-astra'].webdev, 1936.1);
  assert.equal(res.meta['gpt-6-3-astra'].webdev.s, 'arena-webdev');
  assert.equal(res.meta['gpt-6-3-astra'].webdev.d, '2026-12-28');
  assert.equal(res.meta['gpt-6-3-astra'].webdev.e, 'max');
  assert.equal(res.scores['gpt-6-3-astra'].gpqa, undefined);

  // Independent beats pre-existing maker-reported regardless of input order
  const reversed = mergeBenchmarks({
    entries: [
      { model: 'amazon/ergo-1.0', bench: 'fswe', value: 0.315, source: 'reported', reported: true, date: '2026-12-01' },
      { model: 'Ergo', bench: 'fswe', value: 0.29, source: 'frontierswe', reported: false },
    ],
  });
  assert.equal(reversed.scores.ergo.fswe, 0.29);
  assert.equal(reversed.meta.ergo.fswe.s, 'frontierswe');
  assert.equal(reversed.meta.ergo.fswe.r, undefined);

  // Exact 1:1 agreement between scores and meta
  assert.deepEqual(Object.keys(res.scores).sort(), Object.keys(res.meta).sort());
  for (const k of Object.keys(res.scores)) {
    assert.deepEqual(Object.keys(res.scores[k]).sort(), Object.keys(res.meta[k]).sort());
  }
});

// ── 4. Failing / garbage upstream sources are isolated and throw on bad layout ──

test('fetchExternalSources isolates failing and garbage sources without dropping working ones', async () => {
  const goodFetcher = {
    id: 'good',
    fn: async () => ({
      source: { id: 'good', name: 'Good Board', url: 'https://example.com' },
      entries: [{ model: 'openai/gpt-6.3-astra', bench: 'webdev', value: 1900, source: 'good' }],
    }),
  };
  const timeoutFetcher = {
    id: 'timeout',
    fn: async () => { throw new Error('The operation was aborted due to timeout'); },
  };
  const garbageFetcher = {
    id: 'garbage',
    fn: async () => ({
      source: { id: 'garbage', name: 'Garbage', url: 'https://example.com/bad' },
      entries: parseFrontierSweHtml('<html><body>totally redesigned page</body></html>'),
    }),
  };

  const out = await fetchExternalSources({ fetchers: [goodFetcher, timeoutFetcher, garbageFetcher] });
  assert.equal(out.entries.length, 1);
  assert.equal(out.entries[0].value, 1900);
  assert.deepEqual(Object.keys(out.sources), ['good']);
  assert.equal(out.errors.length, 2);
  assert.deepEqual(out.errors.map((e) => e.id).sort(), ['garbage', 'timeout']);
});

test('every external parser throws on unrecognized/garbage input and parses valid offline fixtures', () => {
  // Garbage inputs must throw
  assert.throws(() => parseWebdevRows([{ foo: 'bar' }]));
  assert.throws(() => parseFrontierSweHtml('<html>no payload</html>'));
  assert.throws(() => parseDeepSweJson({ unexpected: [] }));
  assert.throws(() => parseArcPrizeHtml('<html>no arc</html>'));
  assert.throws(() => parseScaleHleHtml('<html>no hle</html>'));
  assert.throws(() => parseSweBenchJson({ leaderboards: [] }));
  assert.throws(() => parseCursorBenchHtml('<html><table><tr><td>x</td></tr></table></html>'));
  assert.throws(() => parseSimpleBenchJs('console.log(1)'));
  assert.throws(() => parseProofBenchHtml('<html>no table</html>'));
  assert.throws(() => parseWeirdMlJson({ models: [] }));
  assert.throws(() => parseLmcaCsv('a,b\n1,2'));
  assert.throws(() => parseMetrYaml('hello: world'));

  // Valid offline fixtures parse accurately
  const wd = parseWebdevRows([
    { row: { model_name: 'GPT-6.3 Astra (Max)', category: 'overall', rating: 1936.1, leaderboard_publish_date: '2026-12-28' } },
    { row: { model_name: 'GPT-6.3 Astra (Max)', category: 'webdev-react', rating: 2000, leaderboard_publish_date: '2026-12-28' } },
    { row: { model_name: 'DeepSeek-V4.1-Flash-20261214 (Max)', category: 'overall', rating: 1694.5, leaderboard_publish_date: '2026-12-28' } },
  ]);
  assert.equal(wd.length, 2);
  assert.equal(benchKey(wd[0].model), 'gpt-6-3-astra');
  assert.equal(wd[0].effort, 'max');
  assert.equal(wd[0].date, '2026-12-28');
  assert.equal(benchKey(wd[1].model), 'deepseek-v4-1-flash-1214');

  const fswePayload = JSON.stringify('{"entries":{"abs":{"mean":[{"model":"Gemini Helium","overall":55.25}]}}}');
  const fswe = parseFrontierSweHtml(`<script>self.__next_f.push([1,${fswePayload}])</script>`);
  assert.equal(fswe.length, 1);
  assert.equal(benchKey(fswe[0].model), 'gemini-helium');
  assert.equal(fswe[0].value, 0.5525);

  const dswe = parseDeepSweJson({ rows: [{ model: 'gpt-6-astra', reasoning_effort: 'xhigh', pass_at_1: 0.7412 }] });
  assert.equal(dswe[0].value, 0.7412);
  assert.equal(dswe[0].effort, 'xhigh');

  const arcPayload = JSON.stringify(
    '{"benchmark":"v2_Semi_Private","groupKey":"[\\"OpenAI\\",\\"GPT-6.3 Astra\\",\\"2026-12-11\\"]","name":"GPT-6.3 Astra","providerName":"OpenAI","modelId":"openai-gpt-6-3-astra-max","otherEfforts":[],"effort":"Max"}' +
    '{"datasetId":"v2_Semi_Private","modelId":"openai-gpt-6-3-astra-max","score":0.9583,"costPerTask":1.2,"resultsUrl":"/results/gpt-6-3"}'
  );
  const arc = parseArcPrizeHtml(`<script>self.__next_f.push([1,${arcPayload}])</script>`);
  assert.equal(arc.length, 1);
  assert.equal(benchKey(arc[0].model), 'gpt-6-3-astra');
  assert.equal(arc[0].bench, 'arc2');
  assert.equal(arc[0].effort, 'max');

  const hlePayload = JSON.stringify('{"model":"GPT 6 Astra","version":"","rank":1,"score":54.8,"createdAt":"2026-09-09T00:00:00Z","deprecated":false}');
  const hle = parseScaleHleHtml(`<script>self.__next_f.push([1,${hlePayload}])</script>`);
  assert.equal(benchKey(hle[0].model), 'gpt-6-astra');
  assert.equal(hle[0].value, 0.548);
  assert.equal(hle[0].date, '2026-09-09');

  const swe = parseSweBenchJson({
    leaderboards: [{
      name: 'Verified',
      results: [
        { name: 'MiniMax M2.5 (high)', resolved: 75.8, date: '2026-02-17', tags: ['Model: minimax-m2.5', 'Org: MiniMax'] },
        // Multi-model ensemble must be skipped
        { name: 'Ensemble', resolved: 80.0, date: '2026-02-17', tags: ['Model: gpt-5', 'Model: claude-opus-4-6'] },
      ],
    }],
  });
  assert.equal(swe.length, 1);
  assert.equal(benchKey(swe[0].model), 'minimax-m2-5');
  assert.equal(swe[0].value, 0.758);

  const cur = parseCursorBenchHtml('<table><tr><th>#</th><th>Model</th><th>Score</th></tr>' +
    '<tr><td>1</td><td>GPT-6.3 Astra Max</td><td>67.7 %</td></tr>' +
    '<tr><td>2</td><td>Gemini Neon Extra High</td><td>65.4 %</td></tr>' +
    '<tr><td>3</td><td>Opus 5.6 Max</td><td>63.9 %</td></tr>' +
    '<tr><td>4</td><td>Qwen4 Max</td><td>50.0 %</td></tr></table>');
  assert.equal(benchKey(cur[0].model), 'gpt-6-3-astra');
  assert.equal(cur[0].effort, 'max');
  assert.equal(benchKey(cur[1].model), 'gemini-4-neon');
  assert.equal(cur[1].effort, 'xhigh');
  assert.equal(benchKey(cur[2].model), 'claude-opus-5-6');
  assert.equal(benchKey(cur[3].model), 'qwen4-max');

  const sb = parseSimpleBenchJs('const leaderboardData = [{ rank: "-", model: "Highest Human Score*", score: "95.4%", dateAdded: null }, { rank: "1st", model: "Gemini 4 Helium", score: "92.6%", dateAdded: "2026-12-19" }];');
  assert.equal(sb.length, 1);
  assert.equal(benchKey(sb[0].model), 'gemini-helium');
  assert.equal(sb[0].date, '2026-12-19');

  const pb = parseProofBenchHtml('<table><tr><th>Rank</th><th>Model</th><th>Accuracy</th></tr>' +
    '<tr><td>1</td><td>MiniMax-M4</td><td>89.00%</td></tr>' +
    '<tr><td>2</td><td>Wonder</td><td>84.00%</td></tr>' +
    '<tr><td>3</td><td>Wonder Full</td><td>94.00%</td></tr>' +
    '<tr><td>4</td><td>GPT-6 Astra</td><td>99.00%</td></tr></table>');
  assert.equal(benchKey(pb[0].model), 'minimax-m4');
  assert.equal(benchKey(pb[1].model), 'muse-wonder');
  assert.equal(benchKey(pb[2].model), 'muse-wonder-full');

  const wml = parseWeirdMlJson({ models: [{ slug: 'anthropic/claude-fable-5.2', score: 0.4309, reasoning_effort: 'xhigh', synthetic: false }] });
  assert.equal(benchKey(wml[0].model), 'claude-fable-5-2');

  const lmca = parseLmcaCsv('model,base_model,lmca,effort\nClaude Opus 5.6,Claude Opus 5.6,72.41,max\n');
  assert.equal(benchKey(lmca[0].model), 'claude-opus-5-6');
  assert.equal(lmca[0].value, 0.7241);

  const metr = parseMetrYaml('benchmark_name: METR-Horizon-v1.1\nresults:\n  claude_opus_4_6_inspect:\n    metrics:\n      p50_horizon_length:\n        estimate: 718.8\n');
  assert.equal(benchKey(metr[0].model), 'claude-opus-4-6');
  assert.equal(metr[0].value, 718.8);
});

// ── 5. Epoch CSV + ECI Index parsing ──

test('parseEpochFiles and parseEciIndex parse scores, effort, dates and ECI intervals cleanly', () => {
  const files = {
    'gpqa_diamond.csv': 'Model version,Best score (across scorers),Started at\nErgo,0.9154,2026-12-02T00:00:00Z\n',
    'epoch_capabilities_index/eci_scores.csv': 'Model,Display name,eci,eci_ci_low,eci_ci_high,date\nAmazon Ergo,Amazon Ergo,157.22,154.1,160.3,2026-12-01\nClaude Fable 5.2,Claude Fable 5.2,172.07,168.79,175.84,2026-11-09\n',
    'epoch_capabilities_index/processed_data_for_eci.csv': 'Model,model_version\nAmazon Ergo,Ergo\nClaude Fable 5.2,claude-fable-5-2_max\nClaude Fable 5.2,claude-fable-5-2-fallback_max\n',
  };
  const { entries, missing, index } = parseEpochFiles(files);
  assert.equal(entries.length, 1);
  assert.equal(benchKey(entries[0].model), 'ergo');
  assert.equal(entries[0].date, '2026-12-02');
  assert.equal(missing.length, BENCHMARKS.filter((b) => b.file).length - 1);
  assert.ok(!missing.includes(null), 'rows without a CSV are not missing files');
  assert.deepEqual(index.ergo, { v: 157.22, lo: 154.1, hi: 160.3 });
  assert.deepEqual(index['claude-fable-5-2'], { v: 172.07, lo: 168.79, hi: 175.84 });
  assert.equal(index['claude-fable-5-2-fallback'], undefined);
});

// ── 6. Validate every entry in data/reported-scores.json ──

test('data/reported-scores.json entries all have valid id, bench, https url, date, quote and in-range value', async () => {
  const [reportedRaw, snapRaw] = await Promise.all([
    readFile(new URL('data/reported-scores.json', ROOT), 'utf8'),
    readFile(new URL('data/snapshot.json', ROOT), 'utf8'),
  ]);
  const reported = JSON.parse(reportedRaw);
  const snap = JSON.parse(snapRaw);
  const validModelIds = new Set((snap.models || []).map((m) => m.id));

  assert.ok(Array.isArray(reported) && reported.length > 0, 'reported-scores.json must be a non-empty array');
  const seen = new Set();

  for (const [i, r] of reported.entries()) {
    const ctx = `entry[${i}] (${r.model} / ${r.bench})`;
    assert.ok(validModelIds.has(r.model), `${ctx}: model id not found in data/snapshot.json`);
    assert.ok(BENCH_BY_ID[r.bench], `${ctx}: unknown bench id`);
    assert.ok(isScoreInRange(r.bench, r.value), `${ctx}: value ${r.value} out of range for ${r.bench}`);
    assert.ok(typeof r.url === 'string' && /^https:\/\/[^\s]+$/.test(r.url), `${ctx}: url must be https`);
    assert.ok(typeof r.published === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.published), `${ctx}: invalid published date`);
    assert.ok(!Number.isNaN(Date.parse(r.published)), `${ctx}: unparseable published date`);
    assert.ok(typeof r.variant === 'string' && r.variant.trim().length > 0, `${ctx}: missing variant`);
    assert.ok(typeof r.quote === 'string' && r.quote.trim().length > 0, `${ctx}: missing quote`);

    const pairKey = `${benchKey(r.model)}::${r.bench}`;
    assert.ok(!seen.has(pairKey), `${ctx}: duplicate (model, bench) entry`);
    seen.add(pairKey);
  }
});

test('normalizeDisplayModel preserves snapshot tags and strips OpenRouter prefixes safely', () => {
  assert.deepEqual(normalizeDisplayModel('anthropic/claude-fable-5.2', 'xhigh'), { model: 'claude-fable-5.2', effort: 'xhigh' });
  assert.deepEqual(normalizeDisplayModel('DeepSeek-V4.1-Flash (1214)'), { model: 'deepseek-v4.1-flash-1214', effort: undefined });
  assert.deepEqual(normalizeDisplayModel('Claude Opus 4.5 (High, 32k, 20251101)'), { model: 'claude-opus-4.5', effort: 'high' });
  assert.deepEqual(normalizeDisplayModel('DeepSeek-R1-05/28'), { model: 'deepseek-r1-0528', effort: undefined });
});

// ── 7. Elo: the live leaderboard replaces Epoch's older rating ──

test('mergeBenchmarks: live Elo replaces Epoch even when lower; highest live effort wins; non-Elo keeps the best', () => {
  const model = 'openai/gpt-6-astra';
  const epoch = { model, bench: 'webdev', value: 1800.28, source: 'epoch' };
  const low = { model, bench: 'webdev', value: 1700, source: 'arena-webdev', effort: 'low' };
  const max = { model, bench: 'webdev', value: 1765.77, source: 'arena-webdev', effort: 'max' };
  const other = [
    { model, bench: 'gpqa', value: 0.9, source: 'epoch' },
    { model, bench: 'gpqa', value: 0.8, source: 'live' },
  ];
  for (const entries of [[epoch, low, max, ...other], [max, low, epoch, ...other]]) {
    const res = mergeBenchmarks({ entries });
    assert.equal(res.scores['gpt-6-astra'].webdev, 1765.77);
    assert.equal(res.meta['gpt-6-astra'].webdev.s, 'arena-webdev');
    assert.equal(res.meta['gpt-6-astra'].webdev.e, 'max');
    assert.equal(res.scores['gpt-6-astra'].gpqa, 0.9);
  }
});

// ── 8. Terminal-Bench 4.1 and FrontierCode 2.0 parsers ──

const rscHtml = (text) => `<script>self.__next_f.push([1,${JSON.stringify(text)}])</script>`;

test('parseTbenchHtml keeps the best single-model accuracy and rejects other versions', () => {
  const row = (label, accuracy, effort, extra = {}) => ({
    status: 'display',
    metadata: { model_display: { label }, reasoning_effort: effort, date: '2026-09-03', ...extra },
    metrics: { accuracy },
  });
  const page = (title, name) => rscHtml('27:' + JSON.stringify({
    leaderboard: { title, name },
    rows: [row('Fusion', 71.21, 'max', { is_router: true }), row('GPT-6 Astra', 60, 'high'), row('GPT-6 Astra', 60.3, 'max'), row('Opus 5.6', 70.3, 'max')],
  }));

  const out = parseTbenchHtml(page('Terminal-Bench 4.1', '4-1-0'));
  // The page only gives release dates, which would read as test dates, so none is kept.
  assert.deepEqual(out.map((e) => [benchKey(e.model), e.bench, e.value, e.effort, e.date]), [
    ['gpt-6-astra', 'tb4', 0.603, 'max', undefined],
    ['claude-opus-5-6', 'tb4', 0.703, 'max', undefined],
  ]);
  assert.throws(() => parseTbenchHtml(page('Terminal-Bench 4.2', '4-2-0')), /not version 4\.1/);
  assert.throws(() => parseTbenchHtml('<html>no data</html>'));
});

test('parseFrontierCodeHtml uses the full payload only when it matches the ld+json list', () => {
  const ld = (name) => `<script type="application/ld+json">${JSON.stringify({
    '@type': 'ItemList',
    name,
    itemListElement: [{ name: 'Claude Opus 5.6', description: 'Score 57.6%' }],
  })}</script>`;
  const payload = (top) => rscHtml('38:' + JSON.stringify({
    payload: {
      models: ['Claude Opus 5.6', 'GPT-6 Astra'],
      data: {
        'Claude Opus 5.6': { high: { main: { new_score: 0.5 } }, max: { main: { new_score: top } } },
        'GPT-6 Astra': { max: { main: { new_score: 0.4401 } } },
      },
    },
  }));

  const full = parseFrontierCodeHtml(ld('FrontierCode 2.0 Leaderboard') + payload(0.5762));
  assert.deepEqual(full.map((e) => [benchKey(e.model), e.value, e.effort]), [
    ['claude-opus-5-6', 0.5762, 'max'],
    ['gpt-6-astra', 0.4401, 'max'],
  ]);
  const fallback = parseFrontierCodeHtml(ld('FrontierCode 2.0 Leaderboard') + payload(0.61));
  assert.deepEqual(fallback.map((e) => [benchKey(e.model), e.value]), [['claude-opus-5-6', 0.576]]);
  assert.throws(() => parseFrontierCodeHtml(ld('FrontierCode 3.0 Leaderboard') + payload(0.5762)), /not a FrontierCode 2\.0/);
  assert.throws(() => parseFrontierCodeHtml('<html>no data</html>'));
});
