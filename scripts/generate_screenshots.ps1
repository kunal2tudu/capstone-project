# High-Resolution UI Screenshot Generator for Stitch AI
$ErrorActionPreference = "Stop"

$chrome = "C:\Program Files\Google\Chrome\Application\chrome.exe"
$outDir = "d:\capstone project\screenshots"
if (!(Test-Path $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }

$views = @(
  @{ name = "01_landing_page_3d_earth.png"; url = "file:///D:/capstone%20project/index.html?view=landing" },
  @{ name = "02_cadastral_map_main_workspace.png"; url = "file:///D:/capstone%20project/index.html?view=map" },
  @{ name = "03_parcel_inspector_drawer.png"; url = "file:///D:/capstone%20project/index.html?view=parcel" },
  @{ name = "04_ulpin_minting_modal.png"; url = "file:///D:/capstone%20project/index.html?view=modal" },
  @{ name = "05_pan_india_location_inspector.png"; url = "file:///D:/capstone%20project/index.html?view=location" },
  @{ name = "06_cadastral_registry_table.png"; url = "file:///D:/capstone%20project/index.html?view=registry" }
)

Write-Host "Generating 6 High-Res UI Screenshots for Stitch AI..."

foreach ($v in $views) {
  $tempFile = "$env:TEMP\" + $v.name
  $targetFile = "$outDir\" + $v.name
  
  Write-Host "Capturing $($v.name)..."
  $proc = Start-Process -FilePath $chrome -ArgumentList @(
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--allow-file-access-from-files",
    "--window-size=1920,1080",
    "--virtual-time-budget=3500",
    "--screenshot=$tempFile",
    $v.url
  ) -PassThru -Wait -NoNewWindow

  if (Test-Path $tempFile) {
    Move-Item -Force $tempFile $targetFile
    $sz = [math]::Round((Get-Item $targetFile).Length / 1024, 1)
    Write-Host "Saved $targetFile ($sz KB)"
  } else {
    Write-Warning "Failed to capture $($v.name)"
  }
}

Write-Host "All UI screenshots captured successfully in $outDir!"
