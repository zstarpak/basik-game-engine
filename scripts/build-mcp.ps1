# Builds the Basik MCP server to dist-mcp/basik-mcp.mjs and checks it answers "initialize" and "tools/list".
Set-Location (Join-Path $PSScriptRoot '..')
& npx vite build --config vite.mcp.config.ts
if ($LASTEXITCODE -ne 0) { Write-Host "EXIT_CODE=$LASTEXITCODE"; exit $LASTEXITCODE }

$requests = @(
    '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"check","version":"1"}}}',
    '{"jsonrpc":"2.0","id":2,"method":"tools/list"}',
    '{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"run_basic","arguments":{"program":"10 PRINT \"HELLO FROM BASIK\""}}}'
) -join "`n"
$out = $requests | & node dist-mcp/basik-mcp.mjs 2>$null
$out | ForEach-Object { if ($_.Length -gt 200) { $_.Substring(0, 200) + '...' } else { $_ } }
$ok = ($out -join "`n") -match 'HELLO FROM BASIK'
Write-Host ("smoke test: " + $(if ($ok) { 'passed' } else { 'FAILED' }))
$code = if ($ok) { 0 } else { 1 }
Write-Host "EXIT_CODE=$code"
exit $code
