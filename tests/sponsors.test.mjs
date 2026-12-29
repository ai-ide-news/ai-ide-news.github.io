import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingFor, resolveSpots, spotMarker } from '../scripts/sponsors.mjs';

const now = Date.parse('2026-12-29T12:00:00Z');
const page = [spotMarker('banner'), spotMarker('banner'), spotMarker('side'), spotMarker('inline')].join('|');
const count = (s, re) => (s.match(re) || []).length;

test('open spaces are limited per page, with one more banner on the homepage', () => {
  const tools = resolveSpots(page, { section: 'tools/cli', root: '../', now, bookings: [] });
  assert.equal(count(tools, /spot spot-banner/g), 1);
  assert.equal(count(tools, /spot spot-side/g), 1);
  assert.ok(tools.includes('href="../advertise/"'));
  assert.equal(count(resolveSpots(page, { section: 'home', root: '', now, bookings: [] }), /spot spot-banner/g), 2);
  assert.doesNotMatch(tools, /<!--/);
});

test('pages without an ad audience show no placeholders', () => {
  assert.equal(resolveSpots(page, { section: '', root: '', now, bookings: [] }), '|||');
});

test('a booking replaces the placeholder once, is marked sponsored and is escaped', () => {
  const bookings = [{ spot: 'banner', name: 'A<b>', text: 'x', url: 'https://a.dev/' }];
  const html = resolveSpots(page, { section: 'models', root: '../', now, bookings });
  assert.equal(count(html, /spot-booked/g), 1);
  assert.match(html, /rel="sponsored noopener"/);
  assert.ok(html.includes('A&lt;b&gt;'));
  assert.ok(!html.includes('A<b>'));
});

test('bookings run through their last day and only in their sections', () => {
  const bookings = [{ spot: 'side', sections: ['news'], name: 'A', text: 'x', url: 'https://a.dev/', until: '2026-12-29' }];
  assert.ok(bookingFor('side', 'news', now, bookings));
  assert.equal(bookingFor('side', 'tools', now, bookings), null);
  assert.equal(bookingFor('side', 'news', Date.parse('2026-12-30T00:00:00Z'), bookings), null);
});

test('a configured network unit wins over the placeholder but not over a booking', () => {
  const html = spotMarker('side', '<ins>network</ins>');
  assert.equal(resolveSpots(html, { section: 'news', root: '', now, bookings: [] }), '<ins>network</ins>');
  const bookings = [{ spot: 'side', name: 'A', text: 'x', url: 'https://a.dev/' }];
  assert.match(resolveSpots(html, { section: 'news', root: '', now, bookings }), /spot-booked/);
});
