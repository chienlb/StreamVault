param([Parameter(Mandatory)][int]$AppProcessId, [Parameter(Mandatory)][string]$Version)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$app = Get-Process -Id $AppProcessId
function Wait-For($Label, [scriptblock]$Check) {
    $deadline = (Get-Date).AddSeconds(35)
    do {
        $value = & $Check
        if ($value) { return $value }
        Start-Sleep -Milliseconds 400
    } while ((Get-Date) -lt $deadline)
    throw "Timed out waiting for $Label"
}
$window = Wait-For 'StreamVault window' {
    $app.Refresh()
    if ($app.HasExited) { throw "StreamVault exited with $($app.ExitCode)" }
    if ($app.MainWindowHandle -ne 0 -and $app.MainWindowTitle -eq 'StreamVault') {
        [System.Windows.Automation.AutomationElement]::FromHandle($app.MainWindowHandle)
    }
}
function Find-Control($Type, $Name) {
    $typeCondition = [System.Windows.Automation.PropertyCondition]::new(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty, $Type
    )
    if ($Name) {
        $nameCondition = [System.Windows.Automation.PropertyCondition]::new(
            [System.Windows.Automation.AutomationElement]::NameProperty, $Name
        )
        $condition = [System.Windows.Automation.AndCondition]::new($typeCondition, $nameCondition)
    } else { $condition = $typeCondition }
    $window.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $condition)
}
$launcher = New-Object -ComObject WScript.Shell
[void]$launcher.AppActivate($AppProcessId)
$edit = Wait-For 'download URL control' { Find-Control ([System.Windows.Automation.ControlType]::Edit) '' }
$health = Wait-For 'app bridge' {
    try { Invoke-RestMethod 'http://127.0.0.1:17832/health' -TimeoutSec 2 } catch { $null }
}
if ($health.version -ne $Version) { throw "Wrong running app version: $($health.version)" }
Write-Host "Installed application window and URL field are accessible, version $($health.version)"
$edit.SetFocus()
[System.Windows.Forms.SendKeys]::SendWait('http://127.0.0.1:19480/windows-release-test.txt')
$button = Wait-For 'enabled Add download button' {
    $element = Find-Control ([System.Windows.Automation.ControlType]::Button) 'Add download'
    if ($element -and $element.Current.IsEnabled) { $element }
}
$invoke = $button.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern)
$invoke.Invoke()
$path = Join-Path $env:USERPROFILE 'Downloads\StreamVault\windows-release-test.txt'
$expected = "StreamVault Windows installer verification`r`n"
Wait-For 'completed test file' {
    if (Test-Path $path) {
        try { [IO.File]::ReadAllText($path) -ceq $expected } catch { $false }
    }
} | Out-Null
Write-Host 'Downloaded fixture via the installed UI and verified exact contents'
if (-not $app.CloseMainWindow()) { throw 'Could not close the StreamVault window' }
