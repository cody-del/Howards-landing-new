import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

// The gold call-to-action buttons carry white, 12-15px uppercase text. WCAG 2.2 SC 1.4.3 treats
// that as normal text (uppercase earns no large-text credit, ratios are not rounded), so every
// state needs at least 4.5:1 against white. See README "Button colours".
const read = name => readFile(new URL(`./dist/${name}`, import.meta.url), 'utf8');
const theme = await read('website-theme.css');
const layout = await read('conversion-layout.css');

// WCAG 2.2 relative luminance and contrast ratio.
const channel = value => {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(i => channel(parseInt(hex.slice(i, i + 2), 16)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
const token = name => {
  const match = theme.match(new RegExp(`--${name}:(#[0-9a-f]{6})[;}]`, 'i'));
  assert.ok(match, `--${name} is defined as a six-digit hex colour`);
  return match[1];
};

test('the contrast maths matches WCAG for known pairs', () => {
  assert.equal(contrast('#000000', '#ffffff').toFixed(2), '21.00');
  // The old button gold, measured at 4.13:1, which failed.
  assert.equal(contrast('#947a32', '#ffffff').toFixed(2), '4.13');
});

test('white text on the gold button background, and on its hover/active colour, is at least 4.5:1', () => {
  const base = token('landing-gold-button');
  const hover = token('landing-gold-button-hover');
  assert.ok(contrast(base, '#ffffff') >= 4.5, `${base} on white is ${contrast(base, '#ffffff').toFixed(2)}:1`);
  assert.ok(contrast(hover, '#ffffff') >= 4.5, `${hover} on white is ${contrast(hover, '#ffffff').toFixed(2)}:1`);
  // Hover/active is a visible step darker, not the same colour.
  assert.ok(luminance(hover) < luminance(base) * 0.75, 'hover is visibly darker than the resting colour');
});

test('every gold button uses the button tokens with white text', () => {
  assert.match(theme, /\.paper-button\{[^}]*background:var\(--landing-gold-button\);[^}]*color:white;/);
  assert.match(theme, /\.paper-button:is\(:hover,:active\)\{background:var\(--landing-gold-button-hover\)\}/);
  assert.match(theme, /\.hardwood-consultation-call:is\(:hover,:active\)\{background:var\(--landing-gold-button-hover\)\}/);
  assert.match(layout, /\.mobile-contact-quote \{\s*background: var\(--landing-gold-button\);\s*color: #fff;/);
  assert.match(layout, /\.mobile-contact-quote:is\(:hover, :active\) \{\s*background: var\(--landing-gold-button-hover\);/);
  // No button background or hover is left on the old failing gold or a hard-coded hover.
  assert.doesNotMatch(theme, /\.paper-button[^{]*\{[^}]*background:var\(--landing-gold\)[;}]/);
  assert.doesNotMatch(theme, /#7c6526/i);
  assert.doesNotMatch(layout, /\.mobile-contact-quote \{[^}]*var\(--landing-gold\)[;)]/);
});

test('the brand gold itself is unchanged for lines, icons and outlines', () => {
  assert.equal(token('landing-gold'), '#947a32');
});
