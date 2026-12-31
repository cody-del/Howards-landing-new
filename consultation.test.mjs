import {test} from 'node:test';
import assert from 'node:assert/strict';
import {submitConsultation, GHL_UPSERT_URL, LEAD_TAG, LEAD_SOURCE, MIN_FILL_MS, SMS_TRANSACTIONAL_TAG, SMS_MARKETING_TAG} from './consultation.mjs';

const env = {GHL_PRIVATE_TOKEN: 'pit-test', GHL_LOCATION_ID: 'location-1'};
const valid = {firstName: 'Test', lastName: 'Person', phone: '(303) 555-0123', email: 'test@example.com', website: '', elapsedMs: 20000};
const mustNotCall = () => {throw Error('must not call');};
const created = async () => ({ok: true, status: 201, json: async () => ({new: true, contact: {id: 'contact-1'}})});

test('incomplete, invalid and spam requests never reach GHL', async () => {
  for (const data of [
    null, [], {},
    {...valid, phone: '123'}, {...valid, email: 'invalid'}, {...valid, email: 'a@b.c'},
    {...valid, lastName: ' '}, {...valid, firstName: 'x'.repeat(101)},
    {...valid, website: 'https://spam.example'},
    {...valid, elapsedMs: undefined}, {...valid, elapsedMs: MIN_FILL_MS - 1},
    {...valid, elapsedMs: '20000'}, {...valid, elapsedMs: 20000.5},
    {...valid, smsTransactional: 'on'}, {...valid, smsMarketing: 'true'}, {...valid, smsMarketing: 1},
  ]) {
    const result = await submitConsultation(data, {env, fetcher: mustNotCall, rateLimited: mustNotCall});
    assert.equal(result.status, 400);
    assert.equal(result.body.success, false);
  }
});

test('upserts the contact into GHL tagged google_landing_page and returns its id', async () => {
  let sent;
  const result = await submitConsultation({...valid, firstName: ' Test ', email: ' Test@Example.com '}, {
    env,
    fetcher: async (url, request) => {
      sent = {url, method: request.method, headers: request.headers, body: JSON.parse(request.body)};
      return created();
    },
  });
  assert.deepEqual(result, {status: 200, body: {success: true, contactId: 'contact-1'}});
  assert.equal(sent.url, GHL_UPSERT_URL);
  assert.equal(sent.method, 'POST');
  assert.equal(sent.headers.Authorization, 'Bearer pit-test');
  assert.equal(sent.headers.Version, '2021-07-28');
  assert.deepEqual(sent.body, {
    locationId: 'location-1', firstName: 'Test', lastName: 'Person', phone: '(303) 555-0123', email: 'test@example.com',
    source: 'Motorized Shades Page', tags: ['google_landing_page'],
  });
  assert.equal(LEAD_TAG, 'google_landing_page');
  assert.equal(LEAD_SOURCE, 'Motorized Shades Page');
});

test('adds each SMS opt-in tag only when its box was ticked', async () => {
  const tagsFor = async consent => {
    let tags;
    await submitConsultation({...valid, ...consent}, {env, fetcher: async (url, request) => {
      tags = JSON.parse(request.body).tags;
      return created();
    }});
    return tags;
  };
  // The tags howardsdraperies.com/api/leads/ adds, so the same GHL workflows apply.
  assert.equal(SMS_TRANSACTIONAL_TAG, 'SMS Transactional Opt-In');
  assert.equal(SMS_MARKETING_TAG, 'SMS Marketing Opt-In');
  assert.deepEqual(await tagsFor({}), ['google_landing_page']);
  assert.deepEqual(await tagsFor({smsTransactional: false, smsMarketing: false}), ['google_landing_page']);
  assert.deepEqual(await tagsFor({smsTransactional: true, smsMarketing: false}), ['google_landing_page', 'SMS Transactional Opt-In']);
  assert.deepEqual(await tagsFor({smsTransactional: false, smsMarketing: true}), ['google_landing_page', 'SMS Marketing Opt-In']);
  assert.deepEqual(await tagsFor({smsTransactional: true, smsMarketing: true}), ['google_landing_page', 'SMS Transactional Opt-In', 'SMS Marketing Opt-In']);
});

test('falls back to GHL_API_KEY, and refuses to send without credentials', async t => {
  t.mock.method(console, 'error', () => {});
  let auth;
  await submitConsultation(valid, {env: {GHL_API_KEY: 'pit-legacy', GHL_LOCATION_ID: 'location-1'}, fetcher: async (url, request) => {
    auth = request.headers.Authorization;
    return created();
  }});
  assert.equal(auth, 'Bearer pit-legacy');
  for (const missing of [{}, {GHL_PRIVATE_TOKEN: 'pit-test'}, {GHL_LOCATION_ID: 'location-1'}]) {
    const result = await submitConsultation(valid, {env: missing, fetcher: mustNotCall});
    assert.equal(result.status, 500);
    assert.match(result.body.error, /\(303\) 449-4337/);
  }
});

test('exactly the minimum fill time is accepted', async () => {
  const result = await submitConsultation({...valid, elapsedMs: MIN_FILL_MS}, {env, fetcher: created});
  assert.equal(result.status, 200);
});

test('never reports success unless GHL returns a contact id', async t => {
  t.mock.method(console, 'error', () => {});
  for (const fetcher of [
    async () => ({ok: false, status: 401, json: async () => ({message: 'Invalid JWT'})}),
    async () => ({ok: false, status: 422, json: async () => ({message: 'Unprocessable'})}),
    async () => ({ok: true, status: 200, json: async () => ({contact: {}})}),
    async () => ({ok: true, status: 200, json: async () => ({})}),
    async () => ({ok: true, status: 200, json: async () => {throw new SyntaxError('Unexpected token <');}}),
    async () => {throw new TypeError('fetch failed');},
  ]) {
    const result = await submitConsultation(valid, {env, fetcher});
    assert.equal(result.status, 502);
    assert.equal(result.body.success, false);
    assert.match(result.body.error, /\(303\) 449-4337/);
  }
});

test('rate-limited visitors are told to wait, and only valid leads count toward the limit', async () => {
  const limited = await submitConsultation(valid, {env, fetcher: mustNotCall, rateLimited: () => true});
  assert.equal(limited.status, 429);
  assert.equal(limited.body.success, false);
  let checks = 0;
  await submitConsultation({...valid, phone: '1'}, {env, fetcher: mustNotCall, rateLimited: () => {checks++; return false;}});
  assert.equal(checks, 0);
});

test('a visit from an ad adds one dated note after the contact is saved, and changes nothing else on it', async () => {
  const send = async adClick => {
    const calls = [];
    const result = await submitConsultation({...valid, adClick}, {env, fetcher: async (url, request) => {
      calls.push({url, headers: request.headers, body: JSON.parse(request.body)});
      return created();
    }});
    assert.deepEqual(result, {status: 200, body: {success: true, contactId: 'contact-1'}});
    return calls;
  };
  const [contact, note, ...rest] = await send({utm_term: 'motorized shades', gclid: 'Cj0-1', gbraid: 'gb-1', wbraid: 'wb-1', email: 'x@example.com'});
  assert.equal(rest.length, 0);
  assert.equal(note.url, 'https://services.leadconnectorhq.com/contacts/contact-1/notes');
  assert.equal(note.headers.Authorization, 'Bearer pit-test');
  const lines = note.body.body.split('\n');
  assert.match(lines[0], /^Ad and campaign details from the visitor's link \(\d{4}-\d\d-\d\d \d\d:\d\d UTC\)$/);
  assert.deepEqual(lines.slice(1), ['utm_term: motorized shades', 'gclid: Cj0-1', 'gbraid: gb-1', 'wbraid: wb-1']);
  // No ad values, or none we know: no note, and the same contact as with them.
  for (const none of [undefined, null, 'gclid', ['gclid'], {}, {email: 'x@example.com', gclid: '  ', utm_term: {a: 1}}]) {
    const calls = await send(none);
    assert.equal(calls.length, 1, JSON.stringify(none));
    assert.deepEqual(calls[0].body, contact.body);
  }
  const [, messy] = await send({utm_campaign: 'a\nPhone:\u0000 1', gclid: 'x'.repeat(400)});
  assert.deepEqual(messy.body.body.split('\n').slice(1), ['utm_campaign: a Phone: 1', `gclid: ${'x'.repeat(200)}`]);
});

test('a failed ad-click note keeps the lead, and logs no values', async t => {
  const logged = [];
  t.mock.method(console, 'error', (...args) => logged.push(args.join(' ')));
  for (const note of [async () => ({ok: false, status: 403}), async () => {throw new TypeError('Cj0-1 failed');}]) {
    const result = await submitConsultation({...valid, adClick: {gclid: 'Cj0-1'}}, {env, fetcher: url => (url.endsWith('/notes') ? note() : created())});
    assert.deepEqual(result, {status: 200, body: {success: true, contactId: 'contact-1'}});
  }
  assert.deepEqual(logged, ['[consultation] GHL did not save the ad-click note (HTTP 403)', '[consultation] GHL ad-click note failed: TypeError']);
});
