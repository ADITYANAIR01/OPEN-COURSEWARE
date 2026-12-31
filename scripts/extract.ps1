# Extract downloaded course-material ZIPs into sibling site/ folders (Windows twin of extract.sh).
# Safe to re-run: already-extracted folders are skipped.
# Usage: powershell -ExecutionPolicy Bypass -File scripts\extract.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

$count = 0
$zips = @()
$zips += Get-ChildItem -Recurse -Filter *.zip -Path library -ErrorAction SilentlyContinue |
    Where-Object { $_.Directory.Name -eq "materials" -or $_.Directory.Parent.Parent.Name -eq "library" }
foreach ($z in $zips) {
    $d = Join-Path $z.Directory.FullName "site"
    if (Test-Path $d) { continue }
    Write-Host "extract: $($z.FullName) -> $d"
    New-Item -ItemType Directory -Path $d -Force | Out-Null
    try {
        Expand-Archive -Path $z.FullName -DestinationPath $d -Force
        $count++
    } catch {
        Write-Host "  !! failed (partial download?): $($z.FullName)" -ForegroundColor Red
    }
}

Write-Host "extracted $count archive(s)"
python server\scan.py
