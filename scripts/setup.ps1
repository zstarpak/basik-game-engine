# Installs the pinned npm dependencies (exact versions from package.json).
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

& npm install --no-fund --no-audit
$code = $LASTEXITCODE
Write-Host "EXIT_CODE=$code"
exit $code
