<#
.SYNOPSIS
Builds the portable AuraStage Windows bundle and GUI installer (AuraStage-Setup-x64.exe)
with bundled runtime prerequisites (WebView2 Runtime + VC++ 2015-2022 x64).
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

Write-Host "==> Building AuraStage for Windows..." -ForegroundColor Cyan
Write-Host "Repo root : $RepoRoot"
Write-Host "Output dir: $OutputDir"

# Verify toolchain prerequisites (Python >= 3.11, Node >= 20)
$PyVer = python -c "import sys; print(f'{sys.version_info.major}.{sys.version_info.minor}')" 2>$null
if (-not $PyVer) { throw "Python 3.11+ is required on PATH." }
$PyParts = $PyVer.Split('.')
if ([int]$PyParts[0] -lt 3 -or ([int]$PyParts[0] -eq 3 -and [int]$PyParts[1] -lt 11)) {
    throw "Python 3.11+ is required (found $PyVer)."
}
if (-not $SkipWebBuild) {
    $NodeVer = (node -v) 2>$null
    if (-not $NodeVer) { throw "Node.js 20+ is required on PATH." }
    $NodeMajor = [int]($NodeVer.TrimStart('v').Split('.')[0])
    if ($NodeMajor -lt 20) {
        throw "Node.js 20+ is required (found $NodeVer)."
    }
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

Write-Host "`n[3/5] Installing Python Windows dependencies..." -ForegroundColor Yellow
python -m pip install --upgrade pip
python -m pip install -r (Join-Path $PSScriptRoot "requirements.txt")

Write-Host "`n[4/5] Packaging AuraStage.exe with PyInstaller..." -ForegroundColor Yellow
$WorkDir = Join-Path $PSScriptRoot "build"
$SpecDir = Join-Path $PSScriptRoot "spec"
New-Item -ItemType Directory -Force -Path $OutputDir | Out-Null

$WebDist = Join-Path $RepoRoot "web\dist"
if (-not (Test-Path $WebDist)) {
    throw "web\dist not found at $WebDist. Run without -SkipWebBuild first."
}

$DaemonExe = Join-Path $RepoRoot "target\release\aurastaged.exe"
if (-not (Test-Path $DaemonExe)) {
    throw "aurastaged.exe not found at $DaemonExe. Run without -SkipRustBuild first."
}

$AddDataWeb = "$WebDist;web/dist"
$AddDataUi = "$(Join-Path $RepoRoot 'ui');ui"
$IconPath = Join-Path $PSScriptRoot "aurastage.ico"
$AssetsDir = Join-Path $RepoRoot "assets"

$PyInstallerArgs = @(
    "--noconfirm",
    "--clean",
    "--windowed",
    "--onedir",
    "--name", "AuraStage",
    "--distpath", $OutputDir,
    "--workpath", $WorkDir,
    "--specpath", $SpecDir,
    "--paths", $RepoRoot,
    "--add-data", $AddDataWeb,
    "--add-data", $AddDataUi
)
if (Test-Path $AssetsDir) {
    $PyInstallerArgs += @("--add-data", "$AssetsDir;assets")
}
if (Test-Path $IconPath) {
    $PyInstallerArgs += @("--icon", $IconPath)
}
$PyInstallerArgs += @(
    "--hidden-import", "webview",
    "--hidden-import", "webview.platforms.winforms",
    "--hidden-import", "webview.platforms.edgechromium",
    "--hidden-import", "clr",
    "--hidden-import", "clr_loader",
    "--hidden-import", "pythonnet",
    "--hidden-import", "bottle",
    "--hidden-import", "proxy_tools",
    "--hidden-import", "yaml",
    "--hidden-import", "pystray",
    "--hidden-import", "PIL.Image",
    "--hidden-import", "PIL.ImageDraw",
    "--hidden-import", "ui.win_aurastage",
    "--hidden-import", "ui.win32_compositor",
    "--hidden-import", "ui.win32_layered",
    "--hidden-import", "ui.win32_edge_glow",
    "--hidden-import", "ui.win32_lyrics",
    "--hidden-import", "ui.tray_sni",
    "--hidden-import", "ui.bridge_server",
    "--hidden-import", "ui.compositor",
    "--hidden-import", "ui.ipc_client",
    (Join-Path $RepoRoot "ui\aurastage.py")
)

python -m PyInstaller @PyInstallerArgs

$BundleDir = Join-Path $OutputDir "AuraStage"
Copy-Item -Force $DaemonExe (Join-Path $BundleDir "aurastaged.exe")

Write-Host "`nPortable bundle ready: $BundleDir\AuraStage.exe" -ForegroundColor Green

if (-not $SkipInstaller) {
    $PrereqsDir = Join-Path $PSScriptRoot "prereqs"
    if (-not $SkipPrereqs) {
        Write-Host "`n[5/6] Downloading Microsoft prerequisite installers into $PrereqsDir..." -ForegroundColor Yellow
        New-Item -ItemType Directory -Force -Path $PrereqsDir | Out-Null

        $PrereqUrls = @{
            "MicrosoftEdgeWebView2Setup.exe" = "https://go.microsoft.com/fwlink/p/?LinkId=2124703"
            "vc_redist.x64.exe"              = "https://aka.ms/vs/17/release/vc_redist.x64.exe"
        }

        foreach ($Name in $PrereqUrls.Keys) {
            $Target = Join-Path $PrereqsDir $Name
            if (-not (Test-Path $Target) -or ((Get-Item $Target).Length -lt 102400)) {
                Write-Host "  Fetching $Name..."
                Invoke-WebRequest -Uri $PrereqUrls[$Name] -OutFile $Target -UseBasicParsing
            } else {
                Write-Host "  Using cached $Name"
            }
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

    & $Iscc "/DBundleDir=$BundleDir" "/DPrereqsDir=$PrereqsDir" "/O$OutputDir" (Join-Path $PSScriptRoot "installer.iss")
    if ($LASTEXITCODE -ne 0) {
        throw "ISCC.exe exited with code $LASTEXITCODE"
    }

    $SetupExe = Join-Path $OutputDir "AuraStage-Setup-x64.exe"
    Write-Host "Windows Installer ready: $SetupExe" -ForegroundColor Green
}
