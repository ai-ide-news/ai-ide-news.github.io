// Shared build-time helpers and validation for Adsterra ad units.
import assert from 'node:assert/strict';

const URL_RE = /^https:\/\/[a-z0-9.-]+\/[^/\s]+\/([a-f0-9]{32})$/i;

function parseUnit(raw, name) {
  const src = (raw || '').trim();
  if (!src) return { src: '', key: '' };
  const match = URL_RE.exec(src);
  if (!match) {
    throw new Error(`${name} must be a valid https:// Adsterra script URL ending in a 32-character hex key`);
  }
  return { src, key: match[1] };
}

export function adsterraConfig(env = process.env) {
  const native = parseUnit(env.ADSTERRA_NATIVE_SRC, 'ADSTERRA_NATIVE_SRC');
  const side = parseUnit(env.ADSTERRA_SIDE_SRC, 'ADSTERRA_SIDE_SRC');
  return {
    nativeSrc: native.src,
    nativeKey: native.key,
    sideSrc: side.src,
    sideKey: side.key,
    enabled: Boolean(native.src || side.src),
  };
}

export function adsterraUnit(kind, config) {
  if (kind === 'inline' && config?.nativeSrc) {
    return `<div class="ad ad-inline ad-native"><p class="ad-label">Advertisement</p><script async fetchpriority="high" data-cfasync="false" src="${config.nativeSrc}"></script><div id="container-${config.nativeKey}"></div></div>`;
  }
  if (kind === 'side' && config?.sideSrc) {
    return `<div class="ad ad-side"><p class="ad-label">Advertisement</p><div class="ad-box"><script>atOptions={'key':'${config.sideKey}','format':'iframe','height':250,'width':300,'params':{}};</script><script data-cfasync="false" src="${config.sideSrc}"></script></div></div>`;
  }
  return '';
}

export function resolveAdMarkers(html, config) {
  let placed = false;
  return html.replace(/<!--ad:(banner|inline)-->/g, (_match, kind) => {
    if (placed || !config?.nativeSrc) return '';
    placed = true;
    const unit = adsterraUnit('inline', config);
    return kind === 'banner' ? `<div class="wrap">${unit}</div>` : unit;
  });
}

export function validateAdsterra({ nativeSrc = '', sideSrc = '', html = '' }) {
  const cfg = adsterraConfig({ ADSTERRA_NATIVE_SRC: nativeSrc, ADSTERRA_SIDE_SRC: sideSrc });
  assert.ok(!/<!--ad:(banner|inline)-->/.test(html), 'HTML must not contain leftover Adsterra ad markers');
  if (cfg.nativeSrc) {
    assert.ok(html.includes(`src="${cfg.nativeSrc}"`), 'HTML must include the configured Adsterra native banner script');
    const container = `id="container-${cfg.nativeKey}"`;
    const count = html.split(container).length - 1;
    assert.equal(count, 1, `HTML must contain ${container} exactly once (found ${count})`);
  }
  if (cfg.sideSrc) {
    assert.ok(html.includes(`src="${cfg.sideSrc}"`), 'HTML must include the configured Adsterra sidebar script');
    assert.ok(html.includes(`'key':'${cfg.sideKey}'`), 'HTML must include the configured Adsterra sidebar atOptions key');
  }
}
