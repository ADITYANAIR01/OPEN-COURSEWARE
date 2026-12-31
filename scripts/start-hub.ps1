# Start the hub server in the background and open the browser (Windows).
# Optional: drop a shortcut to this file in shell:startup to auto-start at login.
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$running = $false
try {
    Invoke-RestMethod -Uri "http://127.0.0.1:8765/api/health" -TimeoutSec 2 | Out-Null
    $running = $true
} catch { $running = $false }

if (-not $running) {
    Start-Process -FilePath "python" -ArgumentList "server\serve.py" -WindowStyle Minimized
    Start-Sleep -Seconds 2
    Write-Host "hub server starting…"
} else {
    Write-Host "hub server already running"
}
Start-Process "http://127.0.0.1:8765"
