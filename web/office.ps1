param([string]$InputFile,[string]$PdfFile)
$ErrorActionPreference="Stop"
$word=[IO.Path]::GetExtension($InputFile) -eq '.docx'
$app=$null
$doc=$null
try {
 if ($word) {
   $app=New-Object -ComObject Word.Application
   $app.Visible=$false
   $app.DisplayAlerts=0
   $app.AutomationSecurity=3
   $doc=$app.Documents.Open($InputFile,$false,$true,$false)
   $doc.ExportAsFixedFormat($PdfFile,17)
 } else {
   $app=New-Object -ComObject Excel.Application
   $app.Visible=$false
   $app.DisplayAlerts=$false
   $app.AutomationSecurity=3
   $app.EnableEvents=$false
   $doc=$app.Workbooks.Open($InputFile,0,$true)
   $doc.ExportAsFixedFormat(0,$PdfFile)
 }
} finally {
 if($doc){$doc.Close($false)}
 if($app){$app.Quit()}
}
