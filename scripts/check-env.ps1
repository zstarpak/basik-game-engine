# Prints the versions of the tools Basik needs (Node, npm, git).
$ErrorActionPreference = 'Continue'

foreach ($tool in @('node', 'npm', 'git')) {
    $cmd = Get-Command $tool -ErrorAction SilentlyContinue
    if ($null -eq $cmd) {
        Write-Host "$tool : NOT FOUND"
    } else {
        $version = & $tool --version 2>&1
        Write-Host "$tool : $version ($($cmd.Source))"
    }
}
