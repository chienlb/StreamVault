# StreamVault Capture (browser extension)

Chrome / Edge Manifest V3 extension that detects direct media URLs on pages and sends them to the StreamVault desktop bridge.

## How it works

1. Keep **StreamVault desktop** running (bridge on `127.0.0.1:17832`).
2. Load this extension unpacked in Chrome/Edge.
3. Browse a page and play media — captured URLs appear in the popup.
4. Click **Send to StreamVault** to enqueue a download.

## Install (dev)

1. Open `chrome://extensions` (or `edge://extensions`).
2. Enable **Developer mode**.
3. **Load unpacked** → select this folder: `apps/extension`.

## Limits

- Captures `http(s)` media URLs from DOM + network (`mp4`, `webm`, `m3u8`, …).
- Does **not** bypass DRM / Widevine / encrypted streams.
- YouTube *watch page* URLs stay blocked by the desktop validator; CDN media URLs may appear when the player requests them.
- `blob:` / MSE-only players cannot be captured as a single file URL.

## Bridge API

- `GET  http://127.0.0.1:17832/health`
- `POST http://127.0.0.1:17832/api/downloads` `{ "url": "https://…/file.mp4" }`
