/**
 * What ad visitors need from this page (2026-12-18): the ads also sell blinds, shutters and drapery,
 * so the first screen names them; phones show the number itself; common questions are answered.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const html = await readFile(new URL('./dist/index.html', import.meta.url), 'utf8');
const layout = await readFile(new URL('./dist/conversion-layout.css', import.meta.url), 'utf8');
const hero = html.slice(html.indexOf('<section class="paper-hero"'), html.indexOf('</section>'));

test('the first screen names motorized shades and the other treatments the ads sell', () => {
  assert.match(hero, /<h1 id="paper-heading">Motorized Shades &amp; Custom Window Treatments in Boulder<\/h1>/);
  for (const product of ['blinds', 'shutters', 'drapery']) assert.ok(hero.includes(product), product);
});

test('phones show the number in the header, in the format call tracking swaps', () => {
  assert.match(hero, /class="paper-header-phone" href="tel:\+13034494337"[^>]*>[\s\S]*?<span>\(303\) 449-4337<\/span><\/a>/);
  const phones = layout.slice(layout.indexOf('@media (max-width: 767px)'));
  assert.match(phones, /\.paper-header \.paper-header-phone span \{\s*display: inline;/);
  assert.match(phones, /\.paper-header \.paper-header-button \{\s*display: none;/);
});

test('common questions are answered before the closing section, without script', () => {
  const start = html.indexOf('id="questions"');
  assert.ok(start > 0 && start < html.indexOf('id="closing-heading"'));
  const section = html.slice(start, html.indexOf('</section>', start));
  assert.equal(section.match(/<details><summary>[^<]+\?<\/summary><p>[^<]+<\/p><\/details>/g)?.length, 6);
});

test('the page never calls the consultation free until Howard’s confirms the offer', () => {
  const copy = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<(script|style)[\s\S]*?<\/\1>/g, '').replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(copy, /\b(?:free|complimentary|no charge)\b/i);
});
