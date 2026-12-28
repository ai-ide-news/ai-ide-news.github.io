import test from 'node:test';
import assert from 'node:assert/strict';
import { adsterraConfig, adsterraUnit, resolveAdMarkers, validateAdsterra } from '../scripts/adsterra.mjs';

const nativeKey = '045d80cf2005a1d888c60572b3ea1288';
const sideKey = '1f56f842f67ac49bdb6e0d26f7c992ab';
const nativeSrc = `https://bauval.org/21/${nativeKey}`;
const sideSrc = `https://bauval.org/22/${sideKey}`;

test('empty env vars produce disabled config and empty units', () => {
  const cfg = adsterraConfig({});
  assert.deepEqual(cfg, {
    nativeSrc: '',
    nativeKey: '',
    sideSrc: '',
    sideKey: '',
    enabled: false,
  });
  assert.equal(adsterraUnit('inline', cfg), '');
  assert.equal(adsterraUnit('side', cfg), '');
});

test('valid URLs parse keys and render expected HTML', () => {
  const cfg = adsterraConfig({
    ADSTERRA_NATIVE_SRC: ` ${nativeSrc}\n`,
    ADSTERRA_SIDE_SRC: ` ${sideSrc} `,
  });
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.nativeSrc, nativeSrc);
  assert.equal(cfg.nativeKey, nativeKey);
  assert.equal(cfg.sideSrc, sideSrc);
  assert.equal(cfg.sideKey, sideKey);

  assert.equal(
    adsterraUnit('inline', cfg),
    `<div class="ad ad-inline ad-native"><p class="ad-label">Advertisement</p><script async fetchpriority="high" data-cfasync="false" src="${nativeSrc}"></script><div id="container-${nativeKey}"></div></div>`
  );
  assert.equal(
    adsterraUnit('side', cfg),
    `<div class="ad ad-side"><p class="ad-label">Advertisement</p><div class="ad-box"><script>atOptions={'key':'${sideKey}','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync="false" src="${sideSrc}"></script></div></div>`
  );
  assert.equal(adsterraUnit('unknown', cfg), '');
});

test('malformed URLs throw clear errors naming the env var', () => {
  for (const bad of [
    'http://bauval.org/21/045d80cf2005a1d888c60572b3ea1288',
    'https://bauval.org/21/short',
    'https://bauval.org/045d80cf2005a1d888c60572b3ea1288',
    'https://bauval.org/21/045d80cf2005a1d888c60572b3ea1288/extra',
    'https://bauval.org/21/zzzz80cf2005a1d888c60572b3ea1288',
  ]) {
    assert.throws(() => adsterraConfig({ ADSTERRA_NATIVE_SRC: bad }), /ADSTERRA_NATIVE_SRC/);
    assert.throws(() => adsterraConfig({ ADSTERRA_SIDE_SRC: bad }), /ADSTERRA_SIDE_SRC/);
  }
});

test('resolveAdMarkers emits native banner at most once and strips extras', () => {
  const cfg = adsterraConfig({ ADSTERRA_NATIVE_SRC: nativeSrc });
  const unit = adsterraUnit('inline', cfg);

  const bannerFirst = resolveAdMarkers('a<!--ad:banner-->b<!--ad:inline-->c<!--ad:banner-->d', cfg);
  assert.equal(bannerFirst, `a<div class="wrap">${unit}</div>bcd`);

  const inlineFirst = resolveAdMarkers('a<!--ad:inline-->b<!--ad:banner-->c<!--ad:inline-->d', cfg);
  assert.equal(inlineFirst, `a${unit}bcd`);

  const disabled = resolveAdMarkers('a<!--ad:banner-->b<!--ad:inline-->c', adsterraConfig({}));
  assert.equal(disabled, 'abc');
});

test('validateAdsterra passes valid HTML and rejects invalid output', () => {
  const cfg = adsterraConfig({ ADSTERRA_NATIVE_SRC: nativeSrc, ADSTERRA_SIDE_SRC: sideSrc });
  const nativeHtml = adsterraUnit('inline', cfg);
  const sideHtml = adsterraUnit('side', cfg);
  const validHtml = `${nativeHtml}${sideHtml}`;

  validateAdsterra({ nativeSrc, sideSrc, html: validHtml });

  assert.throws(() => validateAdsterra({ nativeSrc, sideSrc, html: `${validHtml}<!--ad:banner-->` }));
  assert.throws(() => validateAdsterra({ nativeSrc, sideSrc, html: `${validHtml}<!--ad:inline-->` }));
  assert.throws(() => validateAdsterra({ nativeSrc, sideSrc, html: sideHtml }));
  assert.throws(() => validateAdsterra({
    nativeSrc,
    sideSrc,
    html: validHtml.replace(`src="${nativeSrc}"`, ''),
  }));
  assert.throws(() => validateAdsterra({
    nativeSrc,
    sideSrc,
    html: validHtml.replace(`id="container-${nativeKey}"`, ''),
  }));
  assert.throws(() => validateAdsterra({
    nativeSrc,
    sideSrc,
    html: `${validHtml}<div id="container-${nativeKey}"></div>`,
  }));
  assert.throws(() => validateAdsterra({
    nativeSrc,
    sideSrc,
    html: validHtml.replace(`src="${sideSrc}"`, ''),
  }));
  assert.throws(() => validateAdsterra({
    nativeSrc,
    sideSrc,
    html: validHtml.replace(`'key':'${sideKey}'`, ''),
  }));
});
