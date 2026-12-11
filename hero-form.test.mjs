import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

// The conversion layout: one consultation form, in the hero, that every consultation
// button and the sticky phone bar scroll to. See README "Conversion layout".
const html = await readFile(new URL('./dist/index.html', import.meta.url), 'utf8');
const formJs = await readFile(new URL('./dist/form.js', import.meta.url), 'utf8');
const heroStart = html.indexOf('<section class="paper-hero"');
const hero = html.slice(heroStart, html.indexOf('</section>', heroStart));
const form = html.slice(html.indexOf('<form id="consultation-form"'), html.indexOf('</form>'));

test('there is one form, and it and its submit button sit in the hero', () => {
  assert.equal(html.match(/<form\b/g)?.length, 1);
  assert.ok(heroStart >= 0);
  assert.ok(hero.includes('<form id="consultation-form"'));
  assert.ok(hero.includes('<button class="paper-button hardwood-submit" type="submit">'));
  // The anchor every button links to wraps the form and its thank-you message.
  const anchor = hero.indexOf('<div id="consultation" class="consultation-anchor"');
  assert.ok(anchor >= 0 && anchor < hero.indexOf('<form id="consultation-form"'));
  assert.ok(hero.indexOf('id="consultation-success"') > hero.indexOf('</form>'));
  assert.equal(html.match(/id="consultation"/g)?.length, 1);
});

test('the form asks for full name, phone and email only (plus the hidden trap and SMS opt-ins)', () => {
  const inputs = [...form.matchAll(/<input id="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(inputs, ['website', 'fullName', 'phone', 'email', 'smsTransactional', 'smsMarketing']);
});

test('every consultation link scrolls to the one form', () => {
  const hashLinks = [...html.matchAll(/href="#([^"]*)"/g)].map(([, target]) => target);
  // Only the skip link and the form's Google rating line (to the reviews) point anywhere else.
  assert.deepEqual([...new Set(hashLinks)].sort(), ['consultation', 'paper-heading', 'reviews']);
  assert.equal(hashLinks.filter(target => target === 'reviews').length, 1);
  assert.ok(hashLinks.filter(target => target === 'consultation').length >= 4);
  for (const [, href, text] of html.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    if (/consultation|quote/i.test(text.replace(/<[^>]+>/g, '')) && !href.startsWith('https://howardsdraperies.com/')) {
      assert.equal(href, '#consultation', text);
    }
  }
});

test('the form card shows the verified Google rating between its heading and the first field', () => {
  // Google Business Profile "Howard's Draperies, Blinds, & Shades", Boulder CO: 4.8 from 37 reviews, read 2026-12-10.
  const trust = form.match(/<p class="form-trust"><a href="#reviews"><span class="form-trust-stars" aria-hidden="true">(?:<svg\b[^>]*>[\s\S]*?<\/svg>){5}<\/span>([^<]*)<\/a><\/p>/);
  assert.ok(trust, 'rating line missing');
  assert.equal(trust[1], '4.8 on Google · 37 reviews');
  assert.ok(form.indexOf('</h2>') < trust.index && trust.index < form.indexOf('<input'));
  assert.equal(html.match(/on Google · /g)?.length, 1);
  assert.equal(html.match(/id="reviews"/g)?.length, 1);
});

test('the name field has no example name for a placeholder', () => {
  const name = form.match(/<input id="fullName"[^>]*>/)[0];
  assert.doesNotMatch(name, /placeholder=/);
  assert.doesNotMatch(html, /Smith/);
});

test('placeholders reach 4.5:1 on the field and stay lighter than typed text (WCAG 2.2 1.4.3)', async () => {
  const css = await readFile(new URL('./dist/conversion-layout.css', import.meta.url), 'utf8');
  const theme = await readFile(new URL('./dist/website-theme.css', import.meta.url), 'utf8');
  const placeholder = css.match(/\.conversion-hero-grid \.hardwood-field input::placeholder \{\s*color: (#[0-9a-f]{6});/)[1];
  const field = theme.match(/\.hardwood-field input\{[^}]*background:(#[0-9a-f]{6})/)[1];
  const ink = theme.match(/--landing-ink:(#[0-9a-f]{6})/)[1];
  const luminance = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);
  assert.ok(ratio(placeholder, field) >= 4.5, `placeholder ${placeholder} on ${field} is ${ratio(placeholder, field).toFixed(2)}:1`);
  assert.ok(luminance(placeholder) > luminance(ink), 'placeholder must stay lighter than typed text');
});

test('the sticky phone bar has Call on the left and the form on the right, and starts hidden', () => {
  const bar = html.slice(html.indexOf('<nav class="mobile-contact"'), html.indexOf('</nav>', html.indexOf('<nav class="mobile-contact"')));
  assert.ok(bar.startsWith('<nav class="mobile-contact" aria-label="Quick contact" hidden>'));
  const links = [...bar.matchAll(/<a class="([^"]+)" href="([^"]+)"/g)].map(([, className, href]) => [className, href]);
  assert.deepEqual(links, [['mobile-contact-call', 'tel:+13034494337'], ['mobile-contact-quote', '#consultation']]);
  assert.ok(html.includes('<script src="conversion-layout.js?v=20261210"></script>'));
});

test('the sticky bar shows the number its call link dials, so call tracking can swap it', async () => {
  const bar = html.slice(html.indexOf('<nav class="mobile-contact"'), html.indexOf('</nav>', html.indexOf('<nav class="mobile-contact"')));
  const call = bar.match(/<a class="mobile-contact-call" href="([^"]+)" aria-label="([^"]+)">[\s\S]*?<\/svg><span>([^<]+)<\/span><\/a>/);
  assert.ok(call, 'call link with an icon and a text label');
  const [, href, ariaLabel, text] = call;
  assert.equal(href, 'tel:+13034494337');
  assert.equal(text, 'Call (303) 449-4337');
  const digits = href.replace(/\D/g, '').slice(-10);
  assert.equal(text, `Call (${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`);
  assert.equal(ariaLabel, 'Call Howard’s Draperies at (303) 449-4337');
  assert.match(bar, /<a class="mobile-contact-quote" href="#consultation">Request a Consultation<\/a>$/);
  // The call side never wraps or clips its number on a 320 px phone.
  const css = await readFile(new URL('./dist/conversion-layout.css', import.meta.url), 'utf8');
  assert.match(css, /\.mobile-contact \{[^}]*grid-template-columns: auto minmax\(0, 1fr\);/);
  assert.match(css, /\.mobile-contact-call \{[^}]*white-space: nowrap;/);
  assert.match(css, /\.mobile-contact-call svg \{\s*flex: none;/);
  assert.ok(html.includes('<link rel="stylesheet" href="conversion-layout.css?v=20261212-placeholder"/>'));
});

// Runs form.js against a stub page; returns what it posted (or null) and the name error shown.
async function submit(fullName) {
  const node = () => ({hidden: true, textContent: '', disabled: false, setAttribute() {}, removeAttribute() {}, getAttribute: () => null, addEventListener() {}, focus() {}});
  const values = {fullName, phone: '(303) 555-0100', email: 'jane@example.com'};
  const elements = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, {...node(), value}]));
  elements.smsTransactional = {...node(), checked: false};
  elements.smsMarketing = {...node(), checked: false};
  const nodes = {};
  let listener, body = null;
  vm.runInNewContext(formJs, {
    window: {},
    document: {querySelector: selector => selector === '#consultation-form'
      ? {...node(), elements, querySelector: node, addEventListener: (name, callback) => { listener = callback; }, reset() {}}
      : (nodes[selector] ??= node())},
    performance: {now: () => 10_000},
    FormData: class { *[Symbol.iterator]() { yield* Object.entries(values); } },
    fetch: async (url, request) => { body = JSON.parse(request.body); return {ok: true, json: async () => ({success: true, contactId: 'abc123'})}; },
    AbortSignal: {timeout: () => undefined},
    setTimeout,
  });
  await listener({preventDefault() {}});
  return {body, nameError: nodes['#fullName-error']?.textContent};
}

test('the full name is split into the firstName and lastName the API expects', async () => {
  const {body} = await submit('  Jane   van der Berg ');
  assert.equal(body.firstName, 'Jane');
  assert.equal(body.lastName, 'van der Berg');
  assert.equal('fullName' in body, false);
});

test('a one-word name is caught in the browser and nothing is sent', async () => {
  const {body, nameError} = await submit('Jane');
  assert.equal(body, null);
  assert.equal(nameError, 'Please enter your first and last name.');
});
