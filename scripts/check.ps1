# Full local check: typecheck, tests, build. Stops at the first failure.
$steps = @('typecheck.ps1', 'test.ps1', 'build.ps1')

foreach ($step in $steps) {
    Write-Host "===== $step ====="
    & (Join-Path $PSScriptRoot $step)
    if ($LASTEXITCODE -ne 0) {
        Write-Host "CHECK FAILED at $step"
        Write-Host "EXIT_CODE=$LASTEXITCODE"
        exit $LASTEXITCODE
    }
}
Write-Host 'CHECK PASSED'
Write-Host 'EXIT_CODE=0'
exit 0
