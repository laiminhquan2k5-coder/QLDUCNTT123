# Rebuilds the SRS, the user guide and the test workbook into the submission folder, with their PDFs in the project folder.
# Needs Node.js, Word, Excel and the draw.io desktop app. Usage: powershell -File build.ps1 [-OutDir <pdf folder>] [-DocsDir <docx and xlsx folder>]
#
# Inputs that come from running the app are kept in this folder and refreshed by hand (<app> is ..\BTL_QLDA-main\BTL_QLDA-main):
#   node run_api.mjs <app> api_results.json             results of the API test cases
#   node run_ui.mjs <app> targets.json ui_results.json  results of the UI test cases
#   node shots.mjs <app> shots targets.json             screenshots
#   node make_uc.cjs <dir>, then node gen.mjs <dir>\<name>.json ..\drawio\<name>.drawio   use case diagrams redrawn from the specs
param([string]$OutDir = (Split-Path $PSScriptRoot), [string]$DocsDir = (Join-Path (Split-Path $PSScriptRoot) 'Tài liệu nộp bài cuối kỳ'))
$ErrorActionPreference = 'Stop'
$OutDir = (Resolve-Path $OutDir).Path
$DocsDir = (Resolve-Path $DocsDir).Path
$project = Split-Path $PSScriptRoot
$app = Join-Path $project 'BTL_QLDA-main\BTL_QLDA-main'
$work = Join-Path $env:TEMP 'qldacntt_build'
New-Item -ItemType Directory -Force $work | Out-Null
Push-Location $PSScriptRoot
try {
  function Invoke-Node { node @args; if ($LASTEXITCODE) { throw "node $args failed" } }
  if (-not (Test-Path node_modules)) { npm install; if ($LASTEXITCODE) { throw 'npm install failed' } }

  Invoke-Node check_spec.cjs
  Invoke-Node check_msgs.cjs $app
  Invoke-Node scan_prose.cjs

  Add-Type -AssemblyName System.Drawing
  $drawio = (Get-AppxPackage draw.io.draw.ioDiagrams).InstallLocation + '\app\draw.io.exe'
  foreach ($name in 'uc_srs_dung_chung', 'uc_srs_khach_hang', 'uc_srs_tham_dinh', 'uc_srs_quan_tri') {
    $png = Join-Path $PSScriptRoot "so_do\$name.png"
    # The exporter renders in a window the size of the screen, so a PNG wider than it comes out cut off. Step the scale down until it fits.
    foreach ($scale in 2, 1.5, 1.25, 1) {
      & $drawio --export --format png --scale $scale --border 10 --output $png (Join-Path $project "drawio\$name.drawio") | Out-Null
      $image = [Drawing.Image]::FromFile($png); $width = $image.Width; $image.Dispose()
      if ($width -le 2500) { break }
    }
    if ($width -gt 2500) { throw "$name is too wide to export" }
  }

  $srs = 'QLDACNTT Tài liệu đặc tả nghiệp vụ SRS'
  $guide = 'QLDACNTT Tài liệu hướng dẫn sử dụng'
  $test = 'QLDACNTT Tài liệu kiểm thử'
  Invoke-Node build_srs.cjs "$work\srs.docx"
  .\docx_pdf.ps1 "$work\srs.docx" "$DocsDir\$srs.docx" "$OutDir\$srs.pdf" "$work\srs_report.txt"
  Get-Content "$work\srs_report.txt" -TotalCount 1
  Invoke-Node build_guide.cjs "$work\guide.docx"
  .\docx_pdf.ps1 "$work\guide.docx" "$DocsDir\$guide.docx" "$OutDir\$guide.pdf" "$work\guide_report.txt"
  Get-Content "$work\guide_report.txt" -TotalCount 1
  Invoke-Node build_test.cjs "$DocsDir\$test.xlsx"
  .\xlsx_pdf.ps1 "$DocsDir\$test.xlsx" "$OutDir\$test.pdf"
} finally { Pop-Location }
