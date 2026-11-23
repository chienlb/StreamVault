# Builds StreamVault for Windows via Wails.
# Prerequisites: Go, Node.js, Wails CLI, WebView2 runtime.

$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)

Write-Host "==> Installing frontend deps"
Set-Location frontend
npm install
npm run build
Set-Location ..

Write-Host "==> wails build (windows/amd64)"
wails build -platform windows/amd64 -clean

Write-Host "Output: $(Join-Path (Get-Location) 'build\bin\StreamVault.exe')"