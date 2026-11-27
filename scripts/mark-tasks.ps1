# Marks spec tasks as done in a tasks.md file.
# Usage: scripts/mark-tasks.ps1 -Spec gwbasic-interpreter -Ids 7,7.1,8,8.1
param(
    [Parameter(Mandatory)] [string]$Spec,
    [Parameter(Mandatory)] [string[]]$Ids
)
$path = Join-Path $PSScriptRoot "..\.kiro\specs\$Spec\tasks.md"
$text = Get-Content $path -Raw
foreach ($id in $Ids) {
    $pattern = '(?m)^(\s*- )\[ \](\*?) ' + [regex]::Escape($id) + '(\.? )'
    if ($text -match $pattern) {
        $text = [regex]::Replace($text, $pattern, '$1[x]$2 ' + $id + '$3', 1)
        Write-Host "marked $id"
    } else {
        Write-Host "not found or already done: $id"
    }
}
Set-Content -Path $path -Value $text -NoNewline
Write-Host 'EXIT_CODE=0'
