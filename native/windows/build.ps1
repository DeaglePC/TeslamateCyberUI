#requires -Version 7.0
[CmdletBinding()]
param(
    [ValidateSet('x64', 'arm64')] [string] $Architecture = 'x64',
    [ValidatePattern('^\d+\.\d+\.\d+$')] [string] $Version = '0.0.0'
)

$ErrorActionPreference = 'Stop'
$rid = "win-$Architecture"
$publish = Join-Path $PSScriptRoot "build/$rid"
if (Test-Path -LiteralPath $publish) { Remove-Item -LiteralPath $publish -Force -Recurse }

dotnet publish "$PSScriptRoot/WattADrive.csproj" -c Release -r $rid --self-contained true -o $publish "-p:Version=$Version" -p:DebugType=None -warnaserror
if ($LASTEXITCODE) { throw "dotnet publish failed for $rid" }

# Check the actual native binaries, including the loader selected by the WebView2 NuGet targets.
$machine = if ($Architecture -eq 'arm64') { 0xaa64 } else { 0x8664 }
foreach ($file in 'Watt a Drive.exe', 'WebView2Loader.dll', 'coreclr.dll') {
    $reader = [IO.BinaryReader]::new([IO.File]::OpenRead((Join-Path $publish $file)))
    try {
        $reader.BaseStream.Position = 0x3c
        $reader.BaseStream.Position = $reader.ReadUInt32()
        if ($reader.ReadUInt32() -ne 0x4550 -or $reader.ReadUInt16() -ne $machine) {
            throw "Expected a $rid PE file: $file"
        }
    } finally { $reader.Dispose() }
}
foreach ($file in 'Microsoft.Web.WebView2.Wpf.dll', 'Web/index.html', 'Web/vehicle/CREDITS.txt', 'Web/vehicle/cybertruck.glb') {
    if (!(Test-Path -LiteralPath (Join-Path $publish $file) -PathType Leaf)) { throw "Missing $file" }
}
Write-Host "Verified $rid publish directory: $publish"
