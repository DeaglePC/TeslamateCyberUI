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
    # The hosted runner is elevated. WebView2 150+ ignores debugger environment
    # variables on elevated hosts, so launch only the installed app as a basic user.
    $launcher = Join-Path $env:RUNNER_TEMP 'test-watt.cmd'
    $diagnostics = Join-Path $env:RUNNER_TEMP 'dashboard-errors.log'
    @"
@echo off
whoami /groups | findstr S-1-16- > "$diagnostics"
set "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9222"
set "WEBVIEW2_USER_DATA_FOLDER=$env:RUNNER_TEMP\test-profile"
"$exe" 2>> "$diagnostics"
"@ | Set-Content -LiteralPath $launcher -Encoding ascii
    runas.exe /trustlevel:0x20000 "cmd.exe /d /c $launcher"
    if ($LASTEXITCODE) { throw 'Could not launch the installed application as a standard user' }
    for ($i = 0; $i -lt 80 -and !$app; $i++) {
        Start-Sleep -Milliseconds 250
        $app = Get-Process 'Watt a Drive' -ErrorAction SilentlyContinue | Where-Object Path -eq $exe
    }
    Get-Content $diagnostics -ErrorAction SilentlyContinue
    if (!$app) { throw 'The installed Windows application did not start' }
    node "$PSScriptRoot/../../frontend/scripts/windows-smoke.mjs"
    if ($LASTEXITCODE) {
        $app.Refresh()
        Write-Host "Process exited: $($app.HasExited), title: $($app.MainWindowTitle)"
        Get-Content $diagnostics -Tail 30
        Get-Process msedgewebview2 -ErrorAction SilentlyContinue | Format-Table Id, ProcessName, FileVersion | Out-Host
        Get-ChildItem -LiteralPath "$env:RUNNER_TEMP/test-profile" -ErrorAction SilentlyContinue | Format-Table Name | Out-Host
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
