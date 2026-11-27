# Runs the vitest suite once (no watch mode).
# Usage: scripts/test.ps1 [filter...]   e.g. scripts/test.ps1 lexer
param([string[]]$Filter = @())
Set-Location (Join-Path $PSScriptRoot '..')

& npx vitest run @Filter
$code = $LASTEXITCODE
Write-Host "EXIT_CODE=$code"
exit $code
