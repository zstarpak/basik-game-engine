# Renders demo screens to snapshots/*.png (dev tool; the folder is git-ignored).
Set-Location (Join-Path $PSScriptRoot '..')
Remove-Item snapshots\*.png -ErrorAction SilentlyContinue
$env:SNAPSHOT = '1'
& npx vitest run tests/tools/snapshot.test.ts
$code = $LASTEXITCODE
Remove-Item Env:SNAPSHOT
Get-ChildItem snapshots -Filter *.png -ErrorAction SilentlyContinue | ForEach-Object { Write-Host "$($_.FullName) $($_.Length) bytes" }
Write-Host "EXIT_CODE=$code"
exit $code
