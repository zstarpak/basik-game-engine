# Starts the Vite dev server (long-running; stop it with Ctrl+C or from the process list).
Set-Location (Join-Path $PSScriptRoot '..')
& npx vite --host 127.0.0.1 --port 5173 --strictPort
