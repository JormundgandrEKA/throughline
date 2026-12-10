# Build Throughline into build\dist\Throughline (Throughline.exe + _internal). Uses the Python that has pywebview and PyInstaller; installs nothing.
#   powershell -ExecutionPolicy Bypass -File build\build.ps1
$ErrorActionPreference = "Stop"
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
python -m PyInstaller --noconfirm --clean --distpath "$here\dist" --workpath "$here\work" (Join-Path $here "throughline.spec")
if (-not (Test-Path "$here\dist\Throughline\Throughline.exe")) { throw "Build did not produce Throughline.exe" }
Write-Host "Throughline: $here\dist\Throughline"
