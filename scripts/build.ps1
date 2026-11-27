# Type-checks and builds the static site into dist/.
Set-Location (Join-Path $PSScriptRoot '..')

& npm run build
$code = $LASTEXITCODE
Write-Host "EXIT_CODE=$code"
exit $code
