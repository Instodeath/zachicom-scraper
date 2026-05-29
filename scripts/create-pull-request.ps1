# Push GreenLead to your fork and open a PR to RemiZacharias/zachicom-scraper
# Usage: cd zachicom-scraper; .\scripts\create-pull-request.ps1

$ErrorActionPreference = "Stop"
$RepoRoot = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $RepoRoot

$Upstream = "RemiZacharias/zachicom-scraper"
$Branch = "greenlead-integration"

$ForkOwner = $env:GITHUB_FORK_OWNER
if (-not $ForkOwner) {
    $remoteUrl = git remote get-url fork 2>$null
    if ($remoteUrl -match "github\.com[:/]([^/]+)/") {
        $ForkOwner = $Matches[1]
    }
}
if (-not $ForkOwner -or $ForkOwner -eq "YOUR_USERNAME") {
    $ForkOwner = Read-Host "Your GitHub username (fork owner, e.g. Instodeath)"
}

$ForkRemote = "https://github.com/$ForkOwner/zachicom-scraper.git"

git remote remove fork 2>$null
git remote add fork $ForkRemote

Write-Host "Branch: $Branch"
git checkout -B $Branch

Write-Host "Pushing to fork ($ForkOwner)..."
git push -u fork $Branch

$CompareUrl = "https://github.com/$Upstream/compare/main...${ForkOwner}:zachicom-scraper:${Branch}?expand=1"
Write-Host ""
Write-Host "Create pull request:"
Write-Host $CompareUrl

$bodyPath = Join-Path $RepoRoot "PULL_REQUEST.md"
if (Test-Path $bodyPath) {
    Write-Host "PR description: copy from PULL_REQUEST.md"
}

Start-Process $CompareUrl
