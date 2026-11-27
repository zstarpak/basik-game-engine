# Summarises what is staged: file count per top-level folder, and any file that looks risky.
Set-Location (Join-Path $PSScriptRoot '..')
$files = & git diff --cached --name-only
Write-Host "staged files: $($files.Count)"
$files | ForEach-Object { ($_ -split '/')[0] } | Group-Object | Sort-Object Name | ForEach-Object { Write-Host ("  {0,-22} {1}" -f $_.Name, $_.Count) }
$risky = $files | Where-Object { $_ -match '(^|/)(node_modules|dist)/|\.env|secret|credential|\.pem$|\.key$' }
if ($risky) { Write-Host 'RISKY:'; $risky | ForEach-Object { Write-Host "  $_" } } else { Write-Host 'no risky files staged' }
Write-Host 'EXIT_CODE=0'
