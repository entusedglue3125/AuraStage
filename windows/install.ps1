<#
.SYNOPSIS
Installs Windows runtime prerequisites (VC++ x64 & WebView2 if missing), installs
AuraStage into %LOCALAPPDATA%\aurastage, and creates a Start Menu shortcut.
#>
[CmdletBinding()]
param(
    [string]$BundleDir = "",
    [switch]$SkipPrereqs
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if ([string]::IsNullOrWhiteSpace($BundleDir)) {
    $BundleDir = Join-Path $RepoRoot "windows\dist\AuraStage"
}

function Test-VCRedistInstalled {
    $Val = Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" -Name "Installed" -ErrorAction SilentlyContinue
    return ($null -ne $Val -and $Val.Installed -eq 1)
}

function Test-WebView2Installed {
    $Guid = "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
    $Paths = @(
        "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$Guid",
        "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$Guid",
        "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$Guid"
    )
    foreach ($P in $Paths) {
        $Props = Get-ItemProperty -Path $P -Name "pv" -ErrorAction SilentlyContinue
        if ($Props -and $Props.pv -and $Props.pv -ne "0.0.0.0") {
            return $true
        }
    }
    return $false
}

if (-not $SkipPrereqs) {
    $TempPrereqDir = Join-Path $env:TEMP "aurastage-prereqs"
    New-Item -ItemType Directory -Force -Path $TempPrereqDir | Out-Null

    if (-not (Test-VCRedistInstalled)) {
        Write-Host "==> Installing Microsoft Visual C++ 2015-2022 Redistributable (x64)..." -ForegroundColor Yellow
        $VcExe = Join-Path $TempPrereqDir "vc_redist.x64.exe"
        Invoke-WebRequest -Uri "https://aka.ms/vs/17/release/vc_redist.x64.exe" -OutFile $VcExe -UseBasicParsing
        Start-Process -FilePath $VcExe -ArgumentList "/install /passive /norestart" -Verb RunAs -Wait
    }

    if (-not (Test-WebView2Installed)) {
        Write-Host "==> Installing Microsoft Edge WebView2 Runtime..." -ForegroundColor Yellow
        $WvExe = Join-Path $TempPrereqDir "MicrosoftEdgeWebView2Setup.exe"
        Invoke-WebRequest -Uri "https://go.microsoft.com/fwlink/p/?LinkId=2124703" -OutFile $WvExe -UseBasicParsing
        Start-Process -FilePath $WvExe -ArgumentList "/silent /install" -Wait
    }
}

if (-not (Test-Path (Join-Path $BundleDir "AuraStage.exe"))) {
    Write-Host "Bundled AuraStage.exe not found in $BundleDir; running build_windows.ps1..." -ForegroundColor Yellow
    & (Join-Path $PSScriptRoot "build_windows.ps1")
}

$InstallDir = Join-Path $env:LOCALAPPDATA "aurastage"
Write-Host "==> Installing AuraStage to $InstallDir..." -ForegroundColor Cyan
Stop-Process -Name "AuraStage", "aurastaged" -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 300
New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
Copy-Item -Recurse -Force (Join-Path $BundleDir "*") $InstallDir
$BundledSounds = Join-Path $BundleDir "_internal\assets\sounds"
if (-not (Test-Path $BundledSounds)) {
    $BundledSounds = Join-Path $RepoRoot "assets\sounds"
}
if (Test-Path $BundledSounds) {
    $SoundsDest = Join-Path $InstallDir "sounds"
    New-Item -ItemType Directory -Force -Path $SoundsDest | Out-Null
    Copy-Item -Recurse -Force (Join-Path $BundledSounds "*") $SoundsDest
}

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
