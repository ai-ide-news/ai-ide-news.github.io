// Intelligence indexes, output speed and prices from Artificial Analysis' free data API
// (https://artificialanalysis.ai/documentation). Needs a free API key in AA_API_KEY; attribution required.
// The free endpoint is paged and limited to 100 requests per 24 hours; it has no blended price, so we compute one.
// Without a key the leaderboard falls back to indexes built from Epoch AI scores.

const API = 'https://artificialanalysis.ai/api/v2/language/models/free';
const MAX_PAGES = 10;
export const AA_SOURCE = { name: 'Artificial Analysis', url: 'https://artificialanalysis.ai/' };

const num = (v) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : null);
// 3:1 input to output. Both at zero means unpriced, not the cheapest model.
const blend = (input, output) => (input == null || output == null || (!input && !output) ? null : (3 * input + output) / 4);

// → [{ slug, name, creator, intel, code, speed, ttft, price }], one per AA model with any metric.
// A failed page or an empty result throws, so the caller keeps its previous data.
export async function fetchAA(key) {
  const data = [];
  for (let page = 1, more = true; more && page <= MAX_PAGES; page++) {
    const url = `${API}?page=${page}`;
    const res = await fetch(url, { headers: { 'x-api-key': key }, signal: AbortSignal.timeout(30000) });
    if (!res.ok) throw new Error(`${res.status} ${url}`);
    const body = await res.json();
    data.push(...(body.data || []));
    more = body.pagination?.has_more;
  }
  const list = data.map((m) => ({
    slug: m.slug,
    name: m.name,
    creator: m.model_creator?.name || '',
    intel: num(m.evaluations?.artificial_analysis_intelligence_index),
    code: num(m.evaluations?.artificial_analysis_coding_index),
    speed: num(m.performance_v3?.mean_output_tokens_per_second) || null,
    ttft: num(m.performance_v3?.mean_time_to_first_token_seconds),
    price: blend(num(m.pricing?.price_1m_input_tokens), num(m.pricing?.price_1m_output_tokens)),
  })).filter((m) => m.slug && (m.intel ?? m.code ?? m.speed) != null);
  if (!list.length) throw new Error(`no models from ${API}`);
  return list;
}
