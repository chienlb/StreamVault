# Legal & compliance notes

## Intended use

StreamVault is a **download manager** for HTTP(S) resources the end user is authorized to retrieve. It does not:

- Circumvent DRM or technical protection measures
- Bypass site authentication or paywalls
- Bundle site-specific scrapers for platforms that prohibit downloading

Marketing and in-app copy must not promise “download from YouTube / Netflix / …” or similar unauthorized use cases.

## Third-party content

Users are solely responsible for ensuring they have the right to download and store content. The software vendor does not host, cache, or retransmit video payloads.

## FFmpeg (future Pro convert)

If/when FFmpeg is bundled:

- Prefer an **LGPL** shared-library build and dynamic linking
- Ship `NOTICE` / license texts required by FFmpeg and dependent libraries
- Do not enable GPL-only components unless the product distribution terms allow it

Until convert ships, the desktop app does not redistribute FFmpeg.

## yt-dlp

The desktop app may download the **yt-dlp** binary (Unlicense) into the user data
`tools/` folder on first site-page download, or use a system `yt-dlp` on PATH.

yt-dlp extracts publicly reachable media streams for many sites. It does **not**
bypass DRM (Netflix, Disney+, etc. remain blocked). Users remain responsible for
complying with site terms and copyright law in their jurisdiction.

Merging some formats may require a local **FFmpeg** install.

## Telemetry & license

License activation sends a device fingerprint and key to the License API. No video URLs or file contents are uploaded for licensing.