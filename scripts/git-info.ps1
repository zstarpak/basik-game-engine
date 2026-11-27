# Shows whether Basik is a git repository, the author identity git would use, and the status.
Set-Location (Join-Path $PSScriptRoot '..')
$top = & git rev-parse --show-toplevel 2>&1
Write-Host "repo top-level: $top"
Write-Host "user.name:  $(& git config user.name 2>&1)"
Write-Host "user.email: $(& git config user.email 2>&1)"
if ($LASTEXITCODE -eq 0 -or (Test-Path .git)) {
    Write-Host '=== status ==='
    & git status --short --branch 2>&1
    Write-Host '=== recent commits ==='
    & git log --oneline -5 2>&1
}
Write-Host 'EXIT_CODE=0'
