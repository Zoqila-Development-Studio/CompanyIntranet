# Uploaded signature image correction

The company-logo and signature-photo thumbnails, live preview and copied email
HTML now resolve stored upload paths through the configured API origin. The
profile preview also honours a signature's custom photo before falling back to
the profile avatar. Relative persisted paths remain portable between hosts;
copied email HTML contains absolute image URLs.

Product commit: `da7ed5caa9962af2c582c794ab99cba155538e15`. Changes are limited to
`AdminPanel.tsx` and `SignaturePreview.tsx`; no schema/API migration is added.

[Eight actual browser checks](signature-images/results.json) pass: uploading a
company logo and photo, decoding thumbnails/live previews, saving/reopening,
real clipboard image URLs, profile custom-photo precedence, all image-bearing
templates and narrow-phone rendering. [Terminal output](signature-images/browser.txt).
Eight further screenshots across Playwright/Puppeteer, desktop1440×1050 and
phone390×844, pass image-decode and geometry assertions. All were visually
inspected: [desktop contact sheet](signature-images/desktop-contact.png),
[phone contact sheet](signature-images/phone-contact.png).

The [TypeScript check](signature-images/typescript.txt) and separate
[Vite production build](signature-images/vite-build.txt) both exit0. The build
uses Node22.12.0 with `--no-experimental-require-module` for the repository's
existing CommonJS Tailwind configuration. Existing chunk-size/Browserslist
advisories remain. This is local Edge/Chromium verification; actual Outlook,
other email clients, physical phones/tablets and production are not qualified.

Reproducers: `scripts/review/signature-images.mjs`,
`signature-images-loop-setup.mjs`, `signature-image-screenshot-loop.mjs` and
`signature-images-cleanup.cjs`. Use owned loopback API3211/frontend5211 and the
guarded database `company_intranet_signature_image_test` on3317. Apply existing
signature-company/additive migrations before testing; core migrate alone does
not create all signature tables. Keep private environment/fixture files under
`tmp/`; they contain synthetic login credentials and are excluded from this
packet. The functional runner leaves its successful synthetic account active
for repeat captures; cleanup then marks that exact actor inactive and reads it
back, retaining owned review history. [Cleanup](signature-images/cleanup.json).

For each desktop/phone viewport, run the checked-in screenshot helper with
`--repo . --url http://127.0.0.1:5211/admin --loops 2 --selector body --setup scripts/review/signature-images-loop-setup.mjs --wait 300`.
The checked-in helper is the workspace copy used for these captures, adapted
from the screenshot-loop-testing skill for installed Edge and an inner-scroll
dialog. HARs, browser profiles, fixture credentials and console request logs are
excluded from public evidence. [Manifest](signature-images/manifest.json).

The separate user preview includes this product fix. Production was unchanged
by this batch.
