<#
.SYNOPSIS
Builds the portable Electron-based AuraStage Windows bundle and GUI installer (AuraStage-Setup-x64.exe).
#>
[CmdletBinding()]
param(
    [switch]$SkipWebBuild,
    [switch]$SkipRustBuild,
    [switch]$SkipInstaller,
    [switch]$SkipPrereqs,
    [string]$OutputDir = ""
)

$ErrorActionPreference = "Stop"
$RepoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
if ([string]::IsNullOrWhiteSpace($OutputDir)) {
    $OutputDir = Join-Path $RepoRoot "windows\dist"
}

Write-Host "==> Building Verse (Electron + Rust) for Windows..." -ForegroundColor Cyan
Write-Host "Repo root : $RepoRoot"
Write-Host "Output dir: $OutputDir"

$NodeVer = (node -v) 2>$null
if (-not $NodeVer) { throw "Node.js 20+ is required on PATH." }
$NodeMajor = [int]($NodeVer.TrimStart('v').Split('.')[0])
if ($NodeMajor -lt 20) {
    throw "Node.js 20+ is required (found $NodeVer)."
}

if (-not $SkipWebBuild) {
    Write-Host "`n[1/5] Building Web UI (web/dist)..." -ForegroundColor Yellow
    Push-Location (Join-Path $RepoRoot "web")
    try {
        npm ci
        npm run build
    } finally {
        Pop-Location
    }
}

if (-not $SkipRustBuild) {
    Write-Host "`n[2/5] Building Rust backend (aurastaged.exe)..." -ForegroundColor Yellow
    Push-Location $RepoRoot
    try {
        cargo build --release -p aura-daemon
    } finally {
        Pop-Location
    }
}

$WebDist = Join-Path $RepoRoot "web\dist"
if (-not (Test-Path $WebDist)) {
    throw "web\dist not found at $WebDist. Run without -SkipWebBuild first."
}

$DaemonExe = Join-Path $RepoRoot "target\release\aurastaged.exe"
if (-not (Test-Path $DaemonExe)) {
    throw "aurastaged.exe not found at $DaemonExe. Run without -SkipRustBuild first."
}

$ElectronDir = Join-Path $PSScriptRoot "electron"
Write-Host "`n[3/5] Installing Electron shell dependencies..." -ForegroundColor Yellow
Push-Location $ElectronDir
try {
    npm install --no-audit --no-fund
} finally {
    Pop-Location
}

$VersionFile = Join-Path $RepoRoot "VERSION"
$AppVersion = "1.4.0"
if (Test-Path $VersionFile) {
    $AppVersion = (Get-Content -Raw $VersionFile).Trim().TrimStart('v', 'V')
}

Write-Host "`n[4/5] Packaging Electron AuraStage.exe (v$AppVersion)..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null
$BundleDir = Join-Path $OutputDir "AuraStage"
$PackagedRaw = Join-Path $OutputDir "AuraStage-win32-x64"
if (Test-Path $BundleDir) { Remove-Item -Recurse -Force $BundleDir }
if (Test-Path $PackagedRaw) { Remove-Item -Recurse -Force $PackagedRaw }

$IconPath = Join-Path $PSScriptRoot "verse.ico"
if (-not (Test-Path $IconPath)) {
    $IconPath = Join-Path $PSScriptRoot "aurastage.ico"
}

Push-Location $ElectronDir
try {
    npx --no-install electron-packager . AuraStage --platform=win32 --arch=x64 --app-version="$AppVersion" --icon="$IconPath" --out="$OutputDir" --overwrite --prune=true
    if ($LASTEXITCODE -ne 0) {
        throw "electron-packager exited with code $LASTEXITCODE"
    }
} finally {
    Pop-Location
}

if (-not (Test-Path $PackagedRaw)) {
    throw "Expected packaged output at $PackagedRaw"
}
Move-Item -Path $PackagedRaw -Destination $BundleDir

$ResourcesDir = Join-Path $BundleDir "resources"
$TargetWebDist = Join-Path $ResourcesDir "web\dist"
New-Item -ItemType Directory -Force -Path (Split-Path -Parent $TargetWebDist) | Out-Null
Copy-Item -Recurse -Force $WebDist $TargetWebDist

if (Test-Path $VersionFile) {
    Copy-Item -Force $VersionFile (Join-Path $ResourcesDir "VERSION")
}

if (Test-Path $IconPath) {
    Copy-Item -Force $IconPath (Join-Path $ResourcesDir "verse.ico")
}

$AssetsSounds = Join-Path $RepoRoot "assets\sounds"
if (Test-Path $AssetsSounds) {
    $TargetSounds = Join-Path $ResourcesDir "assets\sounds"
    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $TargetSounds) | Out-Null
    Copy-Item -Recurse -Force $AssetsSounds $TargetSounds
}

$BrowserExtSrc = Join-Path $RepoRoot "browser-extension"
if (Test-Path $BrowserExtSrc) {
    $TargetBrowserExt = Join-Path $ResourcesDir "browser-extension"
    if (Test-Path $TargetBrowserExt) { Remove-Item -Recurse -Force $TargetBrowserExt }
    Copy-Item -Recurse -Force $BrowserExtSrc $TargetBrowserExt
    Get-ChildItem -Path $TargetBrowserExt -Recurse -File -Filter "*.test.*" | Remove-Item -Force
}

Copy-Item -Force $DaemonExe (Join-Path $BundleDir "aurastaged.exe")

Write-Host "`nPortable bundle ready: $BundleDir\AuraStage.exe" -ForegroundColor Green

if (-not $SkipInstaller) {
    $PrereqsDir = Join-Path $PSScriptRoot "prereqs"
    if (-not $SkipPrereqs) {
        Write-Host "`n[5/6] Downloading VC++ x64 redistributable into $PrereqsDir..." -ForegroundColor Yellow
        New-Item -ItemType Directory -Force -Path $PrereqsDir | Out-Null

        $VcTarget = Join-Path $PrereqsDir "vc_redist.x64.exe"
        if (-not (Test-Path $VcTarget) -or ((Get-Item $VcTarget).Length -lt 102400)) {
            Write-Host "  Fetching vc_redist.x64.exe..."
            Invoke-WebRequest -Uri "https://aka.ms/vs/17/release/vc_redist.x64.exe" -OutFile $VcTarget -UseBasicParsing
        } else {
            Write-Host "  Using cached vc_redist.x64.exe"
        }
    }

    Write-Host "`n[6/6] Building Windows Installer (AuraStage-Setup-x64.exe)..." -ForegroundColor Yellow
    $IsccCandidates = @(
        (Get-Command iscc -ErrorAction SilentlyContinue | Select-Object -ExpandProperty Source -ErrorAction SilentlyContinue),
        "${env:ProgramFiles(x86)}\Inno Setup 6\ISCC.exe",
        "$env:ProgramFiles\Inno Setup 6\ISCC.exe",
        "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe"
    ) | Where-Object { $_ -and (Test-Path $_) }

    $Iscc = $IsccCandidates | Select-Object -First 1
    if (-not $Iscc) {
        throw "Inno Setup (ISCC.exe) not found. Install Inno Setup 6 (`winget install JRSoftware.InnoSetup`) or pass -SkipInstaller."
    }

    & $Iscc "/DMyAppVersion=$AppVersion" "/DBundleDir=$BundleDir" "/DPrereqsDir=$PrereqsDir" "/DSetupIcon=$IconPath" "/O$OutputDir" (Join-Path $PSScriptRoot "installer.iss")
    if ($LASTEXITCODE -ne 0) {
        throw "ISCC.exe exited with code $LASTEXITCODE"
    }

    $SetupExe = Join-Path $OutputDir "AuraStage-Setup-x64.exe"
    Write-Host "Windows Installer ready: $SetupExe" -ForegroundColor Green
}
