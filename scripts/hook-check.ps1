# Hook: the full check (typecheck, tests, build) when an agent turn ends; prints a short summary.
Set-Location (Join-Path $PSScriptRoot '..')
$out = & (Join-Path $PSScriptRoot 'check.ps1') 2>&1
$code = $LASTEXITCODE
$out | Select-String -Pattern 'error TS|Test Files|Tests |FAIL|CHECK' | ForEach-Object { Write-Host $_.Line }
Write-Host "EXIT_CODE=$code"
exit $code
