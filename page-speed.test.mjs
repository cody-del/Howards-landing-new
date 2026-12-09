import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, access} from 'node:fs/promises';

// Page speed on a phone (see README "Page speed"): the hero photo comes from this site and is
// preloaded, nothing third-party blocks the first paint, and the map and gallery wait until needed.
const read = path => readFile(new URL(`./dist/${path}`, import.meta.url), 'utf8');
const exists = path => access(new URL(`./dist/${path}`, import.meta.url));
const html = await read('index.html');
const head = html.slice(0, html.indexOf('</head>'));
const css = {
  styles: await read('styles.css'),
  theme: await read('website-theme.css'),
  layout: await read('conversion-layout.css'),
};
const gallery = await read('gallery.js');
const serviceArea = await read('service-area.js');

test('no photo comes from the rate-limited r2.dev address', () => {
  for (const [name, text] of Object.entries({html, ...css})) assert.ok(!text.includes('r2.dev'), name);
});

test('the hero photo is preloaded at high priority, the phone size on phones, and matches the CSS', async () => {
  const preloads = [...head.matchAll(/<link rel="preload" as="image" href="([^"]+)" media="([^"]+)" fetchpriority="high"\/>/g)]
    .map(([, href, media]) => ({href, media}));
  assert.deepEqual(preloads, [
    {href: 'assets/media/IMG_3704_d7b55e53-900.webp', media: '(max-width: 767px)'},
    {href: 'assets/media/IMG_3704_d7b55e53.webp', media: '(min-width: 768px)'},
  ]);
  // The ::before background must ask for the exact file that was preloaded, or it downloads twice.
  assert.ok(css.layout.includes("url('assets/media/IMG_3704_d7b55e53.webp')"));
  const phone = css.layout.slice(css.layout.indexOf('@media (max-width: 767px)'));
  assert.ok(phone.includes("url('assets/media/IMG_3704_d7b55e53-900.webp')"));
  for (const {href} of preloads) await exists(href);
});

test('no render-blocking request leaves the site before the first paint', async () => {
  for (const [name, text] of Object.entries(css)) assert.ok(!/@import/.test(text), `${name} has no @import`);
  assert.ok(!html.includes('fonts.googleapis.com'));
  const stylesheets = [...head.matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map(([, href]) => href);
  assert.ok(stylesheets.every(href => !/^(https?:)?\/\//.test(href)), stylesheets.join());
  // Manrope (hero text and form) is self-hosted and preloaded.
  assert.ok(head.includes('<link rel="preload" as="font" type="font/woff2" href="assets/fonts/manrope-latin.woff2" crossorigin/>'));
  assert.ok(css.theme.includes('url(assets/fonts/manrope-latin.woff2)'));
  assert.ok(css.styles.includes('url(assets/fonts/inter-latin.woff2)'));
  await exists('assets/fonts/manrope-latin.woff2');
  await exists('assets/fonts/inter-latin.woff2');
});

test('Leaflet is not in the first load; service-area.js fetches it when the map nears the screen', () => {
  assert.ok(!html.includes('leaflet'));
  assert.match(serviceArea, /new IntersectionObserver\([\s\S]*rootMargin: '600px 0px'/);
  assert.ok(serviceArea.includes("href: 'vendor/leaflet/leaflet.css'"));
  assert.ok(serviceArea.includes("src: 'vendor/leaflet/leaflet.js'"));
});

test('every photo below the hero is lazy, and every srcset file exists', async () => {
  const images = [...html.matchAll(/<img\b[^>]*>/g)].map(([tag]) => tag).filter(tag => !tag.includes('assets/logo.webp'));
  assert.equal(images.length, 11);
  for (const tag of images) {
    assert.ok(tag.includes('loading="lazy"'), tag);
    const srcset = tag.match(/srcset="([^"]+)"/)?.[1];
    assert.ok(srcset && tag.includes('sizes="'), tag);
    for (const candidate of srcset.split(',')) await exists(candidate.trim().split(' ')[0]);
  }
});

test('the gallery copies stay lazy instead of downloading at page load', () => {
  assert.ok(!gallery.includes("'eager'"));
  assert.ok(gallery.includes('data-$1='));
});
