# Production dependency compatibility — 2026-12-14

The authorized Phase 1/Whiteboards deployment preflight found newer dependency versions in the deployed portal than in the feature branch. Preserve those versions and overrides: React Router 7.18.4, Zod 4.6.7, hookform resolvers 5.9.2, Multer 2.5.0, Nodemailer 10.2.1 and UUID 11.1.1. Start with the deployed lockfiles and add Excalidraw 0.18.0 and image-size 2.3.0. No booking dependency is included.

Remove the unused Tempo development integration, including its generated routes import. Its React Router 6 peer requirement prevents a normal installation with the production router. The intranet's own routes are retained.

An isolated staging directory on the portal server passes TypeScript separately and then Vite production build under the existing Node 20.19.2 runtime. The build uses the existing same-origin `/api` setting and self-hosted editor fonts. Bundle-size advisories remain. The optional Puppeteer development dependency requires a newer Node runtime; production build and service startup do not invoke it.

The retained backend dependencies pass the independent-session regression and all seven owner-only Whiteboard test groups (8/8) against an isolated loopback MariaDB review database. No production account or booking data is used by these tests.

Production has custom company logo files and is a deployment directory without Git metadata. Preserve its existing `public/logo.png` and `public/login-logo.png`, environments, uploads and seed script. The deployed source predates some Phase 1 support files, so a diff against Com-6 alone is insufficient: compare the entire frontend runtime and include the existing server-side resource membership checks. Back up every overwritten file and the previous frontend before publication. Run only the additive Whiteboards migration; never the base migration, seed or booking migrations.

This is release preparation evidence. The deployment result and authenticated production verification limits are recorded separately after publication.
