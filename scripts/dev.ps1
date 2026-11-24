# StreamVault local stack (Windows)
# Usage:  pwsh -File scripts/dev.ps1
# Flags:  -NoDesktop   skip wails
#         -NoDb        skip docker postgres

param(
  [switch]$NoDesktop,
  [switch]$NoDb
)

$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

if (-not $NoDb) {
  Write-Host "==> Postgres (docker compose)" -ForegroundColor Cyan
  docker compose up -d
}

if ($NoDesktop) {
  Write-Host "==> npm run dev (api + web)" -ForegroundColor Cyan
  npm run dev
} else {
  Write-Host "==> npm run dev:all (api + web + desktop)" -ForegroundColor Cyan
  npm run dev:all
}
