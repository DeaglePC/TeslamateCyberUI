#requires -Version 7.4
[CmdletBinding()]
param(
    [ValidateSet('x64', 'arm64')] [string] $Architecture = 'x64',
    [string] $OutputDirectory = "$PSScriptRoot/build/packages"
)

$ErrorActionPreference = 'Stop'
$publish = Join-Path $PSScriptRoot "build/win-$Architecture"
$app = Join-Path $publish 'Watt a Drive.exe'
$version = [Diagnostics.FileVersionInfo]::GetVersionInfo($app).FileVersionRaw.ToString(3)
$compiler = (Get-Command ISCC.exe -ErrorAction SilentlyContinue).Source
if (!$compiler) { $compiler = Join-Path ([Environment]::GetFolderPath('ProgramFilesX86')) 'Inno Setup 6/ISCC.exe' }
if (!(Test-Path -LiteralPath $compiler)) { throw 'Install Inno Setup 6.3 or newer and add ISCC.exe to PATH.' }

function Set-VerifiedSignature([string] $Path, [Security.Cryptography.X509Certificates.X509Certificate2] $Certificate) {
    $null = Set-AuthenticodeSignature -LiteralPath $Path -Certificate $Certificate -HashAlgorithm SHA256 -TimestampServer 'http://timestamp.digicert.com'
    $signature = Get-AuthenticodeSignature -LiteralPath $Path
    if ($signature.Status -ne 'Valid' -or $signature.SignerCertificate.Thumbprint -ne $Certificate.Thumbprint -or !$signature.TimeStamperCertificate) {
        throw "Authenticode verification failed for $Path"
    }
}

$certificate = $null
try {
    if ($env:WINDOWS_PFX_BASE64 -or $env:WINDOWS_PFX_PASSWORD) {
        if (!$env:WINDOWS_PFX_BASE64 -or !$env:WINDOWS_PFX_PASSWORD) { throw 'Incomplete Windows signing configuration' }
        $certificate = [Security.Cryptography.X509Certificates.X509Certificate2]::new(
            [Convert]::FromBase64String($env:WINDOWS_PFX_BASE64), $env:WINDOWS_PFX_PASSWORD,
            [Security.Cryptography.X509Certificates.X509KeyStorageFlags]::UserKeySet)
        $env:WINDOWS_PFX_BASE64 = $env:WINDOWS_PFX_PASSWORD = $null
        Set-VerifiedSignature $app $certificate
    }
    # Bundle the Microsoft bootstrapper, not a full copy of Edge. Setup runs it only if needed.
    $bootstrapper = Join-Path $PSScriptRoot 'build/MicrosoftEdgeWebview2Setup.exe'
    Invoke-WebRequest -Uri 'https://go.microsoft.com/fwlink/p/?LinkId=2124703' -OutFile $bootstrapper -MaximumRetryCount 3
    $sig = Get-AuthenticodeSignature -LiteralPath $bootstrapper
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch '(^|,\s*)CN=Microsoft Corporation(,|$)') {
        throw 'Cannot verify the Microsoft WebView2 bootstrapper'
    }

    $name = "Watt-a-Drive-Windows-$Architecture-Setup"
    if (!$certificate) {
        $name += '-unsigned'
        Write-Host 'Windows code signing is not configured. The installer will be marked unsigned.'
    }
    $destination = (New-Item -ItemType Directory -Force -Path $OutputDirectory).FullName
    $installer = Join-Path $destination "$name.exe"
    & $compiler /Qp "/DArch=$Architecture" "/DAppVersion=$version" "/O$destination" "/F$name" "$PSScriptRoot/installer.iss"
    if ($LASTEXITCODE -or !(Test-Path -LiteralPath $installer)) { throw 'Inno Setup failed' }
    if ($certificate) { Set-VerifiedSignature $installer $certificate }
    Get-FileHash -Algorithm SHA256 -LiteralPath $installer | Format-List
} finally {
    if ($certificate) { $certificate.Dispose() }
}
