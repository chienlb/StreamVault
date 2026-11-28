param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$Checksum,
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version,
    [switch]$RequireSignature
)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$Installer = (Resolve-Path $Installer).Path
$hash = (Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash.ToLowerInvariant()
if ((Get-Content -LiteralPath $Checksum -Raw).Trim() -ne "$hash  $([IO.Path]::GetFileName($Installer))") { throw 'Installer digest mismatch.' }
if ((Get-Item $Installer).VersionInfo.ProductVersion -ne $Version) { throw 'Installer version mismatch.' }
if ($RequireSignature -and (Get-AuthenticodeSignature -LiteralPath $Installer).Status -ne 'Valid') { throw 'Invalid Authenticode signature.' }
$install = Join-Path $env:ProgramFiles 'StreamVault\StreamVault'
if ((Test-Path $install) -or (Test-Path (Join-Path $env:APPDATA 'StreamVault'))) { throw 'StreamVault is already installed.' }
$registration = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*'
$fixture = $null
$process = $null
try {
    & (Join-Path $PSScriptRoot 'windows-webview-prerequisite.ps1') -Installer $Installer
    $app = Join-Path $install 'StreamVault.exe'
    if (!(Test-Path $app) -or !(Test-Path (Join-Path $install 'uninstall.exe'))) { throw 'Installed app or uninstaller is missing.' }
    if (!(Get-ItemProperty $registration | Where-Object DisplayName -eq 'StreamVault')) { throw 'Uninstall registration is missing.' }
    $fixture = Start-Process (Get-Command node).Source -ArgumentList ('"{0}"' -f (Join-Path $PSScriptRoot 'windows-release-smoke.mjs')) -PassThru -WindowStyle Hidden
    $process = Start-Process -FilePath $app -PassThru -WindowStyle Normal
    powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File (Join-Path $PSScriptRoot 'windows-release-native.ps1') -AppProcessId $process.Id -Version $Version
    if (!$process.WaitForExit(10000)) { throw 'StreamVault did not close normally.' }
} finally {
    if ($process -and !$process.HasExited) { Stop-Process -Id $process.Id -ErrorAction SilentlyContinue }
    if ($fixture -and !$fixture.HasExited) { Stop-Process -Id $fixture.Id -ErrorAction SilentlyContinue }
    $uninstaller = Join-Path $install 'uninstall.exe'
    if (Test-Path $uninstaller) {
        $uninstall = Start-Process $uninstaller -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden
        if ($uninstall.ExitCode -ne 0) { throw "Uninstaller exited with $($uninstall.ExitCode)." }
        $deadline = (Get-Date).AddSeconds(20)
        do {
            $entry = Get-ItemProperty $registration | Where-Object DisplayName -eq 'StreamVault'
            if (!(Test-Path $install) -and !$entry) { break }
            Start-Sleep -Milliseconds 500
        } while ((Get-Date) -lt $deadline)
        if ((Test-Path $install) -or $entry) { throw 'Installed files or uninstall registration still present.' }
        Write-Host 'Uninstall verified.'
    }
}
