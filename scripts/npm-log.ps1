# Prints the tail of the newest npm debug log, and any package.json / lock files
# in parent folders that could confuse npm.
param([int]$Lines = 60)

$logDir = Join-Path $env:LOCALAPPDATA 'npm-cache\_logs'
$latest = Get-ChildItem $logDir -Filter '*-debug-*.log' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
Write-Host "=== $($latest.FullName) ==="
Get-Content $latest.FullName -Tail $Lines

Write-Host '=== parent package files ==='
$dir = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
while ($dir) {
    foreach ($f in @('package.json', 'package-lock.json', 'node_modules', '.npmrc')) {
        $p = Join-Path $dir $f
        if (Test-Path $p) { Write-Host "found: $p" }
    }
    $parent = Split-Path $dir -Parent
    if ($parent -eq $dir) { break }
    $dir = $parent
}
