param([Parameter(Mandatory)][string]$Installer)
$ErrorActionPreference = 'Stop'
if ($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_ENVIRONMENT -ne 'github-hosted') {
    throw 'This test is only for a disposable GitHub-hosted Windows machine.'
}
$clientId = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$machineKey = "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$clientId"
$userKey = "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$clientId"
$machineRoot = Join-Path ${env:ProgramFiles(x86)} 'Microsoft\EdgeWebView\Application'
$userRoot = Join-Path $env:LOCALAPPDATA 'Microsoft\EdgeWebView\Application'
function Get-RuntimeVersion($Key) {
    $value = Get-ItemPropertyValue -LiteralPath $Key -Name pv -ErrorAction SilentlyContinue
    $version = $null
    if ([version]::TryParse($value, [ref]$version) -and $version -gt [version]'0.0.0.0') { $version }
}
function Get-RuntimeBinary($Root) {
    Get-ChildItem -Path (Join-Path $Root '*\msedgewebview2.exe') -File -ErrorAction SilentlyContinue
}
function Remove-RunnerRuntime($Root, $Key, $Scope) {
    $version = Get-RuntimeVersion $Key
    if (-not $version -and -not (Get-RuntimeBinary $Root)) { return }
    $setup = Get-ChildItem -Path (Join-Path $Root '*\Installer\setup.exe') -File |
        Sort-Object { [version]$_.Directory.Parent.Name } -Descending | Select-Object -First 1
    if (-not $setup) { throw "Missing runtime uninstaller for $Root" }
    Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Stop-Process -ErrorAction SilentlyContinue
    $arguments = @('--uninstall', '--msedgewebview', $Scope, '--force-uninstall', '--verbose-logging') | Where-Object { $_ }
    $task = Start-Process -FilePath $setup.FullName -ArgumentList $arguments -Wait -PassThru -WindowStyle Hidden
    Write-Host "Removed runner runtime $version ($Scope), exit $($task.ExitCode)"
}
Remove-RunnerRuntime $userRoot $userKey $null
Remove-RunnerRuntime $machineRoot $machineKey '--system-level'
$deadline = (Get-Date).AddSeconds(40)
do {
    $present = (Get-RuntimeVersion $machineKey) -or (Get-RuntimeVersion $userKey) -or
        (Get-RuntimeBinary $machineRoot) -or (Get-RuntimeBinary $userRoot)
    if (-not $present) { break }
    Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)
if ($present) {
    Get-RuntimeBinary $machineRoot | Select-Object -ExpandProperty FullName
    Get-RuntimeBinary $userRoot | Select-Object -ExpandProperty FullName
    throw 'Cannot establish a Windows baseline without WebView2.'
}
Write-Host 'Before installation: no Evergreen WebView2 registration or executable in machine or user scope.'
$eventName = 'StreamVaultWebViewBootstrapStarted'
Register-CimIndicationEvent -Namespace root/cimv2 -Query "SELECT * FROM Win32_ProcessStartTrace WHERE ProcessName = 'MicrosoftEdgeWebview2Setup.exe'" -SourceIdentifier $eventName | Out-Null
try {
    $setup = Start-Process -FilePath $Installer -ArgumentList '/S' -Wait -PassThru -WindowStyle Hidden
    $event = Wait-Event -SourceIdentifier $eventName -Timeout 5
    if ($event) {
        $bootstrap = $event.SourceEventArgs.NewEvent
        Write-Host "WebView2 bootstrapper PID $($bootstrap.ProcessID), parent $($bootstrap.ParentProcessID), StreamVault setup PID $($setup.Id)"
    } else {
        Write-Host 'WebView2 bootstrapper process was not observed.'
    }
    $version = Get-RuntimeVersion $machineKey
    $binary = Get-RuntimeBinary $machineRoot | Where-Object { $version -and $_.Directory.Name -eq $version.ToString() } | Select-Object -First 1
    if ($setup.ExitCode -ne 0 -or -not $version -or -not $binary) {
        Write-Host "StreamVault exit: $($setup.ExitCode); machine WebView2 version: $version"
        foreach ($candidate in @('C:\Windows\Temp\msedge_installer.log', (Join-Path $env:TEMP 'msedge_installer.log'), (Join-Path ${env:ProgramData} 'Microsoft\EdgeUpdate\Log\MicrosoftEdgeUpdate.log'))) {
            if (Test-Path $candidate) { Write-Host $candidate; Get-Content -LiteralPath $candidate -Tail 30 }
        }
        throw 'The installer did not leave a usable machine WebView2 Runtime.'
    }
    if (-not $event -or $bootstrap.ParentProcessID -ne $setup.Id) {
        throw 'Could not attribute the WebView2 bootstrapper process to StreamVault Setup.'
    }
    Write-Host "After installation: Evergreen WebView2 $version is registered, and $($binary.FullName) exists."
} finally {
    Unregister-Event -SourceIdentifier $eventName -ErrorAction SilentlyContinue
    Remove-Event -SourceIdentifier $eventName -ErrorAction SilentlyContinue
}
