# Exercise the actual installer on a fresh GitHub-hosted Windows runner.
#requires -Version 7.4
[CmdletBinding()]
param(
    [Parameter(Mandatory)] [ValidateSet('x64', 'arm64')] [string] $Architecture,
    [Parameter(Mandatory)] [string] $Packages
)

$ErrorActionPreference = 'Stop'
if ($env:RUNNER_ENVIRONMENT -ne 'github-hosted') { throw 'Use a disposable GitHub-hosted runner for this test.' }
if ([Runtime.InteropServices.RuntimeInformation]::OSArchitecture.ToString() -ne $Architecture) {
    throw 'The OS must match the installer architecture'
}
$installers = @(Get-ChildItem -Path $Packages -Filter "Watt-a-Drive-Windows-$Architecture-Setup*.exe")
if ($installers.Count -ne 1) { throw 'Expected one Windows installer' }
$install = Join-Path $env:RUNNER_TEMP 'Installed Watt a Drive'
$log = Join-Path $env:RUNNER_TEMP 'install.log'
$options = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART')
$setup = Start-Process -Wait -PassThru $installers[0].FullName -ArgumentList ($options + ('/DIR="{0}"' -f $install) + ('/LOG="{0}"' -f $log))
if ($setup.ExitCode -ne 0) {
    Get-Content $log -Tail 40
    throw "Setup returned $($setup.ExitCode)"
}
$exe = Join-Path $install 'Watt a Drive.exe'
$app = $null
try {
    $env:WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = '--remote-debugging-port=9222'
    $env:WEBVIEW2_USER_DATA_FOLDER = Join-Path $env:RUNNER_TEMP 'test-profile'
    $app = Start-Process -PassThru -FilePath $exe
    node "$PSScriptRoot/../../frontend/scripts/windows-smoke.mjs"
    if ($LASTEXITCODE) {
        $app.Refresh()
        Write-Host "Process exited: $($app.HasExited), title: $($app.MainWindowTitle)"
        throw 'Windows dashboard smoke test failed'
    }
} finally {
    if ($app -and !$app.HasExited) {
        $null = $app.CloseMainWindow()
        if (!$app.WaitForExit(10000)) { $app.Kill($true) }
    }
    $uninstall = Start-Process -Wait -PassThru -FilePath (Join-Path $install 'unins000.exe') -ArgumentList $options
    if ($uninstall.ExitCode -or (Test-Path $exe)) { throw 'Uninstall failed' }
}
Write-Host "Verified installation, WebView2 and removal for $Architecture"
