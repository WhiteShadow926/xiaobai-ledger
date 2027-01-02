$ErrorActionPreference = "Continue"
$stageDir = "$env:LOCALAPPDATA\xiaobai-ledger-stage"
$srcDir = Split-Path -Parent $PSScriptRoot

if (-not (Test-Path $stageDir)) {
  Write-Host "Staging directory not found at $stageDir. Cloning from GitHub..." -ForegroundColor Yellow
  git clone https://github.com/WhiteShadow926/xiaobai-ledger.git $stageDir
}

Set-Location $stageDir
git fetch --all --tags

while ($true) {
  Write-Host ""
  Write-Host "=====================================================" -ForegroundColor Cyan
  Write-Host "  小白記賬 (XiaoBai HK Ledger) — Version Manager" -ForegroundColor Yellow
  Write-Host "=====================================================" -ForegroundColor Cyan
  Write-Host "  [1] List all saved app versions (Git Tags)"
  Write-Host "  [2] Rollback / Deploy ANY saved version to Live Website"
  Write-Host "  [3] Open Vercel Instant Rollback Dashboard in browser"
  Write-Host "  [4] Open GitHub Releases page in browser"
  Write-Host "  [Q] Quit"
  Write-Host ""
  $choice = Read-Host "Select option"

  if ($choice -eq "1") {
    Write-Host "`nSaved Versions:" -ForegroundColor Green
    git tag -l --sort=-creatordate -n1
  }
  elseif ($choice -eq "2") {
    Write-Host "`nAvailable Versions:" -ForegroundColor Green
    git tag -l --sort=-creatordate -n1
    $tag = Read-Host "`nEnter version tag to deploy live (e.g. v1.1.0 or v1.2.0)"
    if (-not $tag) { continue }

    $exists = git tag -l $tag
    if (-not $exists) {
      Write-Host "Tag '$tag' not found!" -ForegroundColor Red
      continue
    }

    Write-Host "`nChecking out $tag and deploying to Vercel Production (zero DB data loss)..." -ForegroundColor Yellow
    git checkout $tag
    if ($LASTEXITCODE -ne 0) { continue }
    npm.cmd install
    npm.cmd run build
    if ($LASTEXITCODE -ne 0) {
      git checkout main
      continue
    }
    vercel.cmd deploy --prod --yes
    git checkout main
    Write-Host "`nLive website is now running $tag!" -ForegroundColor Green
  }
  elseif ($choice -eq "3") {
    Start-Process "https://vercel.com/edi-2404/xiaobai-ledger/deployments"
  }
  elseif ($choice -eq "4") {
    Start-Process "https://github.com/WhiteShadow926/xiaobai-ledger/releases"
  }
  elseif ($choice -match "^[qQ]$") {
    break
  }
}
