# Pre-generate real video thumbnails (Windows twin of thumbs.sh).
# Usage: powershell -ExecutionPolicy Bypass -File scripts\thumbs.ps1 [--force] [--jobs N]
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

python server\thumbs.py @args
