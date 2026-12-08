param($xlsx, $pdf)
$ErrorActionPreference = 'Stop'
$x = New-Object -ComObject Excel.Application
if ($x.Workbooks.Count -gt 0) { throw "Excel already has workbooks open; aborting." }
$x.Visible = $false; $x.DisplayAlerts = $false
try {
  $wb = $x.Workbooks.Open($xlsx, 0, $true)
  $wb.ExportAsFixedFormat(0, $pdf)
  "sheets: $($wb.Worksheets.Count)"
  $wb.Close($false)
} finally { $x.Quit() }
