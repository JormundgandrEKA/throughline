# Zip the built program as a portable package: build\dist\Throughline-<version>-windows.zip (run build.ps1 first).
#   powershell -ExecutionPolicy Bypass -File build\package.ps1
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $here
$dist = Join-Path $here "dist\Throughline"
if (-not (Test-Path (Join-Path $dist "Throughline.exe"))) { throw "Build first: build\build.ps1" }
$version = (Select-String -Path (Join-Path $root "throughline\__init__.py") -Pattern '__version__ = "([^"]+)"').Matches[0].Groups[1].Value
$stage = Join-Path $here "work\package\Throughline"
if (Test-Path (Split-Path $stage)) { Remove-Item -Recurse -Force (Split-Path $stage) }
New-Item -ItemType Directory -Force $stage | Out-Null
Get-ChildItem $dist -Force | Where-Object { $_.Name -ne "workspace" } | Copy-Item -Destination $stage -Recurse -Force
Copy-Item (Join-Path $root "README.md"), (Join-Path $root "LICENSE") $stage
# the feature notes and the evaluation table that ship beside the program
foreach ($f in "CAPACITY.md", "IMPLEMENTATION.md", "OPERATIONS.md", "PROTOCOL.md", "SIMULATION.md", "holdout22.csv") { Copy-Item (Join-Path $root "docs\$f") $stage }
# pypdf is bundled for reading PDF tables; its licence travels with it
$pypdf = Get-ChildItem -Recurse -Filter "LICENSE*" (Join-Path $dist "_internal") | Where-Object { $_.FullName -match "pypdf" } | Select-Object -First 1
if (-not $pypdf) { $pypdf = Get-ChildItem -Recurse -Filter "LICENSE*" (Join-Path $root ".venv\Lib\site-packages") -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match "pypdf-" } | Select-Object -First 1 }
if ($pypdf) { Copy-Item $pypdf.FullName (Join-Path $stage "pypdf-LICENSE.txt") } else { Write-Warning "pypdf licence not found" }
$zip = Join-Path $here "dist\Throughline-$version-windows.zip"
if (Test-Path $zip) { Remove-Item -Force $zip }
Compress-Archive -Path $stage -DestinationPath $zip -CompressionLevel Optimal
Write-Host "Portable package: $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"
