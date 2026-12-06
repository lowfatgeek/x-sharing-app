# Share-to-Unlock Resource Pages

A self-hosted personal web application for sharing digital resources behind a lightweight, trust-based X (Twitter) share-to-unlock flow. Publish any number of downloadable files or external resource links from a mobile-ready admin panel, backed by SQLite and S3-compatible object storage (such as Contabo Object Storage).

---

## Table of Contents

- [Features](#features)
- [Architecture & Tech Stack](#architecture--tech-stack)
- [Project Structure](#project-structure)
- [Environment Variables](#environment-variables)
- [Object Storage Setup (Contabo / S3-Compatible)](#object-storage-setup-contabo--s3-compatible)
- [Local Development](#local-development)
- [Testing](#testing)
- [Deployment](#deployment)
  - [Option 1: Deploy on EasyPanel (Recommended)](#option-1-deploy-on-easypanel-recommended)
  - [Option 2: Deploy with Docker](#option-2-deploy-with-docker)
- [First-Time Setup](#first-time-setup)
- [Operations, Backups & Security](#operations-backups--security)
- [Troubleshooting](#troubleshooting)

---

## Features

- **Public Gallery (`/`)**: Lists all published resources (newest first) with 16:9 cover images, titles, taglines, and metadata. Draft resources are never exposed publicly. Works with zero client-side JavaScript.
- **Resource Pages (`/r/[slug]`)**:
  - Three-step unlock card: **Repost my post**, **Follow me on X**, and **Paste the post link**.
  - Validates pasted X/Twitter status URLs against the configured owner handle (`x.com` or `twitter.com`).
  - Works both **without JavaScript** (form POST + Post-Redirect-Get) and **with JavaScript** (in-place transition + `role="status"` announcement).
  - Target URLs and file download links are **never** rendered into the HTML or scripts while locked.
  - Remembers unlocked visitors for 1 year via an anonymous `HttpOnly` first-party cookie (`visitor_id`).
  - Optional sections: **What's inside** (up to 6 items), **Preview image** with caption, collapsible **Usage note**, and up to 3 **More resources**.
  - Built-in Open Graph, Twitter Card tags, canonical URLs, and dynamic `/favicon.svg`.
- **Private File Downloads (`/r/[slug]/download`)**: Verifies the visitor's unlock record, then issues a `302` redirect to a 5-minute presigned S3 URL with `Content-Disposition: attachment` and the original filename.
- **Admin Dashboard (`/login`, `/admin`, `/admin/new`, `/admin/[id]/edit`, `/admin/settings`)**:
  - Password-protected session stored on the persistent volume (survives container restarts/redeploys; changing `ADMIN_PASSWORD` invalidates all active sessions).
  - Create, edit, publish/unpublish, and delete resources (`link` or `file` up to 1 GB).
  - Direct browser-to-S3 uploads via 1-hour presigned `PUT` URLs with progress bars, retry on failure, server-side read-back verification (type, magic bytes, and size limits), and automatic cleanup of replaced/deleted/orphaned objects (>24 hours).
  - Per-resource view counts (excluding admin sessions and bots/link-preview crawlers) and distinct visitor unlock counts.
  - Customizable site name, 1–2 character brand mark, X handle, gallery intro, and brand accent color (validated for `>= 4.5:1` WCAG contrast against `#080808`).

---

## Architecture & Tech Stack

```text
Browser ──HTTPS──► Reverse Proxy (Traefik / EasyPanel) ──► Astro Node Server (:4321)
   │                                                          ├─ /                    Public gallery
   │                                                          ├─ /r/[slug]            Resource page & unlock
   │                                                          ├─ /r/[slug]/download   Gated file download redirect
   │                                                          ├─ /login               Admin login
   │                                                          ├─ /admin/*             Admin CRUD & settings
   │                                                          ├─ /healthz             Liveness check
   │                                                          └─ Volume (/app/data)   app.db, sessions/, backups/
   │
   └── Direct PUT uploads & public image loads ─────────► S3-Compatible Object Storage
                                                              ├─ S3_BUCKET_IMAGES (public read)
                                                              └─ S3_BUCKET_FILES  (private)
```

| Layer | Technology |
|---|---|
| Framework | Astro (`output: 'server'`), `@astrojs/node` (standalone) |
| Backend | Astro Actions (`src/actions/index.ts`) + Astro Middleware (`src/middleware.ts`) |
| Validation | Zod (`src/lib/validation.ts`) |
| Database | SQLite + Drizzle ORM (`drizzle-orm`, `better-sqlite3`) |
| Object Storage | `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` |
| Sessions | Astro built-in sessions using a dynamic filesystem driver (`DATA_DIR/sessions`) |
| Fonts | Self-hosted latin subset `Space Grotesk` (700) & `DM Sans` (400, 500, 600) |
| Testing | Vitest + Playwright |
| Runtime | Node.js 24 LTS |

---

## Project Structure

```text
.
├── astro.config.mjs              # Astro SSR, Node adapter, session, env schema, startup build hook
├── drizzle.config.ts             # Drizzle Kit configuration
├── drizzle/                      # Generated SQLite SQL migrations
├── Dockerfile                    # Multi-stage production Docker build
├── .env.example                  # Sample environment variables
├── src/
│   ├── actions/index.ts          # Auth, unlock, S3 upload signing/verification, CRUD, settings actions
│   ├── assets/fonts/             # Self-hosted latin woff2 fonts
│   ├── components/               # Astro UI components (headers, footer, cards, ResourceForm, ErrorView)
│   ├── layouts/BaseLayout.astro  # HTML shell, dynamic accent tokens, OG/Twitter tags, favicon
│   ├── lib/
│   │   ├── auth.ts               # Timing-safe password check, session token, IP rate limiters
│   │   ├── db/                   # Drizzle schema, migrations + pre-migration backup, all SQL queries
│   │   ├── env.ts                # Runtime environment validation & defaults
│   │   ├── session-driver.mjs    # Runtime DATA_DIR session storage driver
│   │   ├── startup.ts            # Startup dirs, DB migration, S3 bucket check, daily orphan cleanup
│   │   ├── storage.ts            # S3 presigned uploads/downloads, verification, deletion, orphan cleanup
│   │   └── validation.ts         # X post URL rule, slugify, WCAG contrast check, Zod schemas
│   ├── middleware.ts             # Security headers/CSP, admin guard, visitor_id cookie, no-JS unlock PRG
│   ├── pages/                    # Public routes, admin routes, /healthz, /robots.txt, /favicon.svg
│   ├── scripts/                  # Client-side progressive enhancement (unlock, admin-list, resource-form)
│   └── styles/tokens.css         # Design system tokens (Amber Slate dark theme)
└── tests/
    ├── unit.test.ts              # Validation, slug, contrast, URL, and schema unit tests
    ├── data.test.ts              # SQLite + Drizzle integration tests
    ├── storage.test.ts           # Storage service tests with in-memory driver
    ├── e2e.spec.ts               # Playwright E2E tests against the built production server
    └── helpers/mock-s3-server.ts # Local HTTP S3 mock used during E2E tests
```

---

## Environment Variables

All secrets are read at **runtime only** and are never baked into the Docker image.

| Variable | Required | Default | Description |
|---|---|---|---|
| `ADMIN_PASSWORD` | Yes | — | Password for `/login`. Changing this value invalidates all active admin sessions. |
| `SITE_URL` | Yes | `http://localhost:4321` (fallback for URL helpers) | Public origin URL (e.g. `https://resources.example.com`). Used for canonical URLs, OG tags, and Astro same-origin verification behind a reverse proxy. |
| `S3_ENDPOINT` | Yes | — | S3-compatible endpoint URL (e.g. `https://sin1.contabostorage.com`). |
| `S3_ACCESS_KEY_ID` | Yes | — | Object storage access key ID. |
| `S3_SECRET_ACCESS_KEY` | Yes | — | Object storage secret access key. |
| `S3_BUCKET_IMAGES` | Yes | — | Bucket name for cover and preview images (**must allow public read**). |
| `S3_BUCKET_FILES` | Yes | — | Bucket name for downloadable resource files (**must remain private**). |
| `DATA_DIR` | No | `/app/data` (Linux) / `.data` (Windows) | Directory for `app.db`, `sessions/`, and `backups/`. |
| `HOST` | No | `0.0.0.0` | HTTP server bind host. |
| `PORT` | No | `4321` | HTTP server bind port. |

> **Important:** The application requires `ADMIN_PASSWORD`, `SITE_URL`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_IMAGES`, and `S3_BUCKET_FILES` to be non-empty at startup. If either bucket does not exist or fails to respond, the server logs the error and refuses to start.

---

## Object Storage Setup (Contabo / S3-Compatible)

1. **Choose your region endpoint** (Contabo examples):
   - Singapore: `https://sin1.contabostorage.com`
   - European Union: `https://eu2.contabostorage.com`
   - United States: `https://usc1.contabostorage.com`
2. **Create two buckets** (for example `images` and `files`):
   - `S3_BUCKET_IMAGES` (`images`): Configure a **public-read bucket policy** so visitors' browsers load cover and preview images directly from object storage.
   - `S3_BUCKET_FILES` (`files`): Keep **private** (no public read). Files are served exclusively through 5-minute presigned download URLs after unlock.
3. **Configure CORS on both buckets**:
   Because the admin UI uploads images and files directly from the browser via presigned `PUT` requests, **both buckets** must allow `PUT` requests from your `SITE_URL` origin:

   ```json
   [
     {
       "AllowedOrigins": ["https://resources.example.com"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["Content-Type"],
       "ExposeHeaders": ["ETag"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

   > **Tip:** Before going live, verify direct browser upload against your real buckets (Scenario 0): upload a cover image and a test file from `/admin/new`, confirm the uploaded file downloads with its original filename after unlock, verify the raw file bucket URL returns `403`/`AccessDenied`, and verify deleting the resource removes both objects from storage.

---

## Local Development

### Prerequisites

- Node.js 24 LTS (`node -v`)
- npm

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Edit `.env` with your local or staging S3 credentials, bucket names, `ADMIN_PASSWORD`, and `SITE_URL=http://localhost:4321`.

> **Developing UI without S3?** You can temporarily bypass the startup S3 bucket check in `astro dev` by running `SKIP_S3_STARTUP_CHECK=true npm run dev` (note that image/file uploads and bucket verification require real or mock S3 credentials).

### 3. Run the dev server

```bash
npm run dev
```

Open `http://localhost:4321` for the gallery or `http://localhost:4321/login` for the admin panel.

### 4. Database migrations

Drizzle SQL migrations live in `drizzle/`. When modifying `src/lib/db/schema.ts`, generate a new migration before building:

```bash
npm run db:generate
```

Migrations are applied automatically on server startup (`src/lib/startup.ts`). Whenever pending migrations exist on an existing database, the app creates an atomic SQLite backup in `DATA_DIR/backups/` (keeping the 5 newest backups) before migrating.

### 5. Build and run production locally

```bash
npm run build
npm start
```

---

## Testing

### Unit, Data, and Storage Tests (Vitest)

```bash
npm test
```

Covers:
- X post URL validation rules, target URL checks, slug generation/uniqueness, WCAG accent contrast validation, magic-byte image detection, bot detection, and Zod schemas (`tests/unit.test.ts`).
- SQLite schema, migrations, draft/publish lifecycle, `published_at` preservation, view/unlock counters, cascade deletion, and X handle consistency checks (`tests/data.test.ts`).
- Presigned upload/download URL generation, server-side verification & rejection/deletion of oversized or spoofed uploads, and 24-hour orphan cleanup (`tests/storage.test.ts`).

### End-to-End Tests (Playwright)

Install Playwright Chromium once if not already installed:

```bash
npx playwright install chromium
```

Build the production bundle and run the E2E suite:

```bash
npm run build
npm run test:e2e
```

Playwright spawns the built `node ./dist/server/entry.mjs` server backed by an isolated temporary `DATA_DIR` and a local HTTP S3 mock server (`tests/helpers/mock-s3-server.ts`), verifying:
- Security headers, CSP (`script-src 'self'`), `/robots.txt`, `/favicon.svg`, `/healthz`, and unauthenticated `/admin` redirects / `401` JSON responses.
- Owner login, Settings validation (contrast rejection, X handle change protection), draft isolation, publishing, direct browser S3 image & file uploads, editing, unpublishing, and resource + S3 object deletion.
- Visitor flow with **JavaScript enabled** and **JavaScript disabled** (hidden target URLs while locked, invalid link errors, in-place unlock, no-JS form POST + PRG redirect, returning visitor cookie persistence, gated `/r/[slug]/download`, and private bucket protection).
- Reverse-proxy forwarded header compatibility (`X-Forwarded-Proto`, `X-Forwarded-Host`, `Origin`) without `403` CSRF errors.

### Type Checking

```bash
npx tsc --noEmit
```

---

## Deployment

### Hard Requirement: Single Replica Only

This app **must run as exactly 1 replica**. IP rate limiting is stored in process memory and the database is a local SQLite file on the mounted volume. Running multiple replicas will break rate limits, counters, and SQLite locking.

---

### Option 1: Deploy on EasyPanel (Recommended)

1. **Push this repository** to GitHub (or another Git provider supported by EasyPanel).
2. **Prepare Object Storage** as described in [Object Storage Setup](#object-storage-setup-contabo--s3-compatible).
3. In EasyPanel, create a new **App** service inside your project:
   - **Source**: Select your repository and branch.
   - **Build**:
     - Method: **Dockerfile**
     - Path: `Dockerfile`
   - **Environment**: Add the following variables:
     ```env
     ADMIN_PASSWORD=your-strong-admin-password
     SITE_URL=https://$(PRIMARY_DOMAIN)
     S3_ENDPOINT=https://sin1.contabostorage.com
     S3_ACCESS_KEY_ID=your-access-key
     S3_SECRET_ACCESS_KEY=your-secret-key
     S3_BUCKET_IMAGES=images
     S3_BUCKET_FILES=files
     ```
     *(In EasyPanel, `https://$(PRIMARY_DOMAIN)` automatically resolves to the primary domain configured in the Domains tab.)*
   - **Mounts**:
     - Add a persistent volume named `data` mounted at **`/app/data`**.
     - *Warning: Without this mount, every container restart or redeploy will wipe the SQLite database and admin sessions.*
   - **Domains**:
     - Add your domain (e.g. `resources.example.com`), enable **Let's Encrypt** HTTPS, and set the proxy port to **`4321`**.
   - **Deploy Settings**:
     - Set **Replicas** to **`1`**.
     - Enable **Auto Deploy** if you want pushes to the repository to deploy automatically.
4. **Deploy** and check the container logs in EasyPanel:
   - On success, Astro logs that the server is listening on `0.0.0.0:4321` and `/healthz` returns `{"ok":true}`.
5. **Verify behind the proxy**:
   - Visit `https://your-domain.com/login` and sign in.
   - Save settings in `/admin/settings` and test unlocking a resource to confirm Traefik forwarded headers and Astro's `checkOrigin` pass with no HTTP `403`.

---

### Option 2: Deploy with Docker

Build the multi-stage image:

```bash
docker build -t share-to-unlock .
```

Create a `.env` file (or pass `-e` flags at runtime) and run with a persistent named volume at `/app/data`:

```bash
docker volume create share_to_unlock_data

docker run -d \
  --name share-to-unlock \
  --restart unless-stopped \
  -p 4321:4321 \
  -v share_to_unlock_data:/app/data \
  --env-file .env \
  share-to-unlock
```

Put a TLS-terminating reverse proxy (Traefik, Caddy, or Nginx) in front of port `4321` forwarding `Host`, `X-Forwarded-Host`, `X-Forwarded-Proto`, and `X-Forwarded-For`, and ensure `SITE_URL` matches the public `https://` origin.

Verify container health:

```bash
curl -f http://127.0.0.1:4321/healthz
```

---

## First-Time Setup

1. Navigate to `/login` and sign in with `ADMIN_PASSWORD`.
2. Go to **Settings** (`/admin/settings`) and configure:
   - **Site name** (e.g. `Bruce Kit`)
   - **Brand mark** (1–2 characters used in the header and `/favicon.svg`)
   - **Accent color** (hex color with `>= 4.5:1` contrast against `#080808`, default `#ff914d`)
   - **X handle** (without `@`, required before creating or publishing resources)
   - **Gallery intro** (optional subtitle shown above the public gallery)
3. Go to **Resources** (`/admin`) → **New resource** (`/admin/new`):
   - Fill in title, tagline, description, and upload a 16:9 cover image (recommended `1200 × 675 px`, `<= 300 KB`; max `5 MB`, JPEG/PNG/WebP).
   - Paste the URL of your X post about the resource.
   - Choose **Link** (external `http`/`https` URL) or **File** (upload any file up to `1 GB` directly to your private bucket).
   - Optionally fill in **What's inside** (up to 6 items), **Preview image**, and **Usage note**.
   - Click **Save as draft** or **Publish**, then copy the public link from `/admin`.

> **Note on changing X handle later:** The app blocks changing `x_handle` in Settings if any existing resource has a `post_url` that does not match the new handle, listing the resources that must be updated first.

---

## Operations, Backups & Security

- **Volume Contents (`DATA_DIR`, default `/app/data`)**:
  - `app.db` — SQLite database (WAL mode)
  - `sessions/` — Persisted admin session files
  - `backups/` — Automatic pre-migration database backups (5 most recent retained)
- **Backups**:
  - **Volume**: On EasyPanel, the volume directory on the host is at `/etc/easypanel/projects/<project>/<service>/volumes/data`. Back it up regularly (e.g. via SFTP or host cron).
  - **Object Storage**: Sync both `S3_BUCKET_IMAGES` and `S3_BUCKET_FILES` using an S3-compatible tool such as `rclone` on a scheduled cron job.
- **Updating**: Push changes to your Git repository (or rebuild the Docker image) and redeploy. Pending Drizzle migrations run automatically at startup after taking a backup, and the owner remains logged in across deploys as long as `ADMIN_PASSWORD` is unchanged and `/app/data` is mounted.
- **Invalidating Admin Sessions**: Change `ADMIN_PASSWORD` and restart the container. All existing sessions are immediately rejected.
- **Security Controls**:
  - All responses include `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, and a `Content-Security-Policy` restricting `script-src` to `'self'`.
  - Admin pages and `/login` emit `<meta name="robots" content="noindex, nofollow" />`, and `/robots.txt` disallows `/admin` and `/login`.
  - Rate limits: `/login` allows 5 failed attempts per IP in 15 minutes (`HTTP 429`); unlock allows 30 submissions per IP per minute (`HTTP 429`).

---

## Troubleshooting

- **Container exits on startup with `[startup] Storage check failed`**:
  Verify `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_BUCKET_IMAGES`, and `S3_BUCKET_FILES` are set at runtime, both buckets exist, and the container has outbound network access to `S3_ENDPOINT`.
- **Image or file upload fails in browser with `RETRY`**:
  Check the browser DevTools Network/Console tab. The most common cause is missing CORS rules on the S3 buckets for `PUT` from your `SITE_URL` origin.
- **HTTP `403` when submitting forms behind Traefik / reverse proxy**:
  Confirm `SITE_URL` matches the exact public scheme and domain (e.g. `https://resources.example.com`) and that your proxy forwards `X-Forwarded-Proto` and `X-Forwarded-Host`.
- **Visitors see `This file is unavailable.` when downloading**:
  The resource's `file_key` was not found in `S3_BUCKET_FILES` (check container logs for the missing key). Re-upload the file in `/admin/[id]/edit`.
