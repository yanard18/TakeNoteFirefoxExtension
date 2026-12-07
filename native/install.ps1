# Registers the TakeNote helper with Firefox for the current user. Run once.
# Usage: .\install.ps1 [-Folder D:\Notes\TakeNote]
param([string]$Folder)

$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$utf8 = New-Object System.Text.UTF8Encoding $false   # no BOM: Firefox rejects it

$python = & python -c "import sys; print(sys.executable)"
if (-not $python) { throw 'Python 3 was not found on PATH.' }

$config = Join-Path $here 'config.json'
if (-not $Folder -and -not (Test-Path $config)) {
    $Folder = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'TakeNote'
}
if ($Folder) {
    $Folder = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Folder)
    [IO.File]::WriteAllText($config, (@{ folder = $Folder } | ConvertTo-Json), $utf8)
}

# Firefox needs an executable file; this wrapper starts the Python script.
$bat = Join-Path $here 'host.bat'
[IO.File]::WriteAllText($bat, "@echo off`r`nchcp 65001 >nul`r`n`"$python`" -u `"%~dp0host.py`" %*`r`n", $utf8)

$manifest = Join-Path $here 'takenote.json'
$json = @{
    name               = 'takenote'
    description        = 'Writes TakeNote files to disk'
    path               = $bat
    type               = 'stdio'
    allowed_extensions = @('takenote@local')
} | ConvertTo-Json
[IO.File]::WriteAllText($manifest, $json, $utf8)

$key = 'HKCU:\Software\Mozilla\NativeMessagingHosts\takenote'
New-Item -Path $key -Force | Out-Null
Set-Item -Path $key -Value $manifest

$saved = (Get-Content $config -Raw -Encoding utf8 | ConvertFrom-Json).folder
Write-Host "Installed. Files will be saved in: $saved"
