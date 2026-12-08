param($src, $docxOut, $pdfOut, $report)
$ErrorActionPreference = 'Stop'
$w = New-Object -ComObject Word.Application
if ($w.Documents.Count -gt 0) { throw "Attached to a Word instance that already has documents open; aborting." }
$w.Visible = $false
$w.DisplayAlerts = 0
try {
  $d = $w.Documents.Open($src, $false, $false, $false)
  foreach ($pass in 1..2) {
    [void]$d.Fields.Update()
    foreach ($t in $d.TablesOfContents) { [void]$t.Update() }
    foreach ($t in $d.TablesOfFigures) { [void]$t.Update() }
    $d.Repaginate()
  }
  $d.SaveAs2($docxOut, 16)
  $d.ExportAsFixedFormat($pdfOut, 17)
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.AppendLine("PAGES: $($d.ComputeStatistics(2))  SECTIONS: $($d.Sections.Count)  TABLES: $($d.Tables.Count)  TOCs: $($d.TablesOfContents.Count)  TOFs: $($d.TablesOfFigures.Count)  OMath: $($d.OMaths.Count)")
  foreach ($t in $d.TablesOfContents) { [void]$sb.AppendLine("TOC paragraphs: $($t.Range.Paragraphs.Count)") }
  foreach ($t in $d.TablesOfFigures) { [void]$sb.AppendLine("TOF paragraphs: $($t.Range.Paragraphs.Count)") }
  $i = 0
  foreach ($p in $d.Paragraphs) {
    $i++
    $r = $p.Range
    if ($r.Information(12)) { continue }
    $t = $r.Text.Trim()
    if ($t.Length -gt 80) { $t = $t.Substring(0, 80) }
    [void]$sb.AppendLine(("{0}|{1}|{2}|pg{3}| {4}" -f $i, $p.Style.NameLocal, $r.ListFormat.ListString, $r.Information(3), $t))
  }
  [IO.File]::WriteAllText($report, $sb.ToString(), [Text.Encoding]::UTF8)
  $d.Close(0)
} finally { $w.Quit() }
