# Re-scan the library and print a status summary (Windows PowerShell twin of refresh.sh).
# Usage: powershell -ExecutionPolicy Bypass -File scripts\refresh.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

python server\scan.py

Write-Host "---"
try {
    Invoke-RestMethod -Uri "http://127.0.0.1:8765/api/health" -TimeoutSec 2 | Out-Null
    Invoke-RestMethod -Uri "http://127.0.0.1:8765/api/rescan" -Method Post -TimeoutSec 5 | Out-Null
    Write-Host "hub server: manifest refreshed"
} catch {
    Write-Host "hub server: not running (start with: python server\serve.py)"
}
