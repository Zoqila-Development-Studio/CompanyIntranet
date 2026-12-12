# Phase 1 interface review

Base: origin/Com-6 e520561. Branch: feat/phase-1-intranet-ui-refresh.

Centred compact sign-in, configured logo and login palette; existing fields, feedback, remember-me, reset dialog and redirect retained. Compact toolbar keeps resource search, notifications, user menu and mobile menu. Lighter collapsible sidebar preserves resource permissions. Quick Access takes the first three links from the same user-filtered category response and uses the existing resource URL and icon helpers. News retains search, filters, pagination, attachments and expansion. Profile uses configured branding and toolbar colours. Shared focus outlines and reduced-motion support apply across the app.

Verification on 2026-12-11: separate `node node_modules/typescript/bin/tsc --noEmit` and `node node_modules/vite/bin/vite.js build` passed. The former exposed an existing missing Tiptap image carousel command declaration, now supplied. A null-avatar profile crash found in smoke testing is fixed. The production bundle still has the existing large-chunk advisory.

Local browser checks used seeded admin and standard accounts against an isolated MariaDB 12.2 instance on port 3317 and Express on port 3186; no production database was used. Desktop 1440x1000 and mobile 390x844 screenshots accompany this report. Sign-in, password reset dialog and request feedback (unknown account), redirect, resource results, Quick Access, news, profile, admin route and reset-password URL passed. `results.json` records the browser smoke assertions. Password-reset email delivery and valid reset-token completion were not verified: SMTP is not configured locally. Production configuration and accounts were not available. No deployment or merge was performed.

The supplied reference image is the design direction; no separately approved Phase 1 implementation branch existed on origin. The other feature branches use this implementation as their interface base, pending review.

Follow-up: saved personal themes now apply immediately after sign-in and reset to the administrator palette on sign-out. The settings loader runs inside authentication and cancels stale requests when the current user changes. The regression was reproduced against the original implementation and verified against the fix on port 5187 (`theme-results.json`). TypeScript and the Vite build passed separately after this change; the sign-in/dashboard/profile/admin/reset smoke test was rerun successfully. Keyboard Tab focus, a visible 2px focus outline and keyboard opening/closing of password reset passed. The configured Sign in button's measured text contrast exceeds 4.5:1 (`accessibility-results.json`). Two Playwright and two Puppeteer mobile dashboard screenshot loops passed without blank captures or page errors. These checks cover the available configured palette; arbitrary future user colour combinations have not been certified.


2026-12-12 shared contrast correction: measured inherited destructive colours
were below 4.5:1 for normal text (3.76:1 error text / 3.60:1 light action label;
1.66:1 default-dark error text). Filled destructive actions now use a darker red,
while error text has its own Tailwind token and becomes lighter on dark surfaces.
The dark class is safelisted so the base dark variables survive production
purging even when that class is selected dynamically. Company and saved palette
values are preserved. `semantic-before.json` and `semantic-after.json` record the
computed colours and relative-luminance ratios: 6.47:1 light errors, 8.76:1
default-dark errors and 6.18:1 action labels. The actual configured sign-in alert
also measures 6.47:1, rather than relying only on a token probe.

`semantic-browser-results.json` records five checks for these measurements,
real rejected sign-in feedback, desktop/mobile fit and visible keyboard focus.
TypeScript and Vite build passed separately. `semantic-visual-results.json`
records two Playwright and two Puppeteer mobile captures with no blank pages or
uncaught/unexpected errors. Each intentionally invalid example.invalid account
produces one expected 401; these are identified explicitly. Desktop/mobile error
screenshots accompany the report. This verifies the configured company palette
and default light/dark semantic tokens; arbitrary custom colour combinations
remain outside this narrow measurement. Both feature branches receive the same
shared Phase 1 correction; no deployment or feature-PR merge occurred.


2026-12-12 saved-palette surfaces: the supplied Dark Professional palette exposed
a shared surface mismatch. A library title inherited light text on a default
white card (1.23:1); saved-theme-before.json and its before capture preserve that
observation. Palette application now derives shadcn card/popover surfaces and
readable action labels from the existing colours, and chooses dark CSS variables
from the configured background. The shared helper is used during startup,
administrator preview and profile saves; stored palette values are not rewritten.
The contrast helper uses relative luminance rather than weighted brightness.

saved-theme-browser-results.json and saved-theme-personal-browser-results.json
exercise all 15 administrator and 13 personal presets as persisted user overrides.
Profile labels/card surfaces and normal primary action text exceed 4.5:1 in all
28 cases, with exact saved-colour equality verified after each. These checks cover
the supplied presets and normal states; arbitrary custom combinations and all
hover states are not claimed certified. Initial measurements were taken during
CSS colour transitions; the harness now waits for their completion before sampling.

The real profile workflow also reproduced a separate mismatch: Use Admin Theme
read legacy per-colour keys, restoring #ffffff instead of configured #4a5242.
The loader now gives the saved theme_palette the same precedence as the app,
retains legacy fallback and accepts only known colour keys. Three final browser
workflows pass: custom save/reload, immediate exact company-theme restoration,
and administrator dark/light preview without company-setting writes. Evidence is
saved-theme-actions-before.json and saved-theme-actions-results.json.

TypeScript and Vite build pass separately. Four repeated dark-profile mobile
captures in Playwright/Puppeteer have no blank pages or page/console errors;
desktop/mobile screenshots were inspected. The extended personal-preset run hit
the existing local API request limit; only that owned review API was restarted,
health was awaited and original fixture preferences restored before the passing
rerun. No production policy was changed. Feature branches must receive this
shared Phase 1 change and repeat relevant combined theme/library checks.
