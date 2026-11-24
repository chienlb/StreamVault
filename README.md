# StreamVault — Commercial Video Downloader

Desktop download manager (Windows-first) with Freemium licensing. Videos download **directly to the customer's machine** — your servers never proxy video bytes.

## Architecture

| App | Stack | Role |
|-----|-------|------|
| `apps/desktop` | Wails v2 + Go + React + SQLite | Download engine, UI, local license cache |
| `apps/license-api` | NestJS + PostgreSQL | Activate / validate / deactivate license keys |
| `apps/web` | Next.js + Framer Motion | Marketing / SaaS landing (Jitter-inspired) |
| `apps/extension` | Chrome/Edge MV3 | Capture media URLs → desktop bridge |
| `packages/shared` | TypeScript types + JSON schema | Entitlement & API contracts |

## Phase 1 scope

- Direct HTTP(S) URL downloads with pause / resume (Range)
- Site-page downloads via **yt-dlp** (YouTube, TikTok, Vimeo, …) — auto-fetched on first use
- Concurrent limit: Free = 2, Pro/Lifetime = configurable (default 8)
- Download history, progress, speed, ETA
- License activation against License API
- Browser extension bridge + Capture extension
- App update check stub

**Not in Phase 1:** storefront/payment, FFmpeg convert UI, batch/schedule UI (Pro gates reserved). DRM sites stay blocked.

## Quick start

### Prerequisites

- Go 1.22+
- Node.js 20+
- [Wails CLI](https://wails.io) (`go install github.com/wailsapp/wails/v2/cmd/wails@latest`)
- PostgreSQL 16 (or `docker compose up -d` in repo root)

### License API

```bash
cd apps/license-api
cp .env.example .env
npm install
npm run seed
npm run start:dev
```

API listens on `http://localhost:3100`.

### Desktop app

```bash
cd apps/desktop
wails dev
```

While the desktop app is open it also listens on `http://127.0.0.1:17832` for the browser extension.

### Browser extension

1. Start StreamVault desktop.
2. Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension`.
3. Open a page with media, open the popup, **Send to StreamVault**.

Or build:

```bash
cd apps/desktop
wails build
```

### Dev license keys (after seed)

| Key | Tier |
|-----|------|
| `SV-FREE-DEV-0001` | free |
| `SV-TRIAL-DEV-0001` | trial (7 days, Pro features) |
| `SV-PRO-DEV-0001` | pro |
| `SV-LIFE-DEV-0001` | lifetime |

## Legal

See [docs/LEGAL.md](docs/LEGAL.md). Only download content you have the right to use.

## License

Proprietary — All rights reserved.