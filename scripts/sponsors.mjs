// Ad spaces sold directly to companies. A space shows, in order: a booking below, the ad network's unit if one
// is configured, or an "open" placeholder that leads to /advertise/.
//
// To fill a space, add a booking and push:
//   { spot: 'banner', sections: ['home', 'models'], name: 'Acme', text: 'One line about it.', url: 'https://acme.dev/', image: 'sponsors/acme.png', until: '2027-02-28' }
//   spot      'banner' or 'side'
//   sections  where it runs (keys of SECTION_AUDIENCE); leave out for every page
//   image     optional, a file in static/: banner art 1200×160, sidebar art 300×250. Without it, name and text are set in type.
//   until     last day it runs (UTC); the space opens again by itself afterwards
export const BOOKINGS = [];

export const SPOTS = {
  banner: { name: 'Banner', w: 1200, h: 160 },
  side: { name: 'Sidebar', w: 300, h: 250 },
};

// Who sees a space, by the page's section (layout's `active`).
export const SECTION_AUDIENCE = {
  home: 'on the homepage', new: 'on the daily finds page', news: 'on the news page', tools: 'on the AI coding tool pages', models: 'on the AI model pages',
  skills: 'on the agent skill pages', mcp: 'on the MCP server pages', cli: 'on the CLI pages', app: 'on the app pages', companies: 'on the company pages', compare: 'on the price comparison page', resets: 'on the limit resets page',
};

const esc = (s = '') => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const spotMarker = (spot, network = '') => `<!--spot:${spot}-->${network}<!--/spot-->`;

export function bookingFor(spot, section, now, bookings = BOOKINGS) {
  return bookings.find((b) => b.spot === spot && (!b.sections || b.sections.includes(section)) && (!b.until || now < Date.parse(`${b.until}T00:00:00Z`) + 86400e3)) || null;
}

function booked(b, spot, root) {
  const { w, h } = SPOTS[spot];
  const inner = b.image
    ? `<img src="${esc(root + b.image)}" alt="${esc(`${b.name}: ${b.text}`)}" width="${w}" height="${h}" loading="lazy" decoding="async">`
    : `<strong>${esc(b.name)}</strong><span class="spot-text">${esc(b.text)}</span><b class="spot-cta">Visit site ↗</b>`;
  return `<aside class="spot spot-${spot} spot-booked${b.image ? ' spot-image' : ''}" aria-label="Sponsored"><p class="spot-label">Sponsored</p><a class="spot-box" href="${esc(b.url)}" target="_blank" rel="sponsored noopener">${inner}</a></aside>`;
}

export function openSpot(spot, section, root) {
  const { w, h } = SPOTS[spot];
  return `<aside class="spot spot-${spot}" aria-label="Open ad space"><p class="spot-label">Ad space · ${w} × ${h}</p><a class="spot-box" href="${root}advertise/"><i class="spot-crop" aria-hidden="true"></i><strong>This space is open</strong><span class="spot-text">Show your product to developers ${SECTION_AUDIENCE[section] || 'on this page'}.</span><b class="spot-cta">Advertise here</b></a></aside>`;
}

/** Fills the markers of one page. Open placeholders are limited so a page never reads as a wall of empty boxes. */
export function resolveSpots(html, { section, root, now, bookings = BOOKINGS }) {
  section = section.split('/')[0];
  const left = { banner: section === 'home' ? 2 : 1, side: 1 };
  const shown = new Set();
  return html.replace(/<!--spot:(banner|inline|side)-->([\s\S]*?)<!--\/spot-->/g, (_m, kind, network) => {
    const spot = kind === 'side' ? 'side' : 'banner';
    const b = bookingFor(spot, section, now, bookings);
    let unit = '';
    if (b && !shown.has(b)) { shown.add(b); left[spot]--; unit = booked(b, spot, root); }
    else if (network) return network;
    else if (!b && SECTION_AUDIENCE[section] && left[spot] > 0) { left[spot]--; unit = openSpot(spot, section, root); }
    return unit && kind === 'banner' ? `<div class="wrap">${unit}</div>` : unit;
  });
}
