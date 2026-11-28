# Builds StreamVault for Windows via Wails.
# Prerequisites: Go, Node.js, Wails CLI, WebView2 runtime.

param(
    [ValidatePattern('^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$')]
    [string]$Version = '0.1.1',

    [ValidatePattern('^https://[^\s"''@]+$')]
    [string]$UpdateManifestUrl,

    [switch]$Installer
)

$ErrorActionPreference = "Stop"
$PSNativeCommandUseErrorActionPreference = $true
Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host "==> Installing frontend deps"
Set-Location frontend
npm ci
npm run build
Set-Location ..

Write-Host "==> wails build (windows/amd64)"
$linkerFlags = "-X github.com/streamvault/desktop/internal/update.AppVersion=$Version"
if ($UpdateManifestUrl) {
    $linkerFlags += " -X github.com/streamvault/desktop/internal/update.DefaultManifestURL=$UpdateManifestUrl"
}
if ($Installer) {
    Get-Command makensis -ErrorAction Stop | Out-Null
    wails build -platform windows/amd64 -clean -nsis -ldflags $linkerFlags
} else {
    wails build -platform windows/amd64 -clean -ldflags $linkerFlags
}

Write-Host "Output directory: $(Join-Path (Get-Location) 'build\bin')"