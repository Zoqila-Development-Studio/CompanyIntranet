# Public settings privacy

Product/test snapshot: `2175fabfe77497ad19fc8448519996755efa9cf4`, based on `9ba11bf2cecbbe2cda5740d03ecae0a41b650796`. Only `backend/src/routes/settings.js` changes product behavior.

The generic settings list and single-key endpoints previously returned arbitrary persisted configuration to anonymous callers, including SMTP credentials. They now return only 28 explicitly public branding, layout, theme, role-display and Quick Access keys. Unknown keys remain private by default. Both endpoints enforce exact key spelling in JavaScript as well as limiting the database query: MariaDB's case-insensitive/trailing-space comparisons cannot widen the allowlist. Private single-key requests return the same 404 as missing keys, before querying settings.

Existing type conversion and active-theme logo/favicon fallback are preserved. Administrative writes, dedicated `/settings/email` and `/settings/email/templates` routes, current persisted-role checks, mail transport and schema are unchanged. Mail configuration continues through the existing dedicated administrator UI/API. `admin_email` remains the public contact address used on sign-in. Public `role_permissions` and `custom_roles` retain existing display/theme behavior; they do not change server authorization.

## Runtime evidence

Eight grouped acceptance checks passed against actual Express routing, unchanged current-user authentication middleware and MariaDB 12.2 on loopback port 3317. The dedicated database is `company_intranet_settings_privacy_review`. These are route integration checks with signed synthetic actors; they do not replace a full-app browser login or production SMTP delivery test.

- Anonymous, standard, editor and administrator generic readers receive only the exact public keys with original string, number, boolean and JSON types.
- Direct, encoded, private and unknown keys return 404 for all four reader classes. JSON empty arrays and null remain distinct for Quick Access.
- Real database case variants and trailing-space variants do not escape the exact allowlist. Existing logo precedence and active-theme fallback still work.
- Dedicated email/template reads and writes reject anonymous, standard and editor callers. Administrator synthetic SMTP settings and templates persist and reopen with correct number/boolean types, while generic reads continue omitting them.
- Generic single/bulk writes retain administrator restrictions. A new unknown credential-like configuration key is private without modifying the allowlist.
- The same administrator JWT loses dedicated mail access immediately after the persisted account is demoted or deactivated. Tokens intentionally claim administrator for every fixture role, exercising server-side role resolution.

The read-only negative control loads the exact original route hash from `9ba11bf` against synthetic data in the same isolated database. It reproduces anonymous list exposure and direct private-key HTTP 200 without printing any configuration value. The fixed-route acceptance rejects both behaviors. No production endpoint/database was queried and no SMTP connection was attempted.

The existing concurrent-authentication test also passes (one test). An initial invocation without the private environment was correctly rejected by its local-database guard before database access; the properly configured rerun passes. All four accounts created across acceptance and authentication checks are inactive, confirmed by database readback. No database, service, limiter or production setting was removed or changed.

## Consumer inventory and reproduction

`settings-public-inventory.cjs` parses the actual frontend with the TypeScript AST. It follows scoped `settingsAPI.getAll()` results, captured callback reads, literal single-key reads and the Quick Access `Promise.all` result/dynamic constant. Unsupported unresolved reads fail the inventory rather than silently passing. It also verifies every seeded public key and the dedicated mail administration consumers. The base has eight generic calls; the Quick Access snapshot has nine. Every discovered key is included in the policy. `inventory-base.json` and `inventory-quick-access.json` contain the exact files, lines and keys; source hashes are in `checks.json`. Quick Access source is pinned to product `60369852ff559e98f543b499823d59263fa0650c` and uses the same key accepted by this backend.

Use Node 22.12 with installed repository dependencies. Prepare a private environment for the named fresh loopback database on port 3317, with a private JWT secret; run the existing native migration (19 statements). Never reuse another review database or production configuration. Then run separately:

```text
node scripts/review/settings-public-inventory.cjs
node scripts/review/settings-public-inventory.cjs ../quick-access-preferences
node --env-file=tmp/settings-review.env scripts/review/settings-public-http.cjs
node --env-file=tmp/settings-review.env scripts/review/settings-public-baseline.cjs <absolute-original-settings.js>
node --env-file=tmp/settings-review.env --test backend/test/auth-sessions.test.js
node --check backend/src/routes/settings.js
```

The HTTP fixture requires an empty dedicated settings table and preserves existing data if it finds prior fixtures. The negative control refuses an original route whose hash differs from the pinned baseline. Captured results expose names/statuses/booleans only; credentials, JWTs, private environment, audit records and full response bodies are excluded from this packet. Curated files use `-text` so the evidence manifest verifies the same bytes in Git. There are no frontend product changes, so TypeScript/Vite and screenshot repetition are not additional gates for this scoped backend fix. No merge, deployment or production cutover is performed here.
