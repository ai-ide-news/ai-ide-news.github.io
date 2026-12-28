import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchAA } from '../scripts/aa.mjs';

const model = (slug, over = {}) => ({
  slug, name: slug.toUpperCase(), model_creator: { name: 'Lab' },
  evaluations: { artificial_analysis_intelligence_index: 32, artificial_analysis_coding_index: null },
  pricing: { price_1m_input_tokens: 1.4, price_1m_output_tokens: 4.4 },
  performance_v3: { mean_output_tokens_per_second: 62, mean_time_to_first_token_seconds: 3.45 },
  ...over,
});
const page = (data, has_more = false) => ({ ok: true, json: async () => ({ pagination: { has_more }, data }) });

// Runs fetchAA against canned pages and returns the list and the requests it made.
async function run(pages) {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, opts) => { calls.push({ url: String(url), headers: opts.headers }); return pages[calls.length - 1]; };
  try { return { list: await fetchAA('k'), calls }; } finally { globalThis.fetch = real; }
}

test('pages are merged, with the key and page number sent', async () => {
  const { list, calls } = await run([page([model('a')], true), page([model('b')])]);
  assert.deepEqual(list.map((m) => m.slug), ['a', 'b']);
  assert.deepEqual(calls.map((c) => new URL(c.url).searchParams.get('page')), ['1', '2']);
  assert.ok(calls.every((c) => c.url.includes('/api/v2/language/models/free') && c.headers['x-api-key'] === 'k'));
});

test('fields are mapped and the price is blended 3:1', async () => {
  const { list } = await run([page([model('a')])]);
  assert.deepEqual(list[0], { slug: 'a', name: 'A', creator: 'Lab', intel: 32, code: null, speed: 62, ttft: 3.45, price: 2.15 });
});

test('a missing or all-zero price stays null', async () => {
  const price = (input, output) => ({ pricing: { price_1m_input_tokens: input, price_1m_output_tokens: output } });
  const { list } = await run([page([model('a', price(null, 4)), model('b', price(1, null)), model('c', price(0, 0)), model('d', { pricing: undefined })])]);
  assert.deepEqual(list.map((m) => m.price), [null, null, null, null]);
});

test('a failure on page 2 rejects', async () => {
  await assert.rejects(run([page([model('a')], true), { ok: false, status: 429 }]), /429/);
});

test('an empty result rejects', async () => {
  await assert.rejects(run([page([])]), /no models/);
});
