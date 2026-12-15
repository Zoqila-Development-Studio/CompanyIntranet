# Company Intranet Portal — Claude Context

## Project Overview

A full-stack company intranet portal. React/Vite/TypeScript frontend, Express.js backend, MariaDB database. Provides news/article management, resource links, user & group management, role-based access control, and full admin UI.

---

## Dev Server

**Always start the dev server before making any frontend changes.**

| Service   | Command                          | URL                          |
|-----------|----------------------------------|------------------------------|
| Frontend  | `cd c:/in-web && npm run dev`    | http://localhost:5174        |
| Backend   | `cd c:/in-web/backend && node src/index.js` | http://localhost:3001/api |
| Database  | MariaDB service (already running) | localhost:3306 / `company_portal` |

Port 5173 is taken by another app on this machine — the intranet frontend runs on **5174**.

Check servers are running:
```bash
curl http://localhost:3001/api/health
curl http://localhost:5174
```

**Local dev files live at `C:/in-web/` — this GitHub repo is the source repo for version control.**

---

## Frontend Verification

**After every frontend change, invoke the `verify-frontend` skill to use Puppeteer screenshots to confirm the change is live and working.**

---

## Tech Stack

### Frontend (`c:/in-web/`)
- **React 18.2** + **TypeScript 5.8**
- **Vite 6.2.3** (dev server port: 5174)
- **Tailwind CSS 3.4** with CSS variables for theming
- **Shadcn/ui** (new-york style, Radix UI primitives)
- **React Router 6.23** (client-side routing)
- **Tiptap 3.x** (rich text editor)
- **react-pdf** (PDF viewer)
- **Framer Motion** (animations)
- **Embla Carousel** (image carousels)
- **DnD Kit** (drag-and-drop sorting)
- **React Hook Form + Zod** (form validation)
- **date-fns** (date utilities)

### Backend (`c:/in-web/backend/`)
- **Node.js 20 / Express.js 4.18**
- **MariaDB 12.2** (via `mariadb` npm driver, connection pool of 10)
- **JWT** (jsonwebtoken 9.0, 24h default / 7d with remember-me)
- **Bcryptjs** (password hashing)
- **Multer** (file uploads)
- **Helmet** (security headers)
- **express-rate-limit** (1000 req / 15 min per IP)
- **Nodemailer** (email — installed, not fully active)

---

## Project Structure

```
c:/in-web/
├── src/
│   ├── components/
│   │   ├── home.tsx              # Login page
│   │   ├── Dashboard.tsx         # Main authenticated dashboard
│   │   ├── AdminPanel.tsx        # Full admin UI (articles, users, groups, settings)
│   │   ├── NewsFeed.tsx          # Article listing with search/filter/PDF viewer
│   │   ├── SideNavigation.tsx    # Sidebar with URL categories (group-filtered)
│   │   ├── RichTextEditor.tsx    # Tiptap editor (bold, italic, images, YouTube, carousel)
│   │   ├── PDFViewer.tsx         # react-pdf based viewer
│   │   ├── ThemeCustomizer.tsx   # Theme color picker
│   │   ├── PermissionManager.tsx # Permission assignment UI
│   │   └── ui/                   # ~40 Shadcn/ui components
│   ├── pages/
│   │   ├── AdminPanel.tsx        # Admin panel page wrapper
│   │   ├── Dashboard.tsx         # Dashboard page wrapper
│   │   ├── UserProfile.tsx       # Profile editing, avatar upload, password change
│   │   └── ResetPassword.tsx     # Password reset via token
│   ├── contexts/
│   │   └── AuthContext.tsx       # Auth state, login/logout, token persistence
│   ├── hooks/
│   │   └── useApi.ts             # Custom hooks: useUsers, useGroups, useArticles, useCategories, useURLCategories, useSettings, useAuditLog
│   ├── lib/
│   │   ├── api.ts                # All API calls (authAPI, usersAPI, articlesAPI, etc.)
│   │   └── utils.ts              # Utility helpers (cn, etc.)
│   ├── types/                    # TypeScript types matching DB schema
│   └── App.tsx                   # Root: theme loading, routing, ProtectedRoute
├── public/
│   └── logo.png
├── .env                          # VITE_API_URL, VITE_SITE_NAME
├── vite.config.ts                # Port 5174, tempo plugin, @ alias
├── tailwind.config.js            # CSS var-based color scheme
├── components.json               # Shadcn config
└── backend/
    ├── src/
    │   ├── index.js              # Express server entry, middleware setup
    │   ├── routes/
    │   │   ├── auth.js           # Login, logout, password reset, token refresh
    │   │   ├── users.js          # User CRUD, profile, avatar
    │   │   ├── groups.js         # Group CRUD, member management
    │   │   ├── articles.js       # Article CRUD, attachments, group visibility
    │   │   ├── categories.js     # News category CRUD
    │   │   ├── urlCategories.js  # URL link categories + links, group filtering
    │   │   ├── settings.js       # Portal settings, theme, branding uploads, email, audit log
    │   │   ├── preferences.js    # Per-user persistent key-value preferences
    │   │   ├── notifications.js  # Article read status per user
    │   │   └── faqs.js           # FAQ management
    │   ├── middleware/
    │   │   ├── auth.js           # verifyToken, requireRole, optionalAuth
    │   │   └── audit.js          # logAudit() — logs actions to audit_log table
    │   └── database/
    │       ├── connection.js     # MariaDB pool connection
    │       ├── schema.sql        # Full DB schema (source of truth)
    │       ├── seed.js           # Seed data (default admin, categories, settings)
    │       ├── migrate.js        # Migration runner
    │       └── migrations/       # Individual migration files
    └── .env                      # DB creds, JWT secret, CORS, upload dir
```

---

## Database

**Database:** `company_portal` on MariaDB 12.2 (localhost:3306)
**User:** `portal_user` / `portal_dev_password`

### Tables

| Table | Purpose |
|-------|---------|
| `users` | Accounts: id (UUID), email, name, role (admin/editor/user), password (bcrypt), avatar, department, status |
| `groups` | User groups for permissions/visibility |
| `user_groups` | Many-to-many: users ↔ groups |
| `group_permissions` | Per-group permission strings |
| `news_categories` | Article categories with color and slug |
| `articles` | News articles: title, content (LONGTEXT), category, author, status (draft/published/archived), views. FULLTEXT index on title+content |
| `article_groups` | Article visibility targeting: which groups can see each article |
| `article_attachments` | File attachments per article |
| `url_categories` | Resource link category (with sort_order, icon) |
| `url_category_groups` | URL category group visibility |
| `url_links` | Individual links: title, url, description, icon, sort_order |
| `settings` | Key-value portal config (string/number/boolean/json) |
| `theme_settings` | Theme palette: primary/secondary/accent colors, backgrounds, logos, login colors |
| `audit_log` | All create/update/delete actions with user, old/new values, IP |
| `user_notification_reads` | Which articles each user has read |
| `user_preferences` | Per-user persistent key-value preferences |
| `sessions` | JWT sessions with expiry, IP, user agent |
| `faqs` | FAQ entries with category, display order, active flag |

### Visibility Rules
- **Articles**: Unauthenticated → published with no group targeting. Authenticated → published + articles targeted to their groups (or no groups). Admins/editors see all.
- **URL Categories**: Same pattern — no groups = visible to all; with groups = only matching group members.

---

## Authentication

- JWT stored in `localStorage` as `auth_token`
- Header: `Authorization: Bearer <token>`
- Expiry: 24h default, 7d with remember-me
- 401 response → clears token → redirect to `/`
- `AuthContext.tsx` manages auth state throughout the app
- Roles: `admin` > `editor` > `user`

---

## API Layer

All API calls are in `src/lib/api.ts`. Grouped objects:
- `authAPI` — login, logout, me, changePassword, forgotPassword, resetPassword, refreshToken
- `usersAPI` — CRUD, profile, avatar
- `groupsAPI` — CRUD, members
- `articlesAPI` — CRUD, attachments
- `categoriesAPI` — CRUD
- `urlCategoriesAPI` — CRUD, links, reorder, icon upload
- `settingsAPI` — settings, theme, logo/favicon upload, email config, audit log
- `notificationsAPI` — read status
- `preferencesAPI` — per-user key-value storage
- `faqsAPI` — CRUD

Standard response shape: `{ success: boolean, data?: T, message?: string }`

---

## Theming

- Global theme stored in `theme_settings` DB table and `localStorage`
- Applied as CSS variables on `:root` before first render (in `App.tsx`)
- Key vars: `--primary`, `--secondary`, `--accent`, `--background`, `--foreground`, `--sidebar-bg`, `--header-bg`, etc.
- Login-specific vars: `--login-bg1`, `--login-bg2`, `--login-card-border`, `--login-button-bg1/bg2`, `--login-title-color1/2`
- Admin can customize via **Settings → Theme** in AdminPanel

---

## File Uploads

Multer handles uploads with type + size enforcement:

| Type | Dir | Max Size | Formats |
|------|-----|----------|---------|
| Avatars | `/uploads/avatars` | 5MB | images |
| Article images | `/uploads/articles` | 10MB | images + docs |
| Attachments | `/uploads/attachments` | 25MB | broad format support |
| Branding (logo/favicon) | `/uploads/branding` | 5MB | images |
| Link icons | `/uploads/icons` | 2MB | images |

---

## Key Patterns

- **Audit logging**: Every mutating action calls `logAudit()` — non-blocking, logs to `audit_log`
- **Custom hooks**: `useApi.ts` hooks wrap API calls with `loading`/`error`/`data` state
- **Protected routes**: `<ProtectedRoute>` in `App.tsx` checks `isAuthenticated` from `AuthContext`
- **Group filtering**: Most list endpoints accept `?includeGroups=true` or user group context from JWT
- **Rate limiting**: 1000 req/15min — respect this in tests/scripts

---

## Default Credentials (seed data)

| Email | Password | Role |
|-------|----------|------|
| admin@company.com | admin123 | admin |
| editor@company.com | editor123 | editor |
| user@company.com | user123 | user |
| tiaans@gmail.com | (set by user) | admin |

---

## Common Tasks

### Add a new API endpoint
1. Add route handler in `backend/src/routes/<resource>.js`
2. Mount it in `backend/src/index.js` if new file
3. Add corresponding function to `src/lib/api.ts`
4. Optionally add hook in `src/hooks/useApi.ts`

### Add a new frontend page
1. Create component in `src/pages/` or `src/components/`
2. Add route in `src/App.tsx`
3. Use `<ProtectedRoute>` if auth required

### Add a new DB table/column
1. Modify `backend/src/database/schema.sql`
2. Add migration file in `backend/src/database/migrations/`
3. Run migration: `cd c:/in-web/backend && node src/database/migrate.js`

### Run database schema from scratch
```bash
"C:/Program Files/MariaDB 12.2/bin/mysql.exe" -u portal_user -pportal_dev_password company_portal < c:/in-web/backend/src/database/schema.sql
```

---

# Execution Rules (CRITICAL)

- Never combine debugging, fixing, and refactoring
- Always follow: 1. Debug → 2. Fix → 3. Review
- Only use provided code — do not explore outside scope
- Prefer smallest possible change
- If context is large: request only required files

---

# Memory Usage

- Check /memory/bugs.md before debugging
- Respect /memory/decisions.md when coding
- Follow /memory/patterns.md for consistency

---

# Available Agents

- Debugger
- Fixer
- Reviewer
- Architect
- Developer
