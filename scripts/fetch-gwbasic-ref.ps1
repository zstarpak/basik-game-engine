# Downloads Microsoft's MIT-licensed GW-BASIC source (1983) as a behaviour reference.
# It goes OUTSIDE the Basik repo (d:\LLM\gwbasic-ref) so it is never committed or copied.
# Usage: scripts/fetch-gwbasic-ref.ps1 [-Search pattern] [-Files 'MATH1.ASM','MATH2.ASM'] [-Context 6]
param(
    [string]$Search = '',
    [string[]]$Files = @('*.ASM'),
    [int]$Context = 6
)

$ref = Join-Path (Split-Path (Resolve-Path (Join-Path $PSScriptRoot '..')).Path -Parent) 'gwbasic-ref'

if (-not (Test-Path (Join-Path $ref '.git'))) {
    Write-Host "Cloning microsoft/GW-BASIC into $ref"
    & git clone --depth 1 https://github.com/microsoft/GW-BASIC.git $ref
    if ($LASTEXITCODE -ne 0) { Write-Host "EXIT_CODE=$LASTEXITCODE"; exit $LASTEXITCODE }
}

if ($Search) {
    $targets = foreach ($f in $Files) { Get-ChildItem -Path $ref -Filter $f -File }
    $targets | Select-String -Pattern $Search -Context $Context | ForEach-Object {
        Write-Host "----- $($_.Filename):$($_.LineNumber)"
        $_.Context.PreContext | ForEach-Object { Write-Host "  $_" }
        Write-Host "> $($_.Line)"
        $_.Context.PostContext | ForEach-Object { Write-Host "  $_" }
    }
} else {
    Get-ChildItem $ref -File | Select-Object Name, Length | Format-Table -AutoSize | Out-String | Write-Host
}
Write-Host 'EXIT_CODE=0'
