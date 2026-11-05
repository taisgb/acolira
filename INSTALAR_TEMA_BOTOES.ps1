param(
  [Parameter(Mandatory=$true)][string]$ProjectPath,
  [switch]$CheckOnly
)
$ErrorActionPreference = 'Stop'
$rel = 'apps/mobile/src/components/tool-field.tsx'
$originalSha = 'BF259D48284AFFAF66E8734AA888EA17BB5F3480700474DC046902C3217303B6'
$updatedSha = '90A350B91F5D9F7E8284A77C88E01B404761232D589BC81639B3613D250C53E6'
$source = Join-Path $PSScriptRoot $rel
$dest = Join-Path $ProjectPath $rel
if (-not (Test-Path -LiteralPath $ProjectPath -PathType Container)) {
  throw "Projeto nao encontrado: $ProjectPath"
}
if (-not (Test-Path -LiteralPath $source -PathType Leaf)) {
  throw "Patch incompleto: $rel"
}
if (-not (Test-Path -LiteralPath $dest -PathType Leaf)) {
  throw "Arquivo original nao encontrado: $rel. Nada foi alterado."
}
$sourceSha = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash.ToUpperInvariant()
if ($sourceSha -ne $updatedSha) {
  throw "Arquivo do pacote nao corresponde ao hash verificado. Nada foi alterado."
}
$localSha = (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash.ToUpperInvariant()
if ($localSha -eq $updatedSha) {
  Write-Host 'O componente ja esta atualizado. Nenhuma alteracao necessaria.'
  exit 0
}
if ($localSha -ne $originalSha) {
  throw "Arquivo local diferente da base revisada: $rel`nNada foi alterado. Envie a versao atual deste arquivo para adaptar o patch sem sobrescrever mudancas."
}
Write-Host "Compativel: $rel"
if ($CheckOnly) {
  Write-Host 'CheckOnly: nenhuma alteracao realizada.'
  exit 0
}
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backupDir = Join-Path $ProjectPath ('.acolira-backups/tema-botoes-' + $stamp)
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$backup = Join-Path $backupDir 'tool-field.tsx'
Copy-Item -LiteralPath $dest -Destination $backup -ErrorAction Stop
if ((Get-FileHash -LiteralPath $backup -Algorithm SHA256).Hash.ToUpperInvariant() -ne $originalSha) {
  throw 'Backup nao passou na verificacao SHA-256. Nada foi alterado.'
}
Copy-Item -LiteralPath $source -Destination $dest -Force -ErrorAction Stop
if ((Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash.ToUpperInvariant() -ne $updatedSha) {
  Copy-Item -LiteralPath $backup -Destination $dest -Force
  throw 'Falha na validacao apos copiar. Arquivo original restaurado.'
}
Write-Host "Atualizado: $rel"
Write-Host "Backup: $backup"
Write-Host 'Nenhum outro arquivo foi alterado.'
