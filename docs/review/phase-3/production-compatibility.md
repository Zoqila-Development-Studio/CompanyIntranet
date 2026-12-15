# Production dependency compatibility â€” 2026-12-14

The authorized Phase 1/Whiteboards deployment preflight found newer dependency versions in the deployed portal than in the feature branch. Preserve those versions and overrides: React Router 7.18.4, Zod 4.6.7, hookform resolvers 5.9.2, Multer 2.5.0, Nodemailer 10.2.1 and UUID 11.1.1. Start with the deployed lockfiles and add Excalidraw 0.18.0 and image-size 2.1.0. No booking dependency is included.

Remove the unused Tempo development integration, including its generated routes import. Its React Router 6 peer requirement prevents a normal installation with the production router. The intranet's own routes are retained.

An isolated staging directory on the portal server passes TypeScript separately and then Vite production build under the existing Node 20.19.2 runtime. The build uses the existing same-origin `/api` setting and self-hosted editor fonts. Bundle-size advisories remain. The optional Puppeteer development dependency requires a newer Node runtime; production build and service startup do not invoke it.

The retained backend dependencies pass the independent-session regression and all seven owner-only Whiteboard test groups (8/8) against an isolated loopback MariaDB review database. No production account or booking data is used by these tests.

Production has custom company logo files and is a deployment directory without Git metadata. Preserve its existing `public/logo.png` and `public/login-logo.png`, environments, uploads and seed script. The deployed source predates some Phase 1 support files, so a diff against Com-6 alone is insufficient: compare the entire frontend runtime and include the existing server-side resource membership checks. Back up every overwritten file and the previous frontend before publication. Run only the additive Whiteboards migration; never the base migration, seed or booking migrations.

This is release preparation evidence. The deployment result and authenticated production verification limits are recorded separately after publication.

## HTTP image compatibility

The production hostname currently accepts HTTP and has no HTTPS listener. The image ID hook previously required SubtleCrypto, which browsers omit on an HTTP intranet origin. Keep SHA-1 content IDs where SubtleCrypto is available and otherwise generate a random 20-byte scene asset identifier with getRandomValues. Asset IDs are not an authorization mechanism; all board and embedded file access remains owner-scoped on the server. No image data leaves the intranet.

A focused browser regression disables SubtleCrypto before the app loads. It reproduces image insertion failure in the prior built artifact, then passes image insertion, confirmed scene/file save, identifier validation, server reopen and PNG export with the fallback. See http-image-before.txt, http-image-after.txt and http-image-results.json.

The prior production dependency artifact passed all 16 Whiteboard browser workflows and eight repeated nonblank editor screenshots (two per engine at desktop and tablet sizes). These used Chromium/Playwright and Edge/Puppeteer against the isolated local API; they are not authenticated production account tests. The HTTP fallback adds no layout or server changes. The final fallback artifact passes TypeScript separately and Vite build again on the existing server runtime. Evidence and synthetic desktop/tablet screenshots are stored alongside this note.

## Final Node runtime pin

The initial image-size 2.3.0 candidate can decode the logo under Node 20, but declares Node >=22. Pin the newly introduced dependency to image-size 2.1.0, whose upstream npm metadata declares Node >=18. The existing production Node 20.19.2 runtime and every pre-existing dependency upgrade are retained. The staged npm audit returned no image-size advisory.

The independent-session and seven owner/file/revision/validation API groups pass again with 2.1.0 (8/8) on the isolated review database. On the actual production Node runtime, the scene image validator accepts synthetic PNG, JPEG, GIF and WebP fixtures and rejects a mismatched MIME type, without writing production data. Package files and the intermediate image-size package were backed up before this compatibility adjustment, followed by a backend restart, health retry and PM2 save.
