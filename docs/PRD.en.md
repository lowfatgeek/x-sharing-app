# Product Requirements Document: Share-to-Unlock Resource Pages

| | |
|---|---|
| Version | 1.1 |
| Date | 2026-12-06 |
| Status | Approved by the owner on 2026-12-06 |
| Scope | v1 |
| Language versions | `docs/PRD.en.md` (English) and `docs/PRD.id.md` (Indonesian). The Indonesian version is the reference. If the two differ, the Indonesian one wins. |

## 1. Summary

A personal web app for sharing digital resources. A resource is either a file the owner uploads or a link to an external page, such as a digital product. The owner publishes a resource once through an admin page, and the app generates a public page for it. On that page, a visitor gets the resource after reposting the owner's X post, following the owner's X account, and pasting the link to that post.

The model is the single-resource page at `bruce-stickstyle.pages.dev`, generalized to any number of resources with full create, read, update, and delete (CRUD) from the admin. Uploaded files and images live in S3-compatible object storage. The owner uses Contabo Object Storage.

## 2. Background

- Today, a page like the reference is built by hand. The content is hard-coded in HTML, there is one page per resource, and every change means editing code and redeploying.
- The reference page works on trust. Its script only checks that the pasted link matches the pattern of an X post by the owner. It does not check that the post exists, and it does not verify a follow or a repost. The file itself sits at a public URL.
- The owner needs a way to publish new resource pages in minutes, from any device, without touching code.

## 3. Goals and success criteria

| ID | Goal | Success criterion |
|---|---|---|
| G1 | Publish without code | A new resource page is live in under 2 minutes from the admin form, including on a phone. |
| G2 | Fast unlock for visitors | A visitor understands the resource and unlocks it in under 60 seconds. |
| G3 | Ask for support on X | Every resource page asks for a repost and a follow, and remembers returning visitors. |
| G4 | No extra cost | No paid service beyond the VPS and the object storage the owner already uses. |
| G5 | Easy to operate | One Docker image, two places that hold data (the volume and the object storage), one place to read the logs. |

## 4. Users and roles

| Role | Who | What they can do |
|---|---|---|
| Owner | One person, the account holder | Logs in to the admin with a password. Creates, edits, publishes, unpublishes, and deletes resources, together with the files and images that belong to them. Changes the settings. Sees view and unlock counts. |
| Visitor | Anyone with the link, anonymous | Browses the gallery and the resource pages. Unlocks a resource by pasting an X post link. No account, no login. |

## 5. Scope

In v1:

- Public gallery of published resources.
- Public resource page with a three-step unlock: repost, follow, paste the post link.
- Two kinds of resource: a link to an external page, or a file the owner uploads.
- Admin: password login, resource list with counts, create and edit form with image and file upload, publish and unpublish, delete, settings.
- Statistics per resource: views and unlocks.
- Storage: the database and the sessions on a Docker volume. Images and files in S3-compatible object storage.
- One Docker container, deployed on the owner's VPS through EasyPanel.

Out of v1:

- Visitor accounts, payments, comments, email capture.
- Posting to X automatically.
- Resizing or converting uploaded images.
- A preview of uploaded files inside the app. The visitor downloads the file.
- Resumable uploads (multipart) and files above 1 GB.
- A download counter.
- Real verification of follows or reposts through the X API or an OAuth login.
- Proof-of-share mode, where the visitor pastes the link to their own quote-post.
- More than one admin, a public API, a mobile app.
- A user interface in more than one language, per-day statistics charts, a sitemap or RSS.
- Repost and Follow buttons that open the X app with the action pre-filled (intent links). They need testing on current X clients first.
- Backups of the buckets from inside the app.

## 6. Decisions

| ID | Decision | Reason |
|---|---|---|
| D1 | The unlock works on trust. The server only validates the format of the pasted link. | Real verification needs an X developer app, a visitor login with X, and the paid X API. That is out of proportion for a personal app. |
| D2 | A resource's payload is either an external URL or a file the owner uploads. The owner chooses per resource. | Covers both cases: files that already have a home (Drive, Dropbox, Gumroad, and so on) and files that do not. |
| D3 | Resources are managed in an admin page protected by a password. The data lives in SQLite. | Matches "input or post a resource" from any device, without editing the repository. |
| D4 | The home page is a public gallery. | Visitors who unlock one resource can discover the others, which gives one more reason to follow. |
| D5 | Statistics are two counts per resource: views and unlocks. | Two counters in the database are cheap and already show which resources attract people. |
| D6 | A resource page is as rich as the reference, built from structured fields. | Keeps the look the owner already likes, without a rich-text editor. |
| D7 | The user interface is in English. Resource content can be written in any language. | The owner's choice. The reference page is also in English. |
| D8 | Hosting is the owner's VPS through EasyPanel, with Docker. Astro is the web framework. | The owner's choice. |
| D9 | The backend lives inside Astro: server rendering, Actions, and middleware in one container. | One language, one repository, one container. Everything needed is already in Astro. |
| D10 | The database is SQLite through Drizzle ORM, stored on a Docker volume. | Enough for one writer. A backup is one file. Moving to PostgreSQL later stays cheap. |
| D11 | A visitor's unlocked state is remembered through an anonymous first-party cookie for one year. | Returning visitors do not paste the link again. |
| D12 | Cover and preview images are uploaded through the admin and stored in S3-compatible object storage. The owner uses Contabo Object Storage. | The owner's choice. Images are public by nature, so the storage serves them straight to the browser and the VPS carries no image traffic. |
| D13 | Uploaded resource files live in a separate, non-public bucket. The app hands out short-lived signed download links, and only after unlock. | A file cannot be fetched without unlocking. This closes the gap of the reference page, whose file sits at a public URL. |
| D14 | Uploads go straight from the browser to the object storage, through signed upload links that the app issues. | Large files never pass through the app server, so the server's memory and request size limit no file. |

## 7. Functional requirements

### 7.1 Gallery: `/`

| ID | Requirement |
|---|---|
| FR-G1 | Shows every resource with status `published` as a card with the cover image, title, tagline, and meta line. Each card links to the resource page. |
| FR-G2 | Cards are ordered by publication date, newest first. |
| FR-G3 | The page has a header with the site name, the brand mark, and a link to the owner's X profile. It also shows the intro line from the settings and a footer with the site name and the X link. |
| FR-G4 | Draft resources never appear on any public page. |
| FR-G5 | When no resource is published, the page shows "No resources yet." |
| FR-G6 | The page works without client-side JavaScript. |

### 7.2 Resource page: `/r/[slug]`

| ID | Requirement |
|---|---|
| FR-R1 | The page is public only when the resource is `published`. Any other status returns 404. |
| FR-R2 | The page shows, in this order: header; hero; unlock card; "What's inside" section; preview image; usage note; up to three other published resources, the most recently published first; footer. The hero has a badge with the price label when it is set, the title, the tagline, the description, and a meta line that joins the non-empty labels with " / ". Optional sections stay hidden when they are empty (§9.1). |
| FR-R3 | The unlock card has three steps. Step 1, "Repost my post", with a button that opens the owner's X post in a new tab. Step 2, "Follow me on X", with a button that opens the owner's profile in a new tab. Step 3, "Paste the post link", with the input, the Unlock button, and the hint to copy the link from the post's Share menu. |
| FR-R4 | While the resource is locked, neither the target URL nor any usable link to the file appears in the page's HTML, its scripts, or any other response the browser can reach. The file name and the size may be shown. |
| FR-R5 | The visitor submits the post link. The server validates it with the rule in §8.1. On success, the page shows the unlocked state: the target button, its label, and the line under the button. |
| FR-R6 | On an invalid link, the page shows the message from §13 under the input and stays locked. |
| FR-R7 | A returning visitor who already unlocked this resource sees the unlocked state immediately, without pasting the link again. |
| FR-R8 | Unlocking works without JavaScript, through a form POST and a redirect back to the page. With JavaScript, the card switches to the unlocked state in place. Both paths go through the same server validation. |
| FR-R9 | The page has Open Graph and Twitter Card tags built from the resource: title, tagline as the description, cover image. |
| FR-R10 | The browser title is "{title} — {site name}". The page has a canonical URL. |
| FR-R11 | Each load of the page by a visitor counts as one view (§10). |
| FR-R12 | In the unlocked state, a link resource shows a button to the target URL, which opens in a new tab. A file resource shows a download button that leads to `/r/[slug]/download` (§8.2), followed by the file name and the size. |

### 7.3 Admin: `/login` and `/admin`

| ID | Requirement |
|---|---|
| FR-A1 | `/login` asks for the password. Every failed attempt shows "Wrong password." After 5 failed attempts from one IP address within 15 minutes, further attempts get HTTP 429 with "Too many attempts. Try again later." |
| FR-A2 | Every `/admin` page and every admin action requires a logged-in session. Without one, pages and form posts redirect to `/login?next=<original path>`, and JSON requests return HTTP 401. The `next` parameter only accepts paths inside the app. |
| FR-A3 | `/admin` lists all resources with title, status, views, unlocks, and last update. Each row has Edit, Copy link, Publish or Unpublish, and Delete. |
| FR-A4 | Copy link puts the public URL of the resource on the clipboard. Without JavaScript, the row shows the URL in a field instead. |
| FR-A5 | Delete asks for confirmation, then removes the resource, its unlock records, and its images and file from the storage. |
| FR-A6 | `/admin/new` and `/admin/[id]/edit` show the same form, grouped as in §9.1. The form offers six fixed rows for "What's inside" items and ignores empty rows. |
| FR-A7 | The slug is generated from the title and can be edited. It is unique across all resources and matches `^[a-z0-9]+(?:-[a-z0-9]+)*$`, up to 80 characters. If the title produces an empty slug, the app proposes `resource-` followed by six random characters. |
| FR-A8 | A resource can be saved as `draft` or `published`. Publishing requires the mandatory fields of §9.1 for the chosen target type. Unpublishing keeps the data and removes the page from public. |
| FR-A9 | Changing the slug of a published resource changes its public URL, and the old URL returns 404. The form warns about this. |
| FR-A10 | Validation errors appear next to their fields, and the entered data is kept. |
| FR-A11 | Cover and preview images are uploaded in the form. Allowed: JPEG, PNG, WebP, up to 5 MB each. Replacing or removing an image deletes the old object from the storage. |
| FR-A12 | `/admin/settings` edits the site name, the brand mark of one or two characters, the accent color, the X handle, and the gallery intro. The favicon is generated from the brand mark and the accent color. |
| FR-A13 | The accent color must give black text a contrast ratio of at least 4.5:1. Other values are rejected with an explanation. |
| FR-A14 | The X handle can only be changed if the post link of every resource already matches the new handle. Otherwise, saving the settings shows an error that lists the resources to fix first. |
| FR-A15 | Logout is a button in the admin navigation. It ends the session and returns to `/login`. |
| FR-A16 | Admin pages and `/login` carry a `noindex` directive. `robots.txt` disallows `/admin` and `/login`. |
| FR-A17 | The admin is usable on a phone screen. |
| FR-A18 | Until the X handle is set, `/admin` shows a notice with a link to the settings, and saving a resource is rejected with "Set your X handle in Settings first." |
| FR-A19 | The form has a choice of target type: Link or File. Link shows the field for the target URL. File shows the upload control. Exactly one of the two applies. |
| FR-A20 | A resource file can be up to 1 GB, of any type. The form shows upload progress and offers a "RETRY" button after a failed upload. The rest of the form is kept. |
| FR-A21 | After an upload, the app reads the stored object back from the storage and checks its type and size. An object that breaks the rules is deleted, and the form shows the message from §13. |
| FR-A22 | For a file, the app stores the original file name and the size. The size label of the hero is filled from it and cannot be edited. |
| FR-A23 | Switching the target type, or replacing the file, deletes the object that is no longer used. |
| FR-A24 | Uploaded objects that belong to no saved resource are deleted after 24 hours. The check runs at startup and then once a day. |

### 7.4 Owner flow: publish a resource

1. Post about the resource on X.
2. Open `/admin` and choose New resource.
3. Fill in the content and upload the cover.
4. Choose Link and paste the target URL, or choose File and upload the file.
5. Paste the link to the X post.
6. Save, then set the status to Published.
7. Use Copy link, then share the link.

### 7.5 Visitor flow: unlock a resource

1. Open the resource page from a post on X.
2. Read what the resource contains.
3. Step 1: open the post and repost it.
4. Step 2: open the profile and follow.
5. Step 3: copy the link to the post and paste it.
6. The target button appears. For a file, it starts the download. For a link, it opens the page.
7. On the next visit, the page is already unlocked.

### 7.6 Page copy

| Element | Text |
|---|---|
| Step 1 | "Repost my post". "Open the post and repost it so more creators can find this." Button: "OPEN POST". |
| Step 2 | "Follow me on X". "Follow @{handle} for more creator resources." Button: "FOLLOW @{HANDLE}". |
| Step 3 | "Paste the post link". "On the post, tap Share, choose Copy link, and paste it below." Button: "UNLOCK". |
| Locked state | Status "LOCKED". Button, disabled: "PASTE A LINK TO UNLOCK". For a file, the file name and the size follow under the button. |
| Unlocked state | Status "UNLOCKED". Button: the resource's button label. The default is "OPEN LINK" for a link and "DOWNLOAD" for a file. For a file, the file name and the size follow under the button. |

The page asks for support. It does not promise a reward in exchange for a follow, and it does not say that following is mandatory (§16, risk R3).

## 8. Unlock rule and file download

### 8.1 Post link rule

A pasted link is valid when all of these hold:

1. After trimming, it parses as a URL.
2. The protocol is `https:`.
3. The host is one of `x.com`, `www.x.com`, `twitter.com`, `www.twitter.com`, ignoring case.
4. The path matches `^/{handle}/status/[1-9][0-9]*/?$`, ignoring case. `{handle}` is the X handle from the settings, without `@`.
5. A query string or a fragment is allowed and ignored.

Any post by the owner's handle is accepted, not only the post stored with the resource. This follows the reference page and avoids friction for visitors who arrive from an older post.

A valid link unlocks the resource. It does not prove that the visitor followed or reposted, and v1 never checks that (D1).

Unlock submissions are limited to 30 per minute per IP address. Beyond that, the request gets HTTP 429.

### 8.2 File download

- The download button leads to `/r/[slug]/download` on the app. The page never contains a link to the storage.
- The app answers that route only for a published file resource and only for a visitor with an unlock record for it. Any other request redirects to the resource page.
- The app then answers with HTTP 302 to a signed download link. The link is valid for 5 minutes. It tells the storage to send the file as an attachment with its original file name.
- The file objects sit in a non-public bucket, so the plain storage URL of a file is not enough to fetch it.

## 9. Data model

Three tables. Field types are indicative; the migrations are generated with Drizzle.

### 9.1 `resources`

| Group | Field | Required | Notes |
|---|---|---|---|
| Identity | `id` | yes | Integer, auto-increment. |
| | `slug` | yes | Unique. Used in the public URL. |
| | `status` | yes | `draft` or `published`. |
| | `published_at` | no | Set when the resource is published for the first time. |
| | `created_at`, `updated_at` | yes | Timestamps. |
| Hero | `title` | yes | Up to 80 characters. |
| | `tagline` | yes | One sentence, up to 120 characters. |
| | `description` | yes | Plain text, line breaks allowed, up to 1,000 characters. |
| | `cover_image` | yes | Object key of the uploaded image (§9.5). Also used for the gallery card and the social preview. |
| | `format_label` | no | Example: "ZIP download". |
| | `size_label` | no | Example: "23.6 MB". Filled in automatically for a file. |
| | `price_label` | no | Example: "Free". |
| Unlock | `target_type` | yes | `link` or `file`. |
| | `target_url` | for `link` | Absolute `http` or `https` URL. |
| | `file_key` | for `file` | Object key in the files bucket (§9.5). |
| | `file_name` | for `file` | Original file name, used for the download. |
| | `file_size` | for `file` | Size in bytes. Fills the size label. |
| | `button_label` | no | Default "OPEN LINK" or "DOWNLOAD", by target type. |
| | `target_note` | no | One line under the button. Only used for a link. |
| What's inside | `contents_heading` | no | Default: "What's inside". |
| | `contents` | no | Ordered list of up to 6 items, each with a title and a short description. |
| Preview | `preview_image` | no | Object key of the uploaded image (§9.5). |
| | `preview_caption` | no | One line. |
| Note | `note_title` | no | Default: "How to start". |
| | `note_body` | no | Plain text. The note is a collapsible block. |
| Stats | `views` | yes | Counter, starts at 0. |

Optional sections stay hidden when they are empty: "What's inside" without items, the preview without an image, and the note without a body.

### 9.2 `unlocks`

`id`, `resource_id`, `visitor_id`, `created_at`. The pair (`resource_id`, `visitor_id`) is unique, so one visitor counts once per resource. Unlock records are deleted together with their resource.

### 9.3 `settings`

One row: `site_name` (default "Resources"), `brand_mark` (default "R"), `accent_color` (default `#ff914d`), `x_handle`, `gallery_intro`. The `x_handle` starts empty (FR-A18).

### 9.4 Files on the volume

| Path | Content |
|---|---|
| `app.db` | The SQLite database. |
| `sessions/` | Admin sessions. |
| `backups/` | Copies taken before a migration. |

### 9.5 Objects in the object storage

| Bucket | Access | Objects |
|---|---|---|
| Images bucket, named in `S3_BUCKET_IMAGES` | Public. Anyone with the URL can read. | `images/{random-id}.{ext}`. Cover and preview images, each with a content type from the allowlist and a one-year cache header. |
| Files bucket, named in `S3_BUCKET_FILES` | Not public. Readable only through a signed download link. | `files/{random-id}/{file-name}`. Uploaded resource files, each stored as `application/octet-stream` with `Content-Disposition: attachment`. |

## 10. Visitor identity and statistics

- **Visitor ID.** A random ID stored in a first-party cookie with `HttpOnly`, `Secure`, `SameSite=Lax`, and a lifetime of one year. It holds no personal data.
- **Unlock record.** On a valid unlock, the app stores the pair (`resource_id`, `visitor_id`). When the cookie is missing, the unlock works once but is not remembered.
- **Views.** Every load of a published resource page counts, except requests with an admin session and requests from common bots and link-preview fetchers. A request counts as a bot when its User-Agent contains `bot`, `crawler`, `spider`, `slurp`, `headless`, or `preview`, ignoring case.
- **Unlocks.** The number of distinct visitor IDs that have an unlock record for the resource.
- **Display.** Both counts are columns in the admin list.

## 11. Architecture

```
Browser ──HTTPS──► Traefik (EasyPanel) ──► one container: Astro on Node, port 4321
   │                                            ├─ /                    gallery
   │                                            ├─ /r/[slug]            resource page, unlock form
   │                                            ├─ /r/[slug]/download   starts a file download after unlock
   │                                            ├─ /login               password login
   │                                            ├─ /admin/*             list, form, settings, signed upload links
   │                                            ├─ /healthz             liveness check, no login
   │                                            └─ volume /app/data ──► app.db, sessions/, backups/
   │                                                      │ signed download links, delete objects
   │                                                      ▼
   └── uploads and image loads ──────────► Object storage (S3-compatible): bucket "images" (public), bucket "files" (not public)
```

### 11.1 Stack

| Part | Choice |
|---|---|
| Framework | Astro (current major version), `output: 'server'`, Node adapter in standalone mode. Every page is rendered on the server. |
| Backend | Astro Actions for every write: login, logout, resource create, update, delete, publish, unpublish, settings, upload link, upload confirmation, unlock. Middleware for the session guard, the visitor cookie, view counting, and security headers. |
| Validation | Zod schemas shared by the forms and the Actions. |
| Database | SQLite through Drizzle ORM, with the `better-sqlite3` driver. |
| Object storage | Any S3-compatible service, through a standard S3 client library. The owner uses Contabo Object Storage. |
| Sessions | Astro's built-in sessions. The Node adapter keeps them on the container's own file system by default, so the session store is placed on the data volume. The owner then stays logged in across deploys. |
| Environment | Typed with `astro:env`. |
| Runtime | Node.js LTS, with the version pinned in the Dockerfile. |

### 11.2 Modules

| Module | Responsibility | Depends on |
|---|---|---|
| `lib/validation` | Pure functions: the post link rule of §8.1, the URL check, slug generation, the accent color contrast check, and the form schemas. | Nothing. |
| `lib/db` | Schema, connection, migrations, and every query. | Drizzle ORM, `better-sqlite3`. |
| `lib/auth` | Password check, rate limiting, session helpers. | `lib/db`, the session API. |
| `lib/storage` | Sign upload links, read objects back, sign download links, delete objects. | The S3 client library, the storage settings. |
| `actions/` | One Action per write operation. Turns validated input into calls to the modules above. | The four modules above. |
| `middleware.ts` | Guard for `/admin`, the visitor cookie, view counting, security headers. | `lib/auth`, `lib/db`. |
| `pages/`, `components/` | Rendering only. They read through functions in `lib/db` and contain no business logic. | `lib/db`. |

### 11.3 Environment variables

| Name | Required | Purpose |
|---|---|---|
| `ADMIN_PASSWORD` | yes | The admin password. Read at run time only. Never prefixed with `PUBLIC_`, never logged, never rendered. |
| `SITE_URL` | yes | Public base URL, for example `https://resources.example.com`. Used for the canonical URL and the social preview tags. |
| `S3_ENDPOINT` | yes | Endpoint of the object storage, for example `https://sin1.contabostorage.com`. |
| `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | yes | Credentials of the object storage. Read at run time only. Never logged. |
| `S3_BUCKET_IMAGES` | yes | Public bucket for images. |
| `S3_BUCKET_FILES` | yes | Non-public bucket for resource files. |
| `DATA_DIR` | no | Data directory. Default `/app/data`. |
| `HOST`, `PORT` | no | Bind address of the Node server. Defaults `0.0.0.0` and `4321`. |

### 11.4 Startup sequence

1. Create `DATA_DIR` and its sub-directories when they are missing.
2. On the first run, create the database and apply the schema.
3. On later runs, when migrations are pending, first copy the database file to `backups/`, then migrate. Keep the five newest copies.
4. Check that both buckets exist and answer. If they do not, write a clear error to the log and do not start.
5. Delete uploaded objects that belong to no saved resource and are older than 24 hours (FR-A24). The check repeats once a day.
6. Start the HTTP server.

### 11.5 Behavior behind the reverse proxy

- Traefik terminates HTTPS and talks to the container over HTTP. The app takes the visitor's IP address and scheme from the proxy's forwarded headers.
- Astro's same-origin check for form submissions (`security.checkOrigin`) stays enabled. Login and unlock are tested on the real domain before launch, because a wrong host or scheme behind a proxy can make Astro reject form posts with HTTP 403.

### 11.6 Upload path

1. The browser asks the app for a signed upload link. The app picks the object key.
2. The browser sends the object straight to the object storage.
3. The browser tells the app. The app reads the object back and checks its type and size (FR-A21).
4. When the resource is saved, the object key is written to the record. If saving fails, the object is deleted.

## 12. Deployment on EasyPanel

Checked against the EasyPanel documentation for the App Service and the Contabo documentation for Object Storage.

Prerequisites:

- The project is in a Git repository on GitHub or another Git provider, and the repository contains a `Dockerfile`.
- The object storage is set up as in §12.1.

### 12.1 Object storage: done once

| Step | Action |
|---|---|
| 1 | Create the object storage in the region closest to the audience. The endpoints are Singapore `https://sin1.contabostorage.com`, European Union `https://eu2.contabostorage.com`, and United States `https://usc1.contabostorage.com`. |
| 2 | Create two buckets, for example `images` and `files`. Contabo allows 100 buckets per account by default. |
| 3 | Make the images bucket publicly readable with a bucket policy, as described in Contabo's guide "Can I automatically share files from Object Storage publicly?". Leave the files bucket non-public. |
| 4 | Note the endpoint and the access keys. Contabo shows them in the customer panel under Account → Security & Access → S3 Object Storage Credentials. |
| 5 | Allow browser uploads from the site's origin (`SITE_URL`) on both buckets, with a CORS rule for `PUT`. The Contabo documentation reviewed for this PRD does not mention CORS, so this is verified first (§15.2, scenario 0). |

### 12.2 App service

| Step | EasyPanel setting | Value |
|---|---|---|
| 1 | Source | GitHub repository. EasyPanel builds the image from the `Dockerfile` in the repository. |
| 2 | Build | Build method Dockerfile, path `Dockerfile`. |
| 3 | Environment | `ADMIN_PASSWORD`, `SITE_URL`, and the five `S3_*` variables of §11.3. EasyPanel passes environment variables at build time and at run time. The app reads the secrets at run time only, and the image does not contain them. For `SITE_URL`, the documented value `https://$(PRIMARY_DOMAIN)` resolves to the service's primary domain. |
| 4 | Mounts | One volume named `data`, mounted at `/app/data`. Without a mount, every restart loses the database and the sessions. |
| 5 | Domains | Add the domain, enable Let's Encrypt, set the proxy port to `4321`. |
| 6 | Deploy settings | Exactly one replica. |
| 7 | Auto Deploy | Optional. Deploys on every push to the repository. |

- **One replica is a hard requirement.** The app is designed for a single process: rate limits are kept in memory, and the database is a local file.
- **Backups.** The data lives in two places: the volume and the two buckets. On the host, the volume is at `/etc/easypanel/projects/<project>/<service>/volumes/data`. Copy it over SFTP, as described in the EasyPanel guide "File Management". Sync the buckets with an S3-capable tool such as rclone, for example from a nightly cron job on the VPS host.
- **Logs and console.** The panel shows the container's log stream and offers a terminal in the browser.
- **Image.** Multi-stage build. The final stage starts the app with `node ./dist/server/entry.mjs`, `HOST=0.0.0.0`, and `PORT=4321`.
- **Storage bandwidth.** Contabo documents a default bandwidth of 10 MB/s for the object storage. That is enough for images and for files of the sizes in §7.3.

## 13. Error handling

| Situation | Behavior |
|---|---|
| Pasted link is not an X post by the owner | The action fails with HTTP 400. The page shows "Paste a post link from @{handle}, not a profile link." and stays locked. |
| Pasted link is empty or unreadable | The page shows "Paste a post link to unlock." |
| Too many unlock submissions from one IP address | HTTP 429 with "Too many attempts. Try again in a minute." |
| Unknown slug, or the slug of a draft | A 404 page in the site's style. |
| Wrong password | "Wrong password." |
| Too many login attempts | HTTP 429 with "Too many attempts. Try again later." |
| Session expired while the owner submits an admin form | The browser is sent to `/login`. After login, the owner returns to the page they came from. |
| Form field invalid | The form renders again with a message next to the field, and the entered data is kept. |
| Slug already used | A message next to the slug field with the first free alternative. |
| Image of the wrong type or too large | A message next to the upload field. |
| File larger than 1 GB | The upload is refused, the object is deleted, and a message appears next to the upload field. |
| Upload interrupted or storage unreachable | A message with a "RETRY" button. The rest of the form is kept. |
| Publishing with a mandatory field empty | A message that lists the missing fields. The resource stays `draft`. |
| Download request without an unlock record | Redirect to the resource page, which stays locked. |
| Stored file missing from the storage | HTTP 404 page with "This file is unavailable." The error is written to the container log. |
| Storage not reachable at startup | The app writes a clear error to the log and does not start. |
| Database or disk failure | HTTP 500 page with "Something went wrong. Try again later." The error is written to the container log. |

## 14. Non-functional requirements

### Performance

- NFR-P1: A resource page sends at most 60 KB of HTML and CSS, gzipped, and at most 15 KB of JavaScript, gzipped. Images are not counted.
- NFR-P2: The server answers a page request in under 300 ms at the origin, without network.
- NFR-P3: Static assets are cached by the browser for one year. Uploaded images carry the same one-year cache header, because their object keys never change.
- NFR-P4: The admin form recommends a cover image of 1200 × 675 pixels and at most 300 KB. The enforced limit is 5 MB.

### Security

- NFR-S1: The target URL and the signed download links are only sent to a browser after a valid unlock (FR-R4, §8.2).
- NFR-S2: The target URL must be an absolute `http` or `https` URL. Other schemes are rejected.
- NFR-S3: The admin session cookie has `HttpOnly`, `Secure`, and `SameSite=Lax`, and lives for 30 days. Changing `ADMIN_PASSWORD` invalidates every existing session.
- NFR-S4: Astro's same-origin check for form submissions stays on.
- NFR-S5: Uploaded images are stored under a generated object key with a content type from an allowlist. Uploaded files sit in a non-public bucket and are only ever sent as attachments.
- NFR-S6: Every response carries `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `X-Frame-Options: DENY`. Every page sends a Content-Security-Policy whose `script-src` allows only the app's own origin.
- NFR-S7: The app never writes the password, a session ID, or the storage credentials to the log.
- NFR-S8: Signed upload links are valid for one hour and work for exactly one object key that the app chooses. Signed download links are valid for five minutes.

### Privacy

- NFR-V1: The app stores no personal data. The only identifier is a random visitor ID.
- NFR-V2: No analytics or tracking service from a third party.

### Accessibility

- NFR-A1: Text and controls meet the WCAG 2.2 AA contrast requirements.
- NFR-A2: Every function can be reached and used with the keyboard alone. Unlocking works with JavaScript turned off. Admin forms submit without JavaScript, except the upload of images and files, which needs JavaScript because the browser uploads straight to the object storage. Creating a resource therefore needs JavaScript. Editing a resource without touching its uploads does not.
- NFR-A3: The unlock result is announced to screen readers through a status region (`role="status"`).
- NFR-A4: The layout works from 320 pixels wide upward.

### Compatibility

- NFR-C1: The last two versions of Chrome, Safari, Firefox, and Edge, plus the in-app browsers of X on iOS and Android.

### Maintainability

- NFR-M1: One repository, one image, one volume, one object storage with two buckets.
- NFR-M2: Updating means pushing to the repository. Migrations run by themselves at startup (§11.4).
- NFR-M3: The path to PostgreSQL stays open, because all SQL lives in `lib/db`.

## 15. Testing and acceptance

### 15.1 Automated tests

| Layer | Tool | Covers |
|---|---|---|
| Unit | Vitest | The post link rule of §8.1 with valid and invalid cases, slug generation and uniqueness, the URL check, the accent color contrast check, the form schemas, including the rule that a link needs a URL and a file needs an uploaded object. |
| Data | Vitest, with a temporary SQLite file | Create, update, publish, unpublish. Delete removes unlocks, images, and the file. The unlock record is written once per visitor. View and unlock counts. The handle rule of FR-A14. |
| Storage | Vitest, with an in-memory stand-in for the storage module | Signed upload and download links are issued for the right object key. Objects that break the type or size rules are deleted. The daily cleanup of FR-A24 removes only objects that belong to no resource. |
| End to end | Playwright, against the built image | Scenarios 1 to 3 of §15.2 with the storage stand-in, each with JavaScript on and off where it applies. |
| Storage, real | Manual run before the build and before launch | Scenario 0 of §15.2. |

### 15.2 End-to-end scenarios

0. **Storage, against the real buckets.** Upload an image and a 100 MB file from the admin. Both uploads succeed from the browser, which proves the CORS rule. Download the file after unlock: the download starts with the original file name. Open the plain storage URL of the file: refused. Delete the resource: both objects are gone.
1. **Visitor.** Open a published resource. The page is locked and its HTML does not contain the target URL or a link to the file. Paste a profile link: error, still locked. Paste a valid post link: the target button appears. For a link, it carries the right URL. For a file, it starts a download with the original file name. Reload: still unlocked. Open the slug of a draft: 404. Open `/r/[slug]/download` in a browser that never unlocked: back on the locked page.
2. **Owner.** Log in with a wrong password and then with the right one. Create a link resource and a file resource, and save them as draft: both are absent from the gallery and their URLs return 404. Publish: both appear in the gallery and on their URLs. Edit: the change is visible. Unpublish: 404 again. Delete: the resource is gone, including its images, its file, and its unlock records.
3. **Proxy.** On the real domain through EasyPanel: login, unlock, and every admin form submit succeed, with no HTTP 403 from the same-origin check.

### 15.3 Acceptance criteria

- [ ] AC1: A new resource is published from a phone in under 2 minutes (G1).
- [ ] AC2: A visitor unlocks in under 60 seconds (G2).
- [ ] AC3: View-source on a locked page does not reveal the target URL or a link to the file (FR-R4).
- [ ] AC4: Unlocking works with JavaScript turned off (FR-R8).
- [ ] AC5: A returning visitor does not paste the link again (FR-R7).
- [ ] AC6: Draft resources are invisible on every public page (FR-G4, FR-R1).
- [ ] AC7: Views and unlocks match the definitions of §10.
- [ ] AC8: The app runs on one container with one volume and restarts without losing data (§12.2).
- [ ] AC9: A push to the repository deploys the new version, and the owner stays logged in (§11.1, §12.2).
- [ ] AC10: The resource page meets the size budget (NFR-P1).
- [ ] AC11: The resource page has correct Open Graph and Twitter Card tags, and X shows the preview correctly (FR-R9).
- [ ] AC12: A file resource can be downloaded only after unlock, and its plain storage URL is refused (§8.2).
- [ ] AC13: Images and files are stored in the object storage. Nothing uploaded is stored on the container (§9.5).
- [ ] AC14: An image and a file upload from the admin form succeed in the browser (FR-A11, FR-A20).

## 16. Risks and mitigations

| ID | Risk | Mitigation |
|---|---|---|
| R1 | Anyone can unlock by typing any post URL by the owner. | Accepted (D1). Hiding the target from the page still stops sharing through view-source. |
| R2 | For a link resource, the target URL, once unlocked, can be passed around. | Inherent to external links. For files, the upload option with signed download links (§8.2) closes this gap. |
| R3 | X's rules do not mention "follow to unlock", but they forbid compensating for follows and reposts. Enforcement against the page is possible. | Supportive page copy (§7.6). The scale is personal. |
| R4 | Behind the proxy, Astro may reject form posts with HTTP 403. | Tested on the real domain before launch (§15.2, scenario 3). |
| R5 | A failed migration damages the database. | A copy before every migration (§11.4) and volume backups (§12.2). |
| R6 | Large images make pages slow. | Size guidance and the 5 MB limit (NFR-P4). |
| R7 | A second replica breaks rate limits, sessions, or counters. | One replica is a documented hard requirement (§12.2). |
| R8 | Contabo's S3 compatibility is partial, and the documentation reviewed for this PRD does not mention CORS. Without a CORS rule, a browser cannot upload straight to the storage. | Scenario 0 runs before the build (§15.2). If it fails, the app receives the uploads and forwards them to the storage, with a lower size limit than 1 GB. |
| R9 | Contabo documents that an object switched to private can stay cached and reachable for up to one hour. | The app never switches an object to private. It deletes the object, and no sensitive object is ever public. |
| R10 | A deleted bucket or a lost object removes files that exist nowhere else. | The bucket sync that is part of backups (§12.2). |
| R11 | The object storage is down or misconfigured: images do not load, uploads and file downloads fail. | The pages keep rendering. The app checks the storage at startup (§11.4) and shows clear errors (§13). |

## 17. Future candidates, not in v1

- Resizing and WebP conversion of uploaded images.
- Resumable uploads (multipart) for files above 1 GB.
- A download counter per resource.
- A custom domain or a CDN in front of the images bucket. Contabo needs a TLS-terminating proxy such as Cloudflare for that.
- Proof-of-share mode: the visitor pastes the link to their own quote-post, and the owner sees who shared.
- X intent buttons, and full verification through OAuth and the X API.
- Unlisted resources that stay out of the gallery.
- Per-day statistics.
- An Indonesian user interface.

## 18. Glossary

| Term | Meaning |
|---|---|
| Resource | One thing the owner shares: an uploaded file or a link to an external page such as a digital product. |
| Target | What a visitor receives after unlocking: the target URL or the uploaded file. |
| Target URL | The link a visitor receives after unlocking a link resource. |
| Object storage | Storage for files addressed by key, accessed through an S3-compatible API. |
| Bucket | A container for objects in the object storage. |
| Object key | The path of an object inside a bucket. |
| Signed link | A URL that grants one operation on one object for a limited time. |
| Post link | The URL of the owner's X post about a resource. |
| Unlock | Submitting a valid post link and receiving the target. |
| Visitor ID | The random identifier stored in the visitor's cookie. |
| Volume | The mounted directory that survives container restarts. |

## 19. References

- Reference page: <https://bruce-stickstyle.pages.dev/>
- Design system: `docs/DESIGN.md`
- EasyPanel documentation, App Service: <https://github.com/easypanel-io/website/blob/main/docs/03-services/01-app.md>
- EasyPanel documentation, File Management: <https://github.com/easypanel-io/website/blob/main/docs/02-guides/01-file-management/index.md>
- Contabo documentation, Object Storage: <https://docs.contabo.com/docs/storage/object-storage>
- Contabo help, S3 compatibility and connection settings: <https://help.contabo.com/en/support/solutions/articles/103000411092-object-storage-s3-compatibility-protocols-and-connection-settings>
- Contabo help, sharing files publicly: <https://help.contabo.com/en/support/solutions/articles/103000282879-can-i-automatically-share-files-from-object-storage-publicly>
- Contabo help, pre-signed URLs: <https://help.contabo.com/en/support/solutions/articles/103000282873-how-do-i-create-a-pre-signed-url>
- Astro documentation, Node adapter: <https://docs.astro.build/en/guides/integrations-guide/node/>
- Astro documentation, Actions: <https://docs.astro.build/en/guides/actions/>
- Astro documentation, Sessions: <https://docs.astro.build/en/guides/sessions/>
- Astro documentation, Environment variables: <https://docs.astro.build/en/guides/environment-variables/>
- Astro documentation, Configuration reference (`security.checkOrigin`): <https://docs.astro.build/en/reference/configuration-reference/>
- Drizzle ORM documentation, SQLite: <https://orm.drizzle.team/docs/get-started-sqlite>
- X API pricing: <https://docs.x.com/x-api/getting-started/pricing>
- X platform manipulation policy: <https://help.x.com/en/rules-and-policies/platform-manipulation>
