# Sets the commit author for THIS repository only (.git/config). Global git config is not touched.
# Usage: scripts/git-identity.ps1 -Name "Ali Raza" -Email "you@example.com"
param(
    [Parameter(Mandatory)] [string]$Name,
    [Parameter(Mandatory)] [string]$Email
)
Set-Location (Join-Path $PSScriptRoot '..')
& git config --local user.name $Name
& git config --local user.email $Email
Write-Host "local user.name:  $(& git config --local user.name)"
Write-Host "local user.email: $(& git config --local user.email)"
Write-Host "global user.name: $(& git config --global user.name 2>&1)"
Write-Host 'EXIT_CODE=0'
