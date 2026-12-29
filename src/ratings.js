// Star ratings. The markup is rendered by the build and stays hidden unless <html data-ratings="…">
// points at the ratings Worker (ratings/). No accounts: the browser keeps a random id and its own votes.
(() => {
  if (typeof document === 'undefined') return;
  const base = (document.documentElement.dataset.ratings || '').replace(/\/$/, '');
  if (!base) return;

  const VOTER = 'aiticker.ratings.voter';
  const VOTES = 'aiticker.ratings.votes';
  const BATCH = 100;

  // ── pure helpers ───────────────────────────────────────
  const plural = (n) => `${n} rating${n === 1 ? '' : 's'}`;
  const summary = (data, mine) => {
    const you = mine ? `You rated it ${mine}` : '';
    if (!data || !data.count) return you || 'No ratings yet. Be the first.';
    const all = data.count === 1 ? '1 rating' : `${data.avg.toFixed(1)} from ${plural(data.count)}`;
    return you ? `${all} · ${you}` : all;
  };
  const miniText = (data) => (data && data.count > 0 ? `★ ${data.avg.toFixed(1)} (${data.count})` : '');
  const filled = (data, mine) => mine || (data && data.count ? Math.round(data.avg) : 0);
  // Totals as they should look once a vote changes from `prev` to `next` (0 = no vote).
  const optimistic = (data, prev, next) => {
    const had = data && data.count ? data : { avg: 0, count: 0 };
    const was = had.count ? prev : 0;
    const count = had.count + (next ? 1 : 0) - (was ? 1 : 0);
    const sum = had.avg * had.count + next - was;
    return { avg: count > 0 ? sum / count : 0, count: Math.max(0, count) };
  };
  const chunks = (list, size = BATCH) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

  // ── storage ────────────────────────────────────────────
  const storage = (() => {
    try {
      localStorage.setItem('aiticker.ratings.test', '1');
      localStorage.removeItem('aiticker.ratings.test');
      return localStorage;
    } catch { return null; }
  })();
  const votes = (() => {
    try { return JSON.parse(storage.getItem(VOTES)) || {}; } catch { return {}; }
  })();
  const mineOf = (key) => (Object.hasOwn(votes, key) ? votes[key] : 0);
  const remember = (key, stars) => {
    // Re-read first so a vote made in another tab isn't overwritten.
    try { Object.assign(votes, JSON.parse(storage.getItem(VOTES))); } catch {}
    if (stars) votes[key] = stars; else delete votes[key];
    try { storage.setItem(VOTES, JSON.stringify(votes)); return true; } catch { return false; }
  };
  const uuid = () => {
    if (crypto.randomUUID) return crypto.randomUUID();
    const b = crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64;
    b[8] = (b[8] & 63) | 128;
    const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
  };
  const voterId = () => {
    try {
      let id = storage.getItem(VOTER);
      if (!id) { id = uuid(); storage.setItem(VOTER, id); }
      return id;
    } catch { return null; }
  };

  // ── state and rendering ────────────────────────────────
  const nodes = new Map(); // key → Set of widgets and badges
  const cache = new Map(); // key → { avg, count }
  const failed = new Set(); // keys whose totals couldn't be read
  const wanted = new Set(); // keys queued or being fetched
  const busy = new Set(); // keys being saved
  const notes = new Map(); // key → message from a failed save
  const writes = new Map(); // key → number of saves started, so a slow read can't undo one
  const seen = new WeakSet();

  const keyOf = (el) => el.dataset.rate || el.dataset.rateMini;
  const starsIn = (el) => [...el.querySelectorAll('[data-star]')];

  const paint = (el) => {
    const key = keyOf(el);
    const data = cache.get(key);
    if (el.dataset.rateMini !== undefined) {
      const text = miniText(data);
      if (el.textContent !== text) el.textContent = text;
      el.hidden = !text;
      return;
    }
    const mine = mineOf(key);
    const fill = filled(data, mine);
    const stars = starsIn(el);
    const focused = stars.includes(document.activeElement) ? document.activeElement : null;
    const tabStop = focused || stars[(mine || 1) - 1];
    for (const b of stars) {
      const n = Number(b.dataset.star);
      b.classList.toggle('on', n <= fill);
      b.setAttribute('aria-checked', String(n === mine));
      b.tabIndex = b === tabStop ? 0 : -1;
    }
    el.style.setProperty('--avg', String(data && data.count ? Math.round(data.avg * 100) / 100 : 0));
    if (mine) el.dataset.mine = String(mine); else delete el.dataset.mine;
    if (busy.has(key)) el.dataset.busy = ''; else delete el.dataset.busy;
    const sum = el.querySelector('.rate-sum');
    let text = notes.get(key);
    if (!text) {
      if (cache.has(key)) text = summary(data, mine);
      else if (failed.has(key)) text = `Ratings can't be loaded right now.${mine ? ` You rated it ${mine}` : ''}`;
      else text = mine ? `You rated it ${mine}` : '';
    }
    // Only write on change, so screen readers aren't told the same thing twice.
    if (sum && sum.textContent !== text) sum.textContent = text;
    const clear = el.querySelector('.rate-clear');
    if (clear) {
      if (!mine && clear === document.activeElement) stars[0]?.focus();
      clear.hidden = !mine;
    }
  };
  const render = (key) => {
    for (const el of nodes.get(key) || []) {
      if (el.isConnected === false) { nodes.get(key).delete(el); seen.delete(el); } else paint(el);
    }
  };

  // ── loading ────────────────────────────────────────────
  let timer = 0;
  const queue = new Set();
  const want = (key) => {
    if (cache.has(key) || wanted.has(key)) return;
    wanted.add(key);
    queue.add(key);
    timer ||= setTimeout(flush, 50);
  };
  const flush = () => {
    timer = 0;
    const keys = [...queue];
    queue.clear();
    for (const batch of chunks(keys)) load(batch);
  };
  const load = async (keys) => {
    const before = keys.map((k) => writes.get(k) || 0);
    let ratings = null;
    try {
      const res = await fetch(`${base}/ratings?keys=${keys.map(encodeURIComponent).join(',')}`, {
        // Someone who has voted shouldn't get a cached total from before their vote.
        cache: keys.some(mineOf) ? 'no-cache' : 'default',
        signal: AbortSignal.timeout?.(10000),
      });
      if (res.ok) ({ ratings } = await res.json());
    } catch {}
    keys.forEach((key, i) => {
      wanted.delete(key);
      if ((writes.get(key) || 0) !== before[i]) return; // the save's answer is newer
      if (ratings) {
        cache.set(key, ratings[key] || { avg: 0, count: 0 });
        failed.delete(key);
      } else failed.add(key);
      render(key);
    });
  };

  // ── saving ─────────────────────────────────────────────
  const say = (key, message) => { notes.set(key, message); render(key); };
  const save = async (key, stars) => { // stars 0 = remove my rating
    if (busy.has(key)) return;
    const prev = mineOf(key);
    if (stars === prev) return;
    const voter = voterId();
    const had = cache.get(key);
    notes.delete(key);
    if (!voter || !remember(key, stars)) return say(key, 'Your browser is blocking storage, so your rating can\'t be saved.');
    writes.set(key, (writes.get(key) || 0) + 1);
    busy.add(key);
    if (had) cache.set(key, optimistic(had, prev, stars));
    render(key);
    let message = 'Couldn\'t save your rating. Check your connection and try again.';
    try {
      const res = await fetch(`${base}/ratings`, {
        method: stars ? 'PUT' : 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(stars ? { key, stars, voter } : { key, voter }),
        signal: AbortSignal.timeout?.(10000),
      });
      message = 'Couldn\'t save your rating. Please try again.';
      const out = await res.json();
      if (!res.ok) throw new Error(out.error);
      cache.set(key, { avg: out.avg, count: out.count });
      failed.delete(key);
      remember(key, out.mine || 0);
    } catch (e) {
      // The Worker's own messages are written for visitors; anything else isn't.
      remember(key, prev);
      if (had) cache.set(key, had); else cache.delete(key);
      notes.set(key, e.name === 'Error' && e.message ? e.message : message);
    }
    busy.delete(key);
    render(key);
    // A read that was skipped because of this save still needs doing.
    if (!cache.has(key) && !failed.has(key)) want(key);
  };

  // ── finding the markup ─────────────────────────────────
  const watched = new WeakMap(); // observed element → keys to load when it comes into view
  const io = typeof IntersectionObserver === 'function' ? new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      io.unobserve(e.target);
      for (const key of watched.get(e.target) || []) want(key);
      watched.delete(e.target);
    }
  }, { rootMargin: '200px' }) : null;

  const add = (el) => {
    const key = keyOf(el);
    if (!key || seen.has(el)) return;
    seen.add(el);
    if (!nodes.has(key)) nodes.set(key, new Set());
    nodes.get(key).add(el);
    const mini = el.dataset.rateMini !== undefined;
    if (!mini) el.hidden = false;
    paint(el);
    if (cache.has(key)) return;
    // A badge is hidden until it has ratings, and hidden elements never intersect: watch its parent.
    const target = mini ? el.parentElement : el;
    if (!io || !target) return want(key);
    if (!watched.has(target)) watched.set(target, new Set());
    watched.get(target).add(key);
    io.observe(target);
  };
  const SELECTOR = '.rate[data-rate], [data-rate-mini]';
  const scan = (root = document) => {
    if (root.matches?.(SELECTOR)) add(root);
    for (const el of root.querySelectorAll(SELECTOR)) add(el);
  };

  document.addEventListener('click', (e) => {
    const button = e.target.closest?.('.rate [data-star], .rate .rate-clear');
    const el = button?.closest('.rate[data-rate]');
    if (el) save(el.dataset.rate, Number(button.dataset.star || 0));
  });
  // Arrows only move focus; Enter and Space press the focused button, which votes.
  document.addEventListener('keydown', (e) => {
    const star = e.target.closest?.('.rate-stars [data-star]');
    if (!star || e.altKey || e.ctrlKey || e.metaKey) return;
    const stars = starsIn(star.closest('.rate-stars'));
    const i = stars.indexOf(star);
    const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: stars.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = stars[(to + stars.length) % stars.length];
    for (const b of stars) b.tabIndex = b === next ? 0 : -1;
    next.focus();
  });

  window.aitickerRatings = { scan, helpers: { summary, miniText, filled, optimistic, chunks } };
  scan();
  if (typeof MutationObserver === 'function') {
    new MutationObserver((changes) => {
      for (const c of changes) for (const n of c.addedNodes) if (n.nodeType === 1) scan(n);
    }).observe(document.body, { childList: true, subtree: true });
  }
})();
