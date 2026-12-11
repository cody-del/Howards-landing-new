import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// The service-area map on a phone: a one-finger swipe over it must scroll the page, not pan the
// map (visitors used to get stuck on it). Mouse users can still drag it.
const source = await readFile(new URL('./dist/service-area.js', import.meta.url), 'utf8');

// Runs service-area.js against a stub Leaflet and returns the options it passed to L.map().
// `coarse` is what matchMedia('(pointer: coarse)') reports; matchMedia: false leaves it undefined.
async function mapOptions({coarse, matchMedia = true}) {
  let options;
  const chain = new Proxy(function () {}, {get: (target, key) => (key === 'then' ? undefined : chain), apply: () => chain});
  const L = new Proxy({}, {get: (target, key) => (key === 'map' ? (element, opts) => { options = opts; return chain; } : chain)});
  const elements = {
    '#coverage-map': {dataset: {}, hidden: false},
    '#map-fallback': {hidden: false},
    '.map-reset': {hidden: true, addEventListener() {}}
  };
  const loaded = node => setTimeout(() => node.onload?.(), 0);
  const context = {
    L,
    document: {
      querySelector: selector => elements[selector] ?? null,
      createElement: () => ({}),
      head: {insertBefore: loaded, append: loaded, querySelector: () => null}
    },
    fetch: async url => ({ok: true, json: async () => (String(url).includes('cities') ? {features: []} : {features: [{geometry: {type: 'Polygon'}}]})}),
    ResizeObserver: class { observe() {} },
    console
  };
  context.window = context;
  if (matchMedia) context.matchMedia = query => ({matches: query === '(pointer: coarse)' && coarse});
  vm.runInNewContext(source, context);
  for (let i = 0; i < 50 && !options; i++) await new Promise(resolve => setTimeout(resolve, 2));
  assert.ok(options, 'L.map() was not called');
  assert.equal(elements['#coverage-map'].hidden, false, 'the map fell back to the town list');
  return options;
}

test('a swipe over the map on a touch screen scrolls the page', async () => {
  const options = await mapOptions({coarse: true});
  assert.equal(options.dragging, false);
  assert.equal(options.scrollWheelZoom, false);
});

test('mouse users can still drag the map', async () => {
  const options = await mapOptions({coarse: false});
  assert.equal(options.dragging, true);
  assert.equal(options.scrollWheelZoom, false);
});

test('browsers without matchMedia keep map dragging', async () => {
  const options = await mapOptions({coarse: false, matchMedia: false});
  assert.equal(options.dragging, true);
});

test('the town labels on the map are at least 12px on every screen size', async () => {
  // The #coverage-map rules in website-theme.css win over the older .coverage-city-label defaults
  // in styles.css, so they set the size visitors see (11px on phones before December 2026).
  const theme = await readFile(new URL('./dist/website-theme.css', import.meta.url), 'utf8');
  const sizes = [...theme.matchAll(/#coverage-map \.coverage-city-label\{[^}]*?font(?:-size)?:[^;}]*?(\d+)px/g)].map(match => Number(match[1]));
  assert.ok(sizes.length >= 2, 'expected the desktop and phone label rules');
  for (const size of sizes) assert.ok(size >= 12, `label font ${size}px is under 12px`);
});
