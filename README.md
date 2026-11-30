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
- Site-page downloads via **yt-dlp** (YouTube, TikTok video, Vimeo, …) — auto-fetched on first use
- TikTok photo posts (`/photo/`) download every image in the post via **gallery-dl** — auto-fetched on first use and saved in a per-post folder
- Concurrent limit: Free = 2, Pro/Lifetime = configurable (default 8)
- Download history, progress, speed, ETA
- License activation against License API
- Browser extension bridge + Capture extension
- Desktop update checks with release notes and a platform-specific download link

## Account, payments, and desktop tools

- Register and sign in on the web to manage your profile, password, trial, license keys, and activated devices.
- Buy a one-year Pro license or a Lifetime license through Stripe Checkout. Each payment creates a separate one-device key. Pro expires after 365 days and does not automatically renew.
- Trial, Pro, and Lifetime can queue up to 100 URLs at once and schedule one-time downloads. The desktop app must be running to start a download. Overdue jobs start when the desktop app is open, the feature is licensed, and the queue has room.
- Import UTF-8 text files in **Batch or schedule**, with one URL per line. Blank lines and lines beginning with `#` are skipped. Review the imported URLs before queuing. The list is limited to 100 unique URLs.
- Set a per-download speed limit in desktop Settings. Use `0` for unlimited. The setting applies when a download starts or resumes. HTTP range workers share the same limit within each download.
- Convert a finished download from History to MP4, MKV, or MP3. StreamVault uses FFmpeg and saves a new file next to the original.

## Quick start

### Prerequisites

- Go 1.26+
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

API listens on `http://localhost:3100`. Use PostgreSQL for web accounts and payments. Memory mode is for development license activation only.

### Web accounts and Stripe Checkout

Run `npm ci` and `npm run dev` in `apps/web`. The web server forwards account requests to the License API at `http://localhost:3100` by default. Set `LICENSE_API_URL` on the web server for other deployments.

In the License API environment, set `WEB_APP_ORIGIN` to the public web origin and set `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRO_PRICE_ID`, and `STRIPE_LIFETIME_PRICE_ID`. Both Stripe Price IDs must be for one-time prices and should match your displayed plan prices. Configure the Stripe webhook endpoint at `POST /billing/stripe/webhook` to receive `checkout.session.completed`, `checkout.session.async_payment_succeeded`, and `charge.refunded`. A fully refunded purchase deactivates its license.

In production, run the web and API in production mode with HTTPS and set a unique `JWT_SECRET` of at least 32 characters. Apply rate limits on public registration, login, license activation, and checkout endpoints at the reverse proxy.

Run the account and billing integration test against a local test database from `apps/license-api`:

```powershell
$env:RUN_POSTGRES_INTEGRATION = "1"
$env:DATABASE_URL = "postgres://streamvault:streamvault@localhost:5432/streamvault_licenses"
npm run test:integration
```

The test uses signed webhook fixtures and makes no Stripe requests.

### Release automation and account recovery

See [release and Stripe verification setup](docs/RELEASE-SETUP.md) for CI, signed Windows distribution, password reset emails, and the Stripe sandbox smoke test.

### Desktop app

```bash
cd apps/desktop
wails dev
```

While the desktop app is open it also listens on `http://127.0.0.1:17832` for the browser extension.

Windows installers are available in [GitHub Releases](https://github.com/chienlb/StreamVault/releases). The web app can point to a public distribution URL through `NEXT_PUBLIC_WINDOWS_DOWNLOAD_URL` at build time. GitHub assets follow the repository’s access permissions.

### Browser extension

1. Start StreamVault desktop.
2. Chrome → `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension`.
3. Open a page with media, open the popup, **Send to StreamVault**.

To build the Windows desktop app with the StreamVault icon:

```powershell
.\scripts\build-windows.ps1
```

### Desktop updates

Set **Update manifest URL** in desktop Settings to the HTTPS address of your release manifest. Publish the installer before updating the manifest. Use a stable three-part version.

```json
{
  "version": "0.2.0",
  "notes": "Release notes shown in StreamVault.",
  "windowsUrl": "https://downloads.example.com/StreamVault-0.2.0.exe"
}
```

Set the installed version and default feed when building a Windows release. Pass `-Installer` with NSIS on `PATH` to build the Windows installer.

```powershell
cd apps/desktop
./scripts/build-windows.ps1 -Installer -Version 0.2.0 -UpdateManifestUrl https://downloads.example.com/update.json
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