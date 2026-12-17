# Howard’s Draperies — Motorized Shades

Standalone motorized-shades landing page for Boulder and the Front Range, served at https://go.howardsdraperies.com/ (Netlify site `howardsnewlanding`).

## Netlify

The checked-in `netlify.toml` publishes `dist` as static files and deploys one function, `netlify/functions/consultation.mjs`, at `/api/consultation`. The build command only runs the tests, so a failing test stops the deploy. No dependency installation or Next.js adapter is needed.

The function needs two environment variables on this Netlify site, available to Functions in every deploy context:

- `GHL_PRIVATE_TOKEN`: a GoHighLevel Private Integration token for Howard’s location that can write contacts. `GHL_API_KEY` is read if it is not set.
- `GHL_LOCATION_ID`: Howard’s GoHighLevel location ID.

Without them, every submission is refused and the visitor is asked to call. Netlify applies new values on the next deploy.

The site sends the main site’s `Referrer-Policy` and `Permissions-Policy` headers, plus `X-Content-Type-Options: nosniff`. There is no Content-Security-Policy: a policy would have to allow the service-area map’s OpenStreetMap tiles and ClickCease’s script, frame and worker.

## Local preview

Run `node server.mjs --mock` (Node 22+) and open http://localhost:4319. `--mock` answers the form the way GoHighLevel does, without credentials or sending anything. Without it, the server reads `GHL_PRIVATE_TOKEN` and `GHL_LOCATION_ID` from the environment, and a submitted form creates a real contact.

## Conversion layout

Since December 2026 the page follows the layout of Beautiful Blinds' and John Crawford's landing pages (`cody-del/beautifullanding`, `cody-del/johncrawfordlanding`):

- **One form, in the hero.** The consultation form sits beside the headline on desktop and right under the headline and one-line description on phones. The hero photo ends just below the top of the form card (`dist/conversion-layout.js` measures it, so it follows text size and error messages). The form asks for Full name, Phone and Email, then the two SMS opt-ins (unchanged, right above the button), the button and the Privacy/Terms note.
- **Every consultation button scrolls to it** (`#consultation`): the header button, the sticky phone bar, the "Why Howard's" and gallery buttons, and the closing section. The closing section keeps its heading and copy, with one button back to the form and the phone number.
- **Sticky phone bar** (phones only): "Call (303) 449-4337" on the left, Request a Consultation on the right. The call link shows the number it dials so Google Ads call tracking can swap it for ad visitors; its column is as wide as the number needs and never wraps, and the consultation link takes the rest (two lines on narrow phones). It starts hidden and `conversion-layout.js` shows it only once the form is off screen; it hides again while a form field has focus or the on-screen keyboard is open.
- **Removed as repetition:** the hero checklist, the hero's call and consultation buttons, the "Since 1976 / Hunter Douglas / Custom Fit" strip, the form's reassurance line, the closing checklist and call button, and the service-area button. The reviews, photos, gallery, benefits, service-area map and every section id used by ad sitelinks (`#reviews`, `#why-howards`, `#benefits`, `#service-area`, `#gallery`, `#consultation`) stay.

Under the form heading, one line shows the Google rating (4.8 from 37 reviews, read from the Google Business Profile on 2026-12-10) and links to `#reviews`; refresh the numbers in `dist/index.html` and `hero-form.test.mjs` together. On phones the form's spacing and line heights are tightened (CSS only) so the button ends on the first 390x844 screen under the two SMS opt-ins; the opt-in wording, order and 12px text are unchanged, and `sms-consent.test.mjs` pins the opt-in block byte for byte. The name field has no example placeholder, and the remaining placeholders are a lighter grey than typed text but still reach 4.5:1 on the field (`#72726a` on `#fafaf8`, 4.64:1; `hero-form.test.mjs` checks it).

`dist/conversion-layout.css` holds the layout (loaded after `website-theme.css`), including a size-matched fallback for Manrope so the form doesn't move when the web font arrives. `hero-form.test.mjs` pins one form, its place in the hero, the fields, the links to it, the sticky bar and the full-name split.

## Consultation form

The form posts to `/api/consultation`, which upserts the contact straight into Howard’s GoHighLevel location. It follows Shutter Factory’s landing pages (`cody-del/shutter-factory-landing-page`, `netlify/functions/lead.ts` and `TRACKING.md`).

Every lead carries one tag, `google_landing_page`, and the source `Motorized Shades Page`. The follow-up workflow is triggered inside GoHighLevel by that tag, so the tag *is* the enrolment; this code makes no workflow call. GHL matches tags literally. Renaming the tag silently detaches new leads from the workflow, so change the GHL trigger in the same sitting. On Shutter Factory the tag moved `Website Lead` → `Landing Page` → `google_landing_page`.

Spam protection, in `consultation.mjs` and `consultation-http.mjs`:

- **Hidden field:** `website` is hidden from people and skipped by the keyboard; a request that fills it in is refused. It is named like the main site’s trap field, because browsers autofill fields whose names mention “company”.
- **Fill time:** `form.js` sends the time since the page loaded, measured on the visitor’s own clock, and waits until 3 seconds have passed before sending. Anything faster is refused.
- **Same-site JSON only:** requests from another origin, non-JSON bodies, and bodies over 8 KiB are refused.
- **Validation:** all four fields are required; the phone needs 10 digits and the email must pass the main site’s check. The page asks for one Full name; `form.js` sends the first word as `firstName` and the rest as `lastName` (so “van der Berg” stays whole) and asks for both names before sending.
- **Rate limit:** 5 leads per visitor every 15 minutes, held in memory.

There is no captcha: a visible challenge on a paid-traffic form costs conversions. Refused requests get a message with Howard’s phone number and never reach GHL. The visitor sees the thank-you message only when GHL returns a contact id, and the function passes that id back so ad conversions can be reported for real leads only. Anything else asks the visitor to call (303) 449-4337.

## Cloudflare Turnstile

`dist/form.js` adds an invisible Cloudflare Turnstile human check to the consultation form; visitors only see a checkbox if Cloudflare wants one. The widget sits directly below the submit button, still inside the form, so a challenge opens under the button instead of pushing it down after the page has settled (layout shift); while a challenge shows, a short polite live note ("One quick check: tick the box below the button."; it changes to "Thanks — check complete." once the box is ticked and stays until the widget is reset, so the success box never jumps) appears above it, and the widget is scrolled into view only if the visitor is in the form (focus inside it), so a challenge never scrolls someone who is still reading. `turnstile.mjs` checks the token in the function (`consultation-http.mjs`) before anything reaches GoHighLevel, refuses the lead with a 403 when the token is missing or refused, and never passes the token on. If Cloudflare can't be reached (3-second timeout, HTTP error or a non-JSON answer), the lead goes through rather than being lost. A token older than 270 seconds (Cloudflare honours them for 300) is refreshed before sending.

- Widget: "Howards Draperies lead forms" in the gbp@shadestrategy.com Cloudflare account (Managed mode, shared with howardsdraperies.com).
- Site key: `0x4AAAAAAF2pk6Gwsff3y1Q9` (public, in `form.js`), used only on `go.howardsdraperies.com`. Every other host, such as deploy previews and localhost, uses Cloudflare's always-pass test key `1x00000000000000000000AA` and needs no secret.
- Secret: the Netlify variable `TURNSTILE_SECRET_KEY` on `howardsnewlanding` (Production context, Functions scope, marked secret). Without it the check is off. Functions read it at deploy time, so redeploy after setting it.
- The Privacy Policy here is a copy of the main site's (`legal-pages.mjs`), so it will mention Turnstile once howardsdraperies.com's policy does and the copy is refreshed.

## SMS consent

The form has the same two A2P 10DLC opt-ins as howardsdraperies.com's forms (`client/src/components/SmsConsentFields.tsx` in `cody-del/howards-draperies`): one for transactional messages and one for marketing and promotional messages. Both are unticked and optional, so they never block a lead. Each names the registered business, `VVD Ventures LLC DBA Howard's Draperies`, and states the message frequency, that message and data rates may apply, and HELP and STOP. Below the button, the note links the Privacy Policy and Terms of Service on this domain, whose SMS sections cover these opt-ins, and says SMS consent is not shared with third parties.

`form.js` sends both as booleans, `smsTransactional` and `smsMarketing`. A ticked box adds the main site's GHL tag, `SMS Transactional Opt-In` or `SMS Marketing Opt-In`, next to `google_landing_page`, so Howard's texting workflows treat landing page leads the same way. A phone number alone is not consent: any GHL step that texts these leads must check for the matching tag. Change the wording only together with the main site's, and keep it the same as the A2P campaign registration.

`sms-consent.test.mjs` pins the boxes, the wording, the links and the booleans `form.js` sends.

## Privacy Policy and Terms

`/privacy-policy/` and `/terms-of-service/` are copies of howardsdraperies.com's pages, so the form's policy links and the footer's stay on this domain. The main site owns the wording; the copies keep its text word for word and drop only its markup. When the main site changes either page, run `node legal-pages.mjs` and commit `dist/privacy-policy/` and `dist/terms-of-service/`. The script refuses anything but plain text, headings, lists and links. The build does not run it, so a main-site outage can't stop a deploy. `legal-pages.test.mjs` pins the SMS clauses A2P reviewers read, the noindex tag, and the form's and footer's links.

## ClickCease

ClickCease (CHEQ) click-fraud protection runs on the page with the tag issued for this domain in the ClickCease dashboard: host `ob.sornavellon.com`, hash `f55b4de59e892a78c4939af00208d7e7`. As ClickCease instructs, the script is the first thing in `<head>` after the charset, and its no-JavaScript fallback opens `<body>`.

- The `ct_clicktrue` class is load-bearing. The script finds its own element by that class and reads its configuration from that element’s `src`; without the class it loads and does nothing.
- The host and hash are issued per domain and cannot be derived. Never copy a tag between sites (Shutter Factory’s is `ob.buzzfighter.com`, Shenandoah’s `ob.buzzfufighter.com`), and never substitute the generic `clickcease.com/monitor/stat.js`.
- ClickCease blocks fraud by adding IPs to the connected Google Ads account’s exclusion list, so Howard’s Google Ads account must be connected in the dashboard.
- Proving it fires needs a real browser on the live domain. Its beacons can take up to a minute to appear; the tag in the HTML proves nothing on its own.

`clickcease.test.mjs` pins the tag, its position, the fallback’s hash and the absence of any other tag.

## Google Ads

The page reports to Howard’s Google Ads account, `AW-11359789040`. The Google tag loads in `<head>` right after ClickCease.

- **Lead form:** “SS - Submit Lead Form” (`AW-11359789040/EwciCLOgwJMdEPC_4qgq`) fires from `dist/form.js` only after GHL returns a contact id. Its `transaction_id` is `lead_<contactId>`. GHL reuses the id when the same person submits again, so Google counts them once.
- **Enhanced conversions:** `form.js` sets the lead's email as Google tag `user_data` right before the conversion. It is lowercased but not hashed, because the tag hashes it in the browser. Email only: the privacy policy (howardsdraperies.com/privacy-policy, updated Oct 12, 2026) discloses a hashed email to Google Ads, and its SMS section promises no mobile information reaches third parties for marketing. Without it, Ads falls back to scraping the form (`ec_mode=a`) and flags "Enhanced conversions has setup issues". To check, the `googleadservices.com/pagead/conversion/11359789040/` hit should carry `ec_mode=c` and `em=tv.1~em.<hash>`, with no `pn.`. The tag refuses user data over plain http (`em=tv.1~ec.e3`).
- **Phone calls:** `AW-11359789040/h0pSCKD2wZMdEPC_4qgq` with `phone_conversion_number: '(303) 449-4337'`. For visitors from a Google ad, Google swaps in a forwarding number by matching that exact string in the page text. If the displayed number ever changes, change this value in the same commit, character for character, or calls stop being tracked.

`google-ads.test.mjs` pins the tag, both conversion labels, the conversion’s timing, the email-only user data, and that every phone number shown on the page matches the call-tracking string. The page has no Meta Pixel.

## GA4

The page also sends to howardsdraperies.com's GA4 property, `G-GQTBSF9LP1`, so paid traffic, engagement and leads show up there. The `gtag('config', 'G-GQTBSF9LP1')` in `<head>` runs only when the hostname is `go.howardsdraperies.com`, so deploy previews, branch deploys and local copies send it nothing (the same browser-side check as howardsdraperies.com's `src/lib/google-tags.ts`). A confirmed lead also sends one `generate_lead` to GA4 only (`send_to`, `form_type: landing_page`), from the same host only. `google-ads.test.mjs` pins both.

## Verification

`node --test consultation.test.mjs consultation-http.test.mjs turnstile.test.mjs clickcease.test.mjs google-ads.test.mjs landing-noindex.test.mjs sms-consent.test.mjs legal-pages.test.mjs hero-form.test.mjs service-area.test.mjs button-contrast.test.mjs page-speed.test.mjs` checks validation, spam rejection, the contact sent to GHL, credential handling, confirmed-success handling, the HTTP guards, the rate limit and the SMS opt-in tags, using a mock transport. It also pins the ClickCease and Google Ads tags, the noindex tag, the SMS consent wording, the legal pages, the conversion layout, the gold buttons' text contrast and the page-speed rules below.

## Button colours

The gold call-to-action buttons (the header's "Consultation", the form's "Request My Consultation", the gold "Request a consultation" links and the sticky bar's "Request a Consultation") use `--landing-gold-button` (`#8b722f`, 4.62:1 with white text) and darken to `--landing-gold-button-hover` (`#705c26`, 6.47:1) on hover and press. Their text is 12–15 px uppercase, which WCAG 2.2 SC 1.4.3 counts as normal text, so every state needs at least 4.5:1; the brand gold `--landing-gold` (`#947a32`) gives only 4.13:1 with white and stays for lines, icons, markers and focus outlines. `button-contrast.test.mjs` computes the ratios from the CSS.

## Landing page photography

The hero, feature image, and three gallery slides use real project photos from https://howardsdraperies.com/gallery/ (selected October 6, 2026). They used to load from the main site's image address on `pub-…r2.dev`, a Cloudflare development URL that is rate limited and can hang; since December 2026 they are byte-for-byte copies of the main site's `public/media/` files, served from this site in `dist/assets/media/`, each with a 900-pixel-wide copy (`-900.webp`) for phones and gallery slides:

- `IMG_3704_d7b55e53.webp`: sunroom solar roller shades (hero and gallery).
- `IMG_2381_0e547290.webp`: kitchen and dining area fabric shades (feature and gallery).
- `IMG_2325_c1caff0f.webp`: pleated skylight shade (gallery).

The older generated image assets are no longer referenced by the landing page.

Seven additional project photos supplied October 6, 2026 are stored as `dist/assets/project-*.webp`, converted from the supplied HEIC/JPEG files, resized to a 1600-pixel maximum edge, and saved without original metadata. The gallery now contains ten photos. Each also has a 900-pixel copy (`project-*-900.webp`, `cwebp -q 78`) that phones and most desktops pick through `srcset`.

## Page speed

The page is opened from Google Ads on phones, so the first screen has to paint fast on a slow connection. `page-speed.test.mjs` pins these rules:

- **Hero photo:** drawn by `.paper-hero::before` in `conversion-layout.css`, the 1400-pixel photo on desktop and the 900-pixel copy below 768 px. `index.html` preloads the same two files with `fetchpriority="high"` and matching `media`. Change the CSS and the preloads together, or the photo downloads twice.
- **Fonts:** Manrope and Inter are self-hosted in `dist/assets/fonts/` (the latin files Google Fonts served, SIL Open Font License), so no stylesheet waits on fonts.googleapis.com. Manrope is preloaded; Inter is only used by the map's attribution. Lora was dropped: no text on the page used it.
- **Map:** `service-area.js` loads Leaflet and its stylesheet only when the map is within 600 px of the screen. The map box keeps its CSS height meanwhile.
- **Map on phones:** On touch screens (`pointer: coarse`) one-finger dragging is off, so a swipe over the map scrolls the page instead of panning the map; pinch zoom and the +/- buttons still work, and mouse users can still drag. `service-area.test.mjs` checks it.
- **Map labels:** The town labels are 12px on every screen (they were 11px on phones). Each town's label side, and a small px nudge for three towns (`cities` in `service-area.js`), is picked so no two labels overlap at 320, 375, 390 or 1280px and no label covers another town's dot at 375, 390 or 1280px (at 320px Louisville's label still touches the Boulder and Superior dots); re-check those widths if a town is added or the map's size changes.
- **Photos below the hero:** all `loading="lazy"` with `srcset`. `gallery.js` gives its wraparound copies their image addresses only after they are in the page, because a copied image downloads straight away otherwise.

The tracking tags (ClickCease, the Google tag, GA4, call tracking, Turnstile) are left exactly as they are; they are now most of what a phone downloads before the page settles.
