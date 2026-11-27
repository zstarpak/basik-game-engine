# Hook: run the interpreter and game tests after a save under src/basic or src/game; prints a short summary.
Set-Location (Join-Path $PSScriptRoot '..')
$out = & npx vitest run tests/basic tests/game 2>&1
$code = $LASTEXITCODE
$out | Select-String -Pattern 'Test Files|Tests |FAIL|AssertionError' | ForEach-Object { Write-Host $_.Line }
Write-Host ("Basik tests: " + $(if ($code -eq 0) { 'passed' } else { 'FAILED - fix before continuing' }))
Write-Host "EXIT_CODE=$code"
exit $code
