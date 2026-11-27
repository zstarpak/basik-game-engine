# Shows the latest published version, required Node range and peer deps
# of each dependency we plan to pin.
param(
    [string[]]$Packages = @(
        'react', 'react-dom', '@types/react', '@types/react-dom',
        'vite', '@vitejs/plugin-react', 'typescript@6',
        'vitest', 'fast-check', 'jsdom', '@testing-library/react',
        'zustand', 'react-resizable-panels', 'dockview-react',
        'codemirror', '@codemirror/language', '@codemirror/state', '@codemirror/view',
        '@codemirror/autocomplete', '@codemirror/lint', '@lezer/highlight',
        'idb', 'fflate', '@playwright/test', 'chrome-devtools-mcp'
    )
)

foreach ($pkg in $Packages) {
    $version = (& npm view $pkg version 2>&1 | Select-Object -Last 1)
    $engines = (& npm view $pkg engines.node 2>&1 | Select-Object -Last 1)
    $peers = (& npm view $pkg peerDependencies --json 2>&1) -join ' '
    Write-Host ("{0,-26} {1,-24} node: {2}" -f $pkg, $version, $engines)
    if ($peers.Trim()) { Write-Host ("{0,-26} peers: {1}" -f '', $peers) }
}
