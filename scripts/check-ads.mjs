// Run after a production build; fail deployment if ad configuration disappears or leaves markers.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validateAdsense } from './adsense.mjs';
import { validateAdsterra } from './adsterra.mjs';

const dist = new URL('../dist/', import.meta.url);
const html = await readFile(new URL('index.html', dist), 'utf8');
const client = (process.env.ADSENSE_CLIENT || '').trim();
const nativeSrc = (process.env.ADSTERRA_NATIVE_SRC || '').trim();
const sideSrc = (process.env.ADSTERRA_SIDE_SRC || '').trim();
const hasAdsterra = Boolean(nativeSrc || sideSrc);

assert.ok(!/<!--ad:/.test(html), 'homepage must not contain leftover ad markers');

const passed = [];
if (client || !hasAdsterra) {
  validateAdsense({
    client,
    text: await readFile(new URL('ads.txt', dist), 'utf8'),
    html,
  });
  passed.push('AdSense');
}
if (hasAdsterra) {
  validateAdsterra({ nativeSrc, sideSrc, html });
  passed.push('Adsterra');
}
console.log(`Ad checks passed: ${passed.join(', ')}.`);
