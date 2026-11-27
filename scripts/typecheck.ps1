# Type-checks the whole project with tsc (no output files).
Set-Location (Join-Path $PSScriptRoot '..')

& npx tsc --noEmit
$code = $LASTEXITCODE
Write-Host "EXIT_CODE=$code"
exit $code
