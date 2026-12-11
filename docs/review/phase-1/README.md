# Phase 1 interface review

Base: origin/Com-6 e520561. Branch: feat/phase-1-intranet-ui-refresh.

Centred compact sign-in, configured logo and login palette; existing fields, feedback, remember-me, reset dialog and redirect retained. Compact toolbar keeps resource search, notifications, user menu and mobile menu. Lighter collapsible sidebar preserves resource permissions. Quick Access takes the first three links from the same user-filtered category response and uses the existing resource URL and icon helpers. News retains search, filters, pagination, attachments and expansion. Profile uses configured branding and toolbar colours. Shared focus outlines and reduced-motion support apply across the app.

Verification on 2026-12-11: separate `node node_modules/typescript/bin/tsc --noEmit` and `node node_modules/vite/bin/vite.js build` passed. The former exposed an existing missing Tiptap image carousel command declaration, now supplied. A null-avatar profile crash found in smoke testing is fixed. The production bundle still has the existing large-chunk advisory.

Local browser checks used seeded admin and standard accounts against an isolated MariaDB 12.2 instance on port 3317 and Express on port 3186; no production database was used. Desktop 1440x1000 and mobile 390x844 screenshots accompany this report. Sign-in, password reset dialog and request feedback (unknown account), redirect, resource results, Quick Access, news, profile, admin route and reset-password URL passed. `results.json` records the browser smoke assertions. Password-reset email delivery and valid reset-token completion were not verified: SMTP is not configured locally. Production configuration and accounts were not available. No deployment or merge was performed.

The supplied reference image is the design direction; no separately approved Phase 1 implementation branch existed on origin. The other feature branches use this implementation as their interface base, pending review.
