# Creates the repository if needed, stages the given paths explicitly (never "git add ."), and commits.
# Never pushes. Usage: scripts/commit.ps1 -Message "add the gw-basic interpreter" [-Paths a,b,c] [-StageOnly]
param(
    [string]$Message = '',
    [string[]]$Paths = @(
        '.gitattributes', '.gitignore', '.npmrc', '.kiro', '.github', 'LICENSE', 'README.md', 'docs', 'index.html', 'package.json', 'package-lock.json',
        'scripts', 'src', 'tests', 'tsconfig.json', 'vite.config.ts', 'vite.mcp.config.ts'
    ),
    [switch]$StageOnly
)
Set-Location (Join-Path $PSScriptRoot '..')

if (-not (Test-Path .git)) {
    Write-Host 'Creating the git repository (branch main)'
    & git init --initial-branch=main
    if ($LASTEXITCODE -ne 0) { Write-Host "EXIT_CODE=$LASTEXITCODE"; exit $LASTEXITCODE }
}

$existing = @($Paths | Where-Object { Test-Path $_ })  # always an array, even for one path
& git add -- @existing
if ($LASTEXITCODE -ne 0) { Write-Host "EXIT_CODE=$LASTEXITCODE"; exit $LASTEXITCODE }

Write-Host '=== staged ==='
& git status --short
if ($StageOnly) { Write-Host 'EXIT_CODE=0'; exit 0 }

if (-not $Message) { Write-Host 'No -Message given; staged only.'; Write-Host 'EXIT_CODE=0'; exit 0 }
if (-not (& git config user.name) -or -not (& git config user.email)) {
    Write-Host 'Git author identity is not set for this repository. Run scripts/git-identity.ps1 first.'
    Write-Host 'EXIT_CODE=1'
    exit 1
}
& git commit -m $Message
$code = $LASTEXITCODE
& git log --oneline -3
Write-Host "EXIT_CODE=$code"
exit $code
