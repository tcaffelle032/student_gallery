# Student Code.org Gallery

A mobile-friendly web gallery for showcasing student projects built on **Code.org** (App Lab, Game Lab, Sprite Lab, Play Lab, Artist, Dance Party, Poetry, and Web Lab). The application is packaged as a stateless Docker container backed by an Express server that fetches, normalizes, caches, and serves project data from a published Google Sheet CSV—with automatic fallback to a local CSV file.

## Table of Contents

- [Architecture Overview](#architecture-overview)
- [Repository Layout](#repository-layout)
- [Prerequisites](#prerequisites)
- [Quick Start (Local Docker)](#quick-start-local-docker)
- [Running Without Docker (Node.js)](#running-without-docker-nodejs)
- [Google Sheets Setup & Moderation Workflow](#google-sheets-setup--moderation-workflow)
- [Configuration Reference](#configuration-reference)
- [Updating & Adjusting the Gallery](#updating--adjusting-the-gallery)
  - [Adding, Editing, or Hiding Projects](#adding-editing-or-hiding-projects)
  - [Forcing an Immediate Cache Refresh](#forcing-an-immediate-cache-refresh)
  - [Customizing Lab Embed Dimensions & Detection](#customizing-lab-embed-dimensions--detection)
  - [Customizing Branding, Colors, & Layout](#customizing-branding-colors--layout)
  - [Swapping Data Sources (Local CSV or Custom Endpoint)](#swapping-data-sources-local-csv-or-custom-endpoint)
- [Hosting & Deployment Guides](#hosting--deployment-guides)
  - [Prebuilt Container Image (Portability First)](#prebuilt-container-image-portability-first)
  - [Render (Managed Docker)](#render-managed-docker)
  - [Google Cloud Run (Serverless Container)](#google-cloud-run-serverless-container)
  - [Fly.io (Edge Machines)](#flyio-edge-machines)
  - [GitHub Pages (Static Client-Side Adaptation)](#github-pages-static-client-side-adaptation)
- [API & Health Endpoints](#api--health-endpoints)
- [Privacy, Security, & Classroom Notes](#privacy-security--classroom-notes)
- [Troubleshooting](#troubleshooting)

---

## Architecture Overview

1. **Server-side ingestion (`server.js`):** Fetches CSV data from `SHEET_CSV_URL` (or falls back to `LOCAL_CSV_PATH`), parses rows with `csv-parse`, filters by `approved`, normalizes Code.org share/view/edit URLs into `/embed` URLs, strips unapproved/private columns, sorts `featured` projects first, and caches results in memory for `CACHE_TTL_SECONDS`.
2. **Stale-while-error resilience:** If a refresh from Google Sheets fails after an initial successful load, the server continues serving the last cached dataset rather than taking the gallery down.
3. **Mobile-first UI (`public/`):** Renders searchable, filterable cards and opens projects inside a native `<dialog>` modal. Fixed-aspect Code.org embeds (such as App Lab `392x620` and Game Lab `440x620`) are dynamically scaled to fit narrow viewports and reset to `about:blank` on close so audio and game loops stop immediately.

---

## Repository Layout

```text
codeorg-gallery/
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── package.json
├── server.js
├── README.md
├── data/
│   └── projects.csv        # Seed / offline fallback dataset
└── public/
    ├── index.html
    ├── styles.css
    └── app.js
```

---

## Prerequisites

- **Docker Engine + Docker Compose v2** (recommended for local testing and parity with container hosts)
- **Node.js 22+** (only if running `server.js` directly without Docker)
- **Google Account** (only if sourcing live rows from Google Sheets)

---

## Quick Start (Local Docker)

1. Copy the environment template:

   ```bash
   cp .env.example .env
   ```

2. Leave `SHEET_CSV_URL` empty on your first run to verify the stack against `data/projects.csv`, then build and start:

   ```bash
   docker compose up --build
   ```

3. Open `http://localhost:3000` in a desktop or mobile browser (or use browser device emulation to verify iframe scaling).

4. Stop the container when finished:

   ```bash
   docker compose down
   ```

---

## Running Without Docker (Node.js)

```bash
npm ci --omit=dev
PORT=3000 SITE_TITLE="CS Showcase" node server.js
```

---

## Google Sheets Setup & Moderation Workflow

### 1. Create the Sheet & Headers

Create a Google Sheet with a tab named `Projects` and row 1 headers:

```text
title,student,class,lab,url,description,thumbnail,featured,approved
```

- **`url`:** Accepts Code.org share, view, edit, or embed links (`studio.code.org/projects/...`), Web Lab URLs (`codeprojects.org/...`), or safe HTTPS URLs.
- **`lab`:** Optional. If blank, `server.js` infers the lab from the URL path.
- **`thumbnail`:** Optional HTTPS image URL. If blank, the card renders a styled lab banner.
- **`featured`:** `TRUE` / `yes` / `1` pins the card to the top of the gallery.
- **`approved`:** Required if the column is present; only true rows are exposed via `/api/projects`.

### 2. Publish as Read-Only CSV

Choose one option:

- **Publish to Web (preferred):** In Google Sheets, go to **File -> Share -> Publish to web**, select the `Projects` tab and **Comma-separated values (.csv)**, click **Publish**, and copy the CSV URL.
- **Direct export URL:** Share the sheet as *Anyone with the link can view* and use:

  ```text
  https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/gviz/tq?tqx=out:csv&sheet=Projects
  ```

### 3. Optional Student Submission via Google Form

1. Attach a Google Form to collect project title, display name (e.g., first name + last initial), class period, Code.org URL, and description.
2. Keep raw form responses (and any email/timestamp columns) on the responses tab.
3. Add a `Projects` tab using `=FILTER(...)` or `=QUERY(...)` to project only safe display columns plus an `approved` column you toggle to `TRUE`.

---

## Configuration Reference

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `PORT` | No | `3000` | Port Express listens on inside the container. |
| `SHEET_CSV_URL` | No | `""` | Published Google Sheets CSV URL. When empty, `LOCAL_CSV_PATH` is used. |
| `LOCAL_CSV_PATH` | No | `./data/projects.csv` | Path to local CSV fallback file. |
| `CACHE_TTL_SECONDS` | No | `60` | Cache lifetime (in seconds) before re-fetching the CSV source. |
| `SITE_TITLE` | No | `Student Code.org Gallery` | Page `<title>` and main `<h1>` heading. |
| `SITE_SUBTITLE` | No | `Interactive apps, games, and websites built by students` | Header subheading. |
| `ADMIN_TOKEN` | No | `""` | Shared secret required in `x-admin-token` for `POST /api/refresh`. |

---

## Updating & Adjusting the Gallery

### Adding, Editing, or Hiding Projects

- **Live Google Sheet:** Edit rows or flip `approved` to `FALSE`. Changes appear automatically after `CACHE_TTL_SECONDS`, or immediately after calling `POST /api/refresh`.
- **Local / offline CSV:** Edit `data/projects.csv` or bind-mount a custom file in `docker-compose.yml`:

  ```yaml
  volumes:
    - ./my-projects.csv:/app/data/projects.csv:ro
  ```

### Forcing an Immediate Cache Refresh

```bash
curl -X POST \
  -H "x-admin-token: $ADMIN_TOKEN" \
  http://localhost:3000/api/refresh
```

### Customizing Lab Embed Dimensions & Detection

Edit `LAB_SPECS` in `server.js`:

- Set `responsive: true` for full-width embeds (such as Web Lab).
- Set `responsive: false` with native `width` and `height` for fixed-canvas labs so `public/app.js` scales them proportionally on mobile screens.

### Customizing Branding, Colors, & Layout

- **Colors & dark/light themes:** Update CSS custom properties (`--accent`, `--accent-dark`, `--bg`, `--surface`, `--badge-bg`) inside `:root` and `@media (prefers-color-scheme: dark)` in `public/styles.css`.
- **Filters & card fields:** Adjust filter dropdowns in `public/index.html` and rendering logic in `public/app.js`. Note that `public/app.js` builds DOM nodes via `textContent` and `createElement` rather than raw HTML interpolation.

### Swapping Data Sources (Local CSV or Custom Endpoint)

Any HTTP(S) endpoint returning CSV with compatible column headers works in `SHEET_CSV_URL` (for example, a build artifact, static CSV export, or teacher-managed proxy). To switch to a database later, replace `fetchCsvText()` and `loadProjects()` in `server.js` while keeping the `/api/projects` JSON contract unchanged.

---

## Hosting & Deployment Guides

### Prebuilt Container Image (Portability First)

If you don't yet know whether a future host allows Git access or outbound builds, publish an immutable image to a registry:

```bash
docker build -t ghcr.io/YOUR_ORG/codeorg-gallery:1.0.0 .
docker push ghcr.io/YOUR_ORG/codeorg-gallery:1.0.0
```

### Render (Managed Docker)

1. Push the repository to GitHub.
2. Create a **New Web Service** in Render, connect the repository, and select **Docker**.
3. Configure environment variables (`SHEET_CSV_URL`, `SITE_TITLE`, `SITE_SUBTITLE`, `CACHE_TTL_SECONDS`, `ADMIN_TOKEN`).
4. Deploy and confirm `https://<service>.onrender.com/healthz`.

### Google Cloud Run (Serverless Container)

```bash
gcloud auth login
gcloud config set project YOUR_GCP_PROJECT_ID

gcloud run deploy codeorg-gallery \
  --source . \
  --region us-east1 \
  --allow-unauthenticated \
  --port 3000 \
  --set-env-vars "SITE_TITLE=Student Code.org Gallery,CACHE_TTL_SECONDS=60,SHEET_CSV_URL=YOUR_PUBLISHED_CSV_URL"
```

### Fly.io (Edge Machines)

```bash
fly auth login
fly launch --no-deploy --copy-config --name codeorg-gallery
fly secrets set SHEET_CSV_URL="YOUR_PUBLISHED_CSV_URL" ADMIN_TOKEN="your-secret-token"
fly deploy
```

### GitHub Pages (Static Client-Side Adaptation)

GitHub Pages hosts static assets only—it cannot execute `Dockerfile` or `server.js`. To use it:

1. Convert `/api/config` and `/api/projects` calls in `public/app.js` to read a static config object and fetch the published Google Sheet CSV directly in the browser (using a client-side CSV parser).
2. Keep asset paths relative (`./styles.css`, `./app.js`) so project subpaths (`/repo-name/`) resolve properly.
3. Enable GitHub Pages in **Settings -> Pages**.
4. **Tradeoff:** You lose server-side column filtering, in-memory caching, and `ADMIN_TOKEN`-protected refresh endpoints; anything in the published CSV is visible in browser network responses.

---

## API & Health Endpoints

- `GET /healthz` — Returns `{ "ok": true, "cachedCount": <number>, "source": "google-sheets" | "local-csv" | "none" }`.
- `GET /api/config` — Returns `{ "title": "...", "subtitle": "..." }`.
- `GET /api/projects` — Returns `{ "projects": [...], "updatedAt": "...", "source": "..." }`.
- `POST /api/refresh` — Forces a CSV reload; returns `401` if `ADMIN_TOKEN` is configured and the `x-admin-token` header does not match.

---

## Privacy, Security, & Classroom Notes

- **Student PII:** Never include student emails, personal IDs, or full names in a published CSV if your district/school policy prohibits it.
- **URL validation:** `normalizeCodeOrgUrl()` rejects non-HTTP(S) schemes (such as `javascript:`), and `thumbnail` only accepts `http:`/`https:` URLs.
- **Admin endpoint:** Set a strong `ADMIN_TOKEN` in production or block `/api/refresh` at your reverse proxy if you do not need webhook refreshes.

---

## Troubleshooting

- **Empty gallery (`0` projects):** Confirm row 1 headers match expected names, verify at least one row has `approved` set to `TRUE` (if an `approved` column exists), and ensure `url` is a valid HTTP(S) link.
- **Google Sheet fetch errors (`502` on first load):** Confirm the sheet is actually published to CSV (not an HTML login/permissions page) and check container egress/DNS rules.
- **Iframe blocked or blank:** Some Code.org projects or external sites disallow framing or require being opened via the **Open on Code.org** button in the modal header.
- **Mobile horizontal overflow:** Verify `public/app.js` is loaded as a module without console errors so `scaleIframeToFit()` runs on `showModal()` and `resize`.