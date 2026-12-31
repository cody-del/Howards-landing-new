const form = document.querySelector('#consultation-form');
const button = form.querySelector('button[type="submit"]');
const errorBox = document.querySelector('#form-error');
// One Full name box; consultation.mjs still receives firstName and lastName (see splitFullName).
const fields = ['fullName', 'phone', 'email'];
const CALL_US = 'We couldn’t confirm your request. Please call (303) 449-4337 before submitting again.';
// consultation.mjs rejects anything sent sooner than this after the page loads.
const MIN_FILL_MS = 3000;
// The same email pattern consultation.mjs and the main site accept.
const EMAIL = /^(?!\.)(?!.*\.\.)([A-Z0-9_'+\-.]*)[A-Z0-9_+-]@([A-Z0-9][A-Z0-9-]*\.)+[A-Z]{2,}$/i;
// Google Ads conversion "SS - Submit Lead Form", sent with the lead's email for
// enhanced conversions. Email only: the privacy policy discloses a hashed email
// to Google Ads, and its SMS section promises no mobile information goes to
// third parties for marketing, so the phone number is never sent.
const LEAD_CONVERSION = 'AW-11359789040/EwciCLOgwJMdEPC_4qgq';
// GA4, howardsdraperies.com's property. index.html configures it on the production
// host only, and the lead event below is held to the same host.
const GA4_ID = 'G-GQTBSF9LP1';
const GA4_HOSTNAME = 'go.howardsdraperies.com';
let pending = false;

// Cloudflare Turnstile: an invisible human check on the consultation form; consultation-http.mjs
// checks its token. The widget is "Howards Draperies lead forms" in the gbp@shadestrategy.com
// Cloudflare account. Other hosts, such as Netlify previews and localhost, get Cloudflare's
// always-pass test key. The server only checks once TURNSTILE_SECRET_KEY is set in Netlify.
const TURNSTILE_LIVE_HOSTS = ['go.howardsdraperies.com'];
const TURNSTILE_SITE_KEY = TURNSTILE_LIVE_HOSTS.includes(window.location?.hostname) ? '0x4AAAAAAF2pk6Gwsff3y1Q9' : '1x00000000000000000000AA';
let turnstileLoaded;
function humanCheck(form) {
  let widget;
  let failed = false;
  let needsTick = false;
  // When the current token arrived. Cloudflare honours a token for 300 s; a visitor who leaves
  // the tab open while filling the form could otherwise send a stale one ("timeout-or-duplicate").
  let issuedAt = 0;
  // Clears the challenge note, its spacing and its reserved height. Called on Cloudflare's error and
  // expiry callbacks and before every reset (a reset takes Cloudflare's box off the screen), so a
  // later challenge starts again from the "tick" note.
  let clearNote = () => {};
  try {
    // Below the submit button, still inside the form: in interaction-only mode the widget is
    // empty for most visitors, and when Cloudflare does show a challenge (~65 px) it now opens
    // under the button instead of pushing the button down after the page has settled (CLS).
    const container = document.createElement('div');
    container.className = 'lead-form-turnstile';
    // A short note, announced politely, that appears only while a challenge is showing.
    const note = document.createElement('p');
    note.className = 'lead-form-turnstile-note';
    note.setAttribute('aria-live', 'polite');
    form.querySelector('button[type="submit"]').after(note, container);
    // Set once a challenge has been shown since the last reset; only then does a token confirm.
    let challengeShown = false;
    clearNote = () => { challengeShown = false; note.textContent = ''; note.style.minHeight = ''; container.classList.remove('is-interactive'); };
    // Later notes keep the height the "tick" note had (two lines on a narrow phone), so the box
    // under it never moves while the note changes.
    const updateNote = text => {
      if (!note.style.minHeight) note.style.minHeight = `${note.getBoundingClientRect().height}px`;
      note.textContent = text;
    };
    turnstileLoaded ??= new Promise((resolve, reject) => {
      window.onTurnstileLoad = resolve;
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTurnstileLoad';
      script.async = true;
      script.onerror = reject;
      document.head.append(script);
    });
    turnstileLoaded.then(() => {
      widget = window.turnstile.render(container, {
        sitekey: TURNSTILE_SITE_KEY, action: 'consultation', size: 'flexible', appearance: 'interaction-only',
        'refresh-expired': 'auto',
        callback: () => {
          issuedAt = Date.now();
          if (challengeShown) updateNote('Thanks — check complete.');
        },
        'before-interactive-callback': () => {
          needsTick = true;
          challengeShown = true;
          note.textContent = 'One quick check: tick the box below the button.';
          container.classList.add('is-interactive');
          // Once the challenge has its size, bring it on screen, but only for a visitor who is in
          // the form. Someone still reading the page is never scrolled by a challenge (that would
          // be a layout shift they didn't cause).
          if (form.contains(document.activeElement)) {
            setTimeout(() => { try { container.scrollIntoView({block: 'nearest'}); } catch {} }, 150);
          }
        },
        'after-interactive-callback': () => {
          // The challenge has left interactive mode, but Cloudflare hasn't confirmed yet (the token
          // callback above does that). Its box stays on screen, so the note and the spacing stay too:
          // clearing them pulled the box up 35.5 px at 390 px wide (55 px at 320), a layout shift.
          if (note.textContent !== 'Thanks — check complete.') updateNote('Checking…');
        },
        'error-callback': () => { failed = true; clearNote(); },
        'expired-callback': () => { clearNote(); },
      });
    }).catch(() => { failed = true; });
  } catch {
    failed = true;
  }
  return {
    // The token; '' when the check couldn't run (the server then decides); null while the
    // visitor still has to tick the box.
    async token() {
      try {
        // A token that has expired, or is close to it, is swapped for a fresh one first.
        if (widget !== undefined && !failed && (window.turnstile.isExpired?.(widget) || (issuedAt && Date.now() - issuedAt > 270000))) {
          issuedAt = 0;
          clearNote();
          window.turnstile.reset(widget);
        }
      } catch {}
      for (let waited = 0; waited < 8000; waited += 200) {
        if (failed) return '';
        const token = widget !== undefined && window.turnstile.getResponse(widget);
        if (token) return token;
        await new Promise(resolve => setTimeout(resolve, 200));
      }
      return needsTick ? null : '';
    },
    // Tokens work once, so every send attempt needs a fresh one.
    reset() {
      try { if (widget !== undefined) { issuedAt = 0; clearNote(); window.turnstile.reset(widget); } } catch {}
    },
  };
}
const human = humanCheck(form);

// Reported (to Ads, and to GA4 on production) only for a lead GHL confirmed. The transaction id is keyed by the
// contact id, which GHL reuses when the same person submits again, so Google
// counts that person once. Tracking must never hold up or break the form.
function reportLeadConversion(contactId, email) {
  try {
    if (typeof window.gtag !== 'function') return;
    // Set before the conversion fires, or Ads records it without the email. It goes
    // in lowercased but unhashed: the Google tag hashes it in the browser, and only
    // the hash leaves.
    const normalized = String(email || '').trim().toLowerCase();
    if (EMAIL.test(normalized)) window.gtag('set', 'user_data', {email: normalized});
    window.gtag('event', 'conversion', {send_to: LEAD_CONVERSION, transaction_id: `lead_${contactId}`});
    // The main site's GA4 lead event, to GA4 only (send_to) so Ads gets no second
    // event. No email or phone: these parameters go to Google Analytics.
    if (window.location?.hostname === GA4_HOSTNAME) window.gtag('event', 'generate_lead', {send_to: GA4_ID, form_type: 'landing_page'});
  } catch {
    // A blocked or broken tag skips the conversion; the lead is already in GHL.
  }
}

// The first word is the first name and the rest the last name, so compound family
// names ("van der Berg") stay whole, as on Beacon's and John Crawford's landing pages.
function splitFullName(value) {
  const [firstName = '', ...rest] = String(value).trim().split(/\s+/u);
  return {firstName, lastName: rest.join(' ')};
}

function fieldError(name) {
  const value = form.elements[name].value.trim();
  if (!value) return `Please enter your ${{fullName: 'full name', phone: 'phone number', email: 'email address'}[name]}.`;
  if (name === 'fullName') {
    // consultation.mjs requires both names, each up to 100 characters.
    const {firstName, lastName} = splitFullName(value);
    if (!lastName) return 'Please enter your first and last name.';
    if (firstName.length > 100 || lastName.length > 100) return 'Please keep each part of your name under 101 characters.';
  }
  if (name === 'email' && !EMAIL.test(value)) return 'Please enter a valid email address.';
  if (name === 'phone' && !/^\d{10}$|^1\d{10}$/.test(value.replace(/\D/g, ''))) return 'Please enter a 10-digit phone number.';
  return '';
}

function validate(name) {
  const message = fieldError(name);
  const error = document.querySelector(`#${name}-error`);
  error.textContent = message;
  error.hidden = !message;
  form.elements[name].setAttribute('aria-invalid', String(Boolean(message)));
  return !message;
}

for (const name of fields) {
  form.elements[name].addEventListener('input', () => {
    if (form.elements[name].getAttribute('aria-invalid') === 'true') validate(name);
  });
}

// The ad values in this page's address, which consultation.mjs writes in a note on the contact.
// Nothing is saved in the browser, and a problem here never holds up the lead. Cut to the 200
// characters the note keeps, so a very long address can't make the request too large.
const AD_CLICK_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'gbraid', 'wbraid', 'fbclid'];
function adClick() {
  try {
    const params = new URLSearchParams(window.location.search);
    const found = AD_CLICK_KEYS.filter(key => params.get(key)).map(key => [key, params.get(key).slice(0, 200)]);
    return found.length ? Object.fromEntries(found) : undefined;
  } catch {
    return undefined;
  }
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (pending) return;
  errorBox.hidden = true;
  const invalid = fields.filter(name => !validate(name));
  if (invalid.length) {
    form.elements[invalid[0]].focus();
    return;
  }
  pending = true;
  button.disabled = true;
  button.textContent = 'Sending your request…';
  form.setAttribute('aria-busy', 'true');
  let attempted = false;
  try {
    // Someone whose browser autofills the form can be faster than the minimum;
    // wait it out rather than have the lead rejected.
    const wait = MIN_FILL_MS + 100 - performance.now();
    const [token] = await Promise.all([human.token(), wait > 0 && new Promise(resolve => setTimeout(resolve, wait))]);
    if (token === null) throw new Error('Please tick the box to confirm you’re a person, then send again.');
    const payload = Object.fromEntries(new FormData(form));
    // The API contract is unchanged: firstName and lastName, never fullName.
    Object.assign(payload, splitFullName(payload.fullName));
    delete payload.fullName;
    // Time since the page started loading, on this browser's own clock.
    payload.elapsedMs = Math.round(performance.now());
    // FormData leaves unticked boxes out and sends ticked ones as "on"; send
    // both SMS opt-ins as booleans.
    payload.smsTransactional = form.elements.smsTransactional.checked === true;
    payload.smsMarketing = form.elements.smsMarketing.checked === true;
    payload.adClick = adClick();
    payload['cf-turnstile-response'] = token;
    attempted = true;
    const response = await fetch('/api/consultation', {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(payload),
      // AbortSignal.timeout is missing before Safari 16 (iOS 15 iPads); send
      // without a timeout there rather than fail.
      signal: AbortSignal.timeout?.(20000),
    });
    const result = await response.json();
    if (!response.ok || result.success !== true) throw new Error(result.error || CALL_US);
    reportLeadConversion(result.contactId, payload.email);
    form.hidden = true;
    form.reset();
    const success = document.querySelector('#consultation-success');
    success.hidden = false;
    success.focus();
  } catch (error) {
    errorBox.textContent = error.name === 'TimeoutError' || error instanceof TypeError || error instanceof SyntaxError
      ? CALL_US
      : error.message;
    errorBox.hidden = false;
  } finally {
    if (attempted) human.reset();
    pending = false;
    button.disabled = false;
    button.textContent = 'Request My Consultation';
    form.removeAttribute('aria-busy');
  }
});
