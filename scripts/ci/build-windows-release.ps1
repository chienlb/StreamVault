param(
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [Parameter(Mandatory)][string]$OutputDir,
    [ValidatePattern('^[\w.-]+/[\w.-]+$')][string]$DistributionRepo,
    [switch]$RequireSignature
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
$OutputDir = (Resolve-Path $OutputDir).Path
Set-Location (Join-Path $PSScriptRoot '../../apps/desktop')
if ((Get-Content wails.json -Raw | ConvertFrom-Json).info.productVersion -ne $Version) { throw 'Version must match wails.json.' }
$buildDir = Join-Path (Get-Location) 'build'
New-Item -ItemType Directory -Path $buildDir -Force | Out-Null
Copy-Item -LiteralPath (Join-Path (Get-Location) 'appicon.png') -Destination (Join-Path $buildDir 'appicon.png') -Force
$windowsIcon = Join-Path $buildDir 'windows\icon.ico'
if (Test-Path -LiteralPath $windowsIcon) { Remove-Item -LiteralPath $windowsIcon -Force }
$wails = go list -m -f '{{.Version}}' github.com/wailsapp/wails/v2
$flags = "-X github.com/streamvault/desktop/internal/update.AppVersion=$Version"
if ($DistributionRepo) {
    $flags += " -X github.com/streamvault/desktop/internal/update.DefaultManifestURL=https://github.com/$DistributionRepo/releases/latest/download/update.json"
}
Get-Command makensis -ErrorAction Stop | Out-Null
go run "github.com/wailsapp/wails/v2/cmd/wails@$wails" build -platform windows/amd64 -nsis -ldflags $flags
$filename = "StreamVault-$Version-Windows-x64-Setup.exe"
$installer = Join-Path $OutputDir $filename
Copy-Item -LiteralPath 'build/bin/StreamVault-amd64-installer.exe' -Destination $installer
if ((Get-Item $installer).VersionInfo.ProductVersion -ne $Version) { throw 'Installer version mismatch.' }
if ($RequireSignature) {
    if (!$env:WINDOWS_SIGNING_PFX_BASE64 -or !$env:WINDOWS_SIGNING_PFX_PASSWORD -or !$env:WINDOWS_SIGNING_TIMESTAMP_URL) {
        throw 'Configure signing credentials and the timestamp URL in the Windows release environment.'
    }
    $timestamp = [uri]$env:WINDOWS_SIGNING_TIMESTAMP_URL
    if ($timestamp.Scheme -notin @('http','https')) { throw 'Invalid timestamp URL.' }
    $sdk = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits\10\bin'
    $tool = Get-ChildItem -Path (Join-Path $sdk '*\x64\signtool.exe') -File |
        Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
    if (!$tool) { throw 'Windows SDK SignTool was not found.' }
    $pfx = Join-Path $env:RUNNER_TEMP ("streamvault-" + [guid]::NewGuid() + ".pfx")
    $cert = $null
    try {
        [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:WINDOWS_SIGNING_PFX_BASE64))
        $password = ConvertTo-SecureString $env:WINDOWS_SIGNING_PFX_PASSWORD -AsPlainText -Force
        $cert = Import-PfxCertificate -FilePath $pfx -CertStoreLocation 'Cert:\CurrentUser\My' -Password $password |
            Where-Object HasPrivateKey | Select-Object -First 1
        if (!$cert) { throw 'No private key in the signing bundle.' }
        & $tool.FullName sign /sha1 $cert.Thumbprint /fd SHA256 /tr $timestamp.AbsoluteUri /td SHA256 $installer
        & $tool.FullName verify /pa /v $installer
    } finally {
        if ($cert) { Remove-Item -LiteralPath ('Cert:\CurrentUser\My\' + $cert.Thumbprint) -ErrorAction SilentlyContinue }
        if (Test-Path -LiteralPath $pfx) { Remove-Item -LiteralPath $pfx -ErrorAction SilentlyContinue }
    }
}
$hash = (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash.ToLowerInvariant()
[IO.File]::WriteAllText((Join-Path $OutputDir "StreamVault-$Version-SHA256SUMS.txt"), "$hash  $filename`n")
if ($DistributionRepo) {
    @{
        version = $Version
        releasedAt = (Get-Date).ToUniversalTime().ToString('o')
        windowsUrl = "https://github.com/$DistributionRepo/releases/download/v$Version/$filename"
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $OutputDir 'update.json') -Encoding utf8
}
