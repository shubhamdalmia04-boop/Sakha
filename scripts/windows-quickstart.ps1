# Sakha Windows Quickstart
#
# Run this from inside an already-downloaded copy of the Sakha project folder
# (this script ships as part of the download - it does not fetch code from a
# registry or a GitHub URL). It bootstraps everything needed to run Sakha
# locally: Node.js, pnpm, Ollama (+ required models), Docker Desktop, then
# builds the project and runs first-time setup.
#
# UNVERIFIED NOTICE: this script has not been run on real Windows hardware.
# It was written by adapting proven patterns from this repo's own
# scripts/install.ps1 (Node/pnpm bootstrap) and documented winget package
# IDs for Ollama and Docker Desktop, but the Ollama/Docker steps and the
# overall flow are new and unverified end to end. If anything here fails,
# please report the exact error text - that is the most useful thing you can
# do to help fix it.
#
# Usage: powershell -ExecutionPolicy Bypass -File .\scripts\windows-quickstart.ps1

param(
    [switch]$SkipModels,
    [switch]$SkipOnboard
)

$ErrorActionPreference = "Stop"
$script:StepFailures = New-Object System.Collections.Generic.List[string]

function Write-Step {
    param([string]$Text)
    Write-Host ""
    Write-Host "==> $Text" -ForegroundColor Cyan
}

function Write-Ok {
    param([string]$Text)
    Write-Host "[OK] $Text" -ForegroundColor Green
}

function Write-Warn {
    param([string]$Text)
    Write-Host "[!] $Text" -ForegroundColor Yellow
}

function Write-Fail {
    param([string]$Text)
    Write-Host "[FAIL] $Text" -ForegroundColor Red
    $script:StepFailures.Add($Text)
}

Write-Host ""
Write-Host "  Sakha Windows Quickstart" -ForegroundColor Cyan
Write-Host "  This is new and has not been verified on real Windows hardware yet." -ForegroundColor Yellow
Write-Host "  If a step fails, copy the exact error text when reporting it." -ForegroundColor Yellow
Write-Host ""

if ($PSVersionTable.PSVersion.Major -lt 5) {
    Write-Fail "PowerShell 5+ required (found $($PSVersionTable.PSVersion))."
    exit 1
}
Write-Ok "PowerShell $($PSVersionTable.PSVersion) detected"

$RepoDir = Split-Path -Parent $PSScriptRoot
Write-Ok "Project folder: $RepoDir"

function Test-NodeVersionSupported {
    param([string]$Version)
    $versionMatch = [regex]::Match($Version, '^v?(?<major>\d+)\.(?<minor>\d+)\.')
    if (-not $versionMatch.Success) { return $false }
    $major = [int]$versionMatch.Groups["major"].Value
    $minor = [int]$versionMatch.Groups["minor"].Value
    if ($major -eq 22) { return ($minor -ge 19) }
    if ($major -eq 23) { return ($minor -ge 11) }
    return ($major -gt 23)
}

function Test-WingetAvailable {
    return [bool](Get-Command winget -ErrorAction SilentlyContinue)
}

function Refresh-ProcessPath {
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
                [System.Environment]::GetEnvironmentVariable("Path", "User")
}

# --- Step 1: Node.js -------------------------------------------------------
Write-Step "Checking Node.js (need 22.19+, 23.11+, or 24+)"
$nodeOk = $false
try {
    $nodeVersion = (node -v 2>$null)
    if ($nodeVersion -and (Test-NodeVersionSupported -Version $nodeVersion)) {
        Write-Ok "Node.js $nodeVersion found"
        $nodeOk = $true
    } elseif ($nodeVersion) {
        Write-Warn "Node.js $nodeVersion found, but a newer version is required"
    }
} catch {
    Write-Warn "Node.js not found"
}

if (-not $nodeOk) {
    if (Test-WingetAvailable) {
        Write-Host "  Installing Node.js LTS via winget..." -ForegroundColor Gray
        winget install --id OpenJS.NodeJS.LTS --source winget --accept-package-agreements --accept-source-agreements
        Refresh-ProcessPath
        try {
            $nodeVersion = (node -v 2>$null)
            if ($nodeVersion -and (Test-NodeVersionSupported -Version $nodeVersion)) {
                Write-Ok "Node.js $nodeVersion installed"
                $nodeOk = $true
            }
        } catch {}
        if (-not $nodeOk) {
            Write-Fail "Node.js install via winget did not take effect in this shell. Close this window, open a new PowerShell, and re-run this script."
            exit 1
        }
    } else {
        Write-Fail "winget is not available and Node.js is missing. Install Node.js 22.19+ manually from https://nodejs.org, then re-run this script."
        exit 1
    }
}

# --- Step 2: pnpm ------------------------------------------------------------
Write-Step "Checking pnpm"
$pnpmOk = [bool](Get-Command pnpm -ErrorAction SilentlyContinue)
if ($pnpmOk) {
    Write-Ok "pnpm found: $(pnpm --version)"
} else {
    Write-Host "  Enabling pnpm via corepack..." -ForegroundColor Gray
    try {
        corepack enable
        corepack prepare pnpm@latest --activate
        Refresh-ProcessPath
        $pnpmOk = [bool](Get-Command pnpm -ErrorAction SilentlyContinue)
    } catch {
        $pnpmOk = $false
    }
    if (-not $pnpmOk) {
        Write-Host "  Falling back to npm install -g pnpm..." -ForegroundColor Gray
        npm install -g pnpm
        Refresh-ProcessPath
        $pnpmOk = [bool](Get-Command pnpm -ErrorAction SilentlyContinue)
    }
    if ($pnpmOk) {
        Write-Ok "pnpm installed: $(pnpm --version)"
    } else {
        Write-Fail "Could not install pnpm. Install it manually (npm install -g pnpm), then re-run this script."
        exit 1
    }
}

# --- Step 3: Ollama ----------------------------------------------------------
Write-Step "Checking Ollama (runs the local AI model, free, no account needed)"
$ollamaOk = [bool](Get-Command ollama -ErrorAction SilentlyContinue)
if ($ollamaOk) {
    Write-Ok "Ollama found"
} elseif (Test-WingetAvailable) {
    Write-Host "  Installing Ollama via winget..." -ForegroundColor Gray
    winget install --id Ollama.Ollama --source winget --accept-package-agreements --accept-source-agreements
    Refresh-ProcessPath
    $ollamaOk = [bool](Get-Command ollama -ErrorAction SilentlyContinue)
    if ($ollamaOk) {
        Write-Ok "Ollama installed"
    } else {
        Write-Warn "Ollama install via winget did not take effect in this shell yet. Close this window, open a new PowerShell, and re-run this script to finish model setup."
    }
} else {
    Write-Fail "winget is not available and Ollama is missing. Install it manually from https://ollama.com, then re-run this script."
}

if ($ollamaOk -and -not $SkipModels) {
    Write-Step "Downloading AI models (multi-gigabyte, one-time - this can take a while)"
    # qwen2.5:7b = main thinking model, qwen2.5:3b = fast background-task model,
    # llava:7b = photo understanding, nomic-embed-text = memory search.
    $models = @("qwen2.5:7b", "qwen2.5:3b", "llava:7b", "nomic-embed-text")
    foreach ($model in $models) {
        Write-Host "  ollama pull $model" -ForegroundColor Gray
        # ollama is a native command: a failed pull sets $LASTEXITCODE, it does not throw a
        # PowerShell exception, so this must be checked explicitly rather than via try/catch.
        ollama pull $model
        if ($LASTEXITCODE -eq 0) {
            Write-Ok "$model ready"
        } else {
            Write-Warn "Could not pull $model (exit code $LASTEXITCODE). You can retry later with: ollama pull $model"
        }
    }
}

# --- Step 4: Docker Desktop ---------------------------------------------------
Write-Step "Checking Docker Desktop (sandboxes any code Sakha runs, keeping it isolated)"
$dockerCliFound = [bool](Get-Command docker -ErrorAction SilentlyContinue)
$dockerRunning = $false
if ($dockerCliFound) {
    try {
        docker info *> $null
        $dockerRunning = ($LASTEXITCODE -eq 0)
    } catch {
        $dockerRunning = $false
    }
}

if ($dockerRunning) {
    Write-Ok "Docker Desktop is installed and running"
} elseif ($dockerCliFound) {
    Write-Warn "Docker is installed but not running. Open Docker Desktop from the Start menu and let it finish starting, then re-run this script (or just start it before you run Sakha)."
} elseif (Test-WingetAvailable) {
    Write-Host "  Installing Docker Desktop via winget..." -ForegroundColor Gray
    winget install --id Docker.DockerDesktop --source winget --accept-package-agreements --accept-source-agreements
    Write-Warn "Docker Desktop was installed but cannot be fully automated from here: it needs WSL2/Hyper-V enabled and often a reboot, plus accepting its own license on first launch. After this script finishes: restart if prompted, open Docker Desktop from the Start menu, accept its terms, and let it finish starting before running Sakha."
} else {
    Write-Fail "winget is not available and Docker is missing. Install Docker Desktop manually from https://www.docker.com/products/docker-desktop, then re-run this script."
}

# --- Step 5: Build --------------------------------------------------------
Write-Step "Installing dependencies and building Sakha (this can take several minutes the first time)"
Push-Location -LiteralPath $RepoDir
try {
    pnpm install
    if ($LASTEXITCODE -ne 0) {
        Write-Fail "pnpm install failed. See the output above for the actual error."
        exit 1
    }
    Write-Ok "Dependencies installed"

    pnpm build
    if ($LASTEXITCODE -ne 0) {
        Write-Fail "pnpm build failed. See the output above for the actual error."
        exit 1
    }
    Write-Ok "Build complete"
} finally {
    Pop-Location
}

# --- Step 6: create a double-click launcher ---------------------------------
Write-Step "Creating a shortcut to start Sakha next time"
$startScriptPath = Join-Path $RepoDir "Start-Sakha.cmd"
$startScriptContents = "@echo off`r`ncd /d ""$RepoDir""`r`nnode sakha.mjs gateway run --port 18789`r`npause`r`n"
Set-Content -Path $startScriptPath -Value $startScriptContents -NoNewline
Write-Ok "Created $startScriptPath - double-click this any time to start Sakha"

# --- Step 7: first-time setup -------------------------------------------------
if ($script:StepFailures.Count -gt 0) {
    Write-Host ""
    Write-Host "Some steps did not complete:" -ForegroundColor Yellow
    foreach ($failure in $script:StepFailures) {
        Write-Host "  - $failure" -ForegroundColor Yellow
    }
    Write-Host "Fix these first, then re-run this script before continuing to setup." -ForegroundColor Yellow
    exit 1
}

if ($SkipOnboard) {
    Write-Host ""
    Write-Host "Setup complete. Run 'node sakha.mjs onboard' when you're ready to configure Sakha." -ForegroundColor Cyan
    exit 0
}

Write-Step "Starting first-time setup"
Push-Location -LiteralPath $RepoDir
try {
    node sakha.mjs onboard
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "Setup finished. Double-click Start-Sakha.cmd any time to run Sakha." -ForegroundColor Green
