<#
.SYNOPSIS
Installs AuraStage for the current Windows user into %LOCALAPPDATA%\aurastage and creates Start Menu shortcut.
#>
[CmdletBinding()]
param(
    [string]$BundleDir = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if ([string]::IsNullOrWhiteSpace($BundleDir)) {
    $BundleDir = Join-Path $RepoRoot "windows\dist\AuraStage"
}

if (-not (Test-Path (Join-Path $BundleDir "AuraStage.exe"))) {
    Write-Host "Bundled AuraStage.exe not found in $BundleDir; running build_windows.ps1..." -ForegroundColor Yellow
    & (Join-Path $PSScriptRoot "build_windows.ps1")
}

$InstallDir = Join-Path $env:LOCALAPPDATA "aurastage"
Write-Host "==> Installing AuraStage to $InstallDir..." -ForegroundColor Cyan
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Copy-Item -Recurse -Force (Join-Path $BundleDir "*") $InstallDir

$StartMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$ShortcutPath = Join-Path $StartMenuDir "AuraStage.lnk"
$WshShell = New-Object -ComObject WScript.Shell
$Shortcut = $WshShell.CreateShortcut($ShortcutPath)
$Shortcut.TargetPath = Join-Path $InstallDir "AuraStage.exe"
$Shortcut.WorkingDirectory = $InstallDir
$Shortcut.Description = "AuraStage — Ambient Lyrics, Edge Glow & Now Playing Suite"
$Shortcut.Save()

Write-Host "Installed! Launch AuraStage from the Start Menu or run:" -ForegroundColor Green
Write-Host "  $InstallDir\AuraStage.exe"
