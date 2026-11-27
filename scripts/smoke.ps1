# Checks that the dev server serves the page and transforms the main modules without errors.
param([string]$Base = 'http://127.0.0.1:5173')
$paths = @(
    '/', '/src/main.tsx', '/src/console/GwConsole.tsx', '/src/console/useConsole.ts', '/src/editor/BasicEditor.tsx', '/src/basic/index.ts',
    '/src/studio/Studio.tsx', '/src/studio/ScenePanel.tsx', '/src/studio/PropertiesPanel.tsx', '/src/studio/EventsEditor.tsx',
    '/src/studio/BottomPanel.tsx', '/src/studio/SpriteEditor.tsx', '/src/studio/studio.css', '/src/game/runtime.ts'
)
$failed = 0
foreach ($p in $paths) {
    try {
        $r = Invoke-WebRequest -Uri ($Base + $p) -UseBasicParsing -TimeoutSec 30
        Write-Host ("{0,-36} {1} {2} bytes" -f $p, $r.StatusCode, $r.Content.Length)
    } catch {
        $failed++
        Write-Host ("{0,-36} FAILED: {1}" -f $p, $_.Exception.Message)
    }
}
Write-Host "EXIT_CODE=$failed"
exit $failed
