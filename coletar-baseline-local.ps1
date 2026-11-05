<#
.SYNOPSIS
  Etapa 00: baseline local, sem modificar código, rotas ou banco de dados.
.EXAMPLE
  .\coletar-baseline-local.ps1 -ProjectRoot 'D:\Projetos\GB DES\acolira-v0.28'
.EXAMPLE
  .\coletar-baseline-local.ps1 -ProjectRoot 'D:\Projetos\GB DES\acolira-v0.28' -RunTypeChecks -RunUnitTests
.NOTES
  O resultado vai para .acolira-backups/architecture-baseline (ignorável pelo Git).
  Não coleta arquivos .env nem valores de configuração; não faz migrations.
  Os testes de integração e E2E NÃO são executados automaticamente.
#>
[CmdletBinding()]
param(
    [string]$ProjectRoot = (Get-Location).Path,
    [switch]$RunTypeChecks,
    [switch]$RunUnitTests,
    [switch]$RunMobileContracts
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$ProjectRoot = (Resolve-Path -LiteralPath $ProjectRoot).Path
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$outputDirectory = Join-Path $ProjectRoot ".acolira-backups\architecture-baseline\$stamp"
New-Item -ItemType Directory -Path $outputDirectory -Force | Out-Null

function Invoke-ShortCommand {
    param([string]$Command, [string[]]$Arguments)
    if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) { return 'NÃO DISPONÍVEL' }
    try {
        $raw = & $Command @Arguments 2>&1
        if ($LASTEXITCODE -ne 0) { return "ERRO (exit $LASTEXITCODE)" }
        return (($raw | Out-String).Trim())
    } catch { return 'ERRO AO CONSULTAR' }
}

function Invoke-OptionalCheck {
    param([string]$Name, [string]$Package, [string]$ScriptName)
    if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
        return [pscustomobject]@{ name=$Name; result='pnpm indisponível' }
    }
    try {
        # Nunca salvar stdout/stderr: alguns testes podem emitir dados de exemplo.
        $null = & pnpm --filter $Package $ScriptName 2>&1
        $code = $LASTEXITCODE
        return [pscustomobject]@{ name=$Name; result=($(if ($code -eq 0) { 'PASS' } else { "FAIL ($code)" })) }
    } catch {
        return [pscustomobject]@{ name=$Name; result='ERRO NA EXECUÇÃO' }
    }
}

Push-Location -LiteralPath $ProjectRoot
try {
    $gitRoot = Invoke-ShortCommand 'git' @('rev-parse','--show-toplevel')
    $gitHead = Invoke-ShortCommand 'git' @('rev-parse','HEAD')
    $gitBranch = Invoke-ShortCommand 'git' @('branch','--show-current')
    $gitStatus = Invoke-ShortCommand 'git' @('status','--short')
    $nodeVersion = Invoke-ShortCommand 'node' @('--version')
    $pnpmVersion = Invoke-ShortCommand 'pnpm' @('--version')

    $files = @(Get-ChildItem -Path @('apps','packages') -Recurse -File -ErrorAction SilentlyContinue |
        Where-Object {
            $_.FullName -notmatch '[\\/](node_modules|dist|\.next|\.expo|coverage|test-results|playwright-report)[\\/]' -and
            $_.FullName -notmatch '(\.env(?:\..*)?|\.pem|\.key|\.p12|\.pfx)$' -and
            $_.FullName -notmatch '(secret|service-account|firebase-adminsdk|credentials)' -and
            $_.FullName -notmatch '(\.bak|\.backup-)' -and
            $_.Extension -in @('.ts','.tsx','.css','.json','.sql','.mjs','.cjs','.js')
        })

    $inventory = foreach ($file in $files) {
        $rel = $file.FullName.Substring($ProjectRoot.TrimEnd('\','/').Length).TrimStart('\','/').Replace('\','/')
        [pscustomobject]@{
            path = $rel
            bytes = $file.Length
            sha256 = (Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
        }
    }
    $inventory | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $outputDirectory 'source-manifest.json') -Encoding UTF8

    $checks = @()
    if ($RunTypeChecks) {
        $checks += Invoke-OptionalCheck 'API TypeScript' '@acolira/api' 'typecheck'
        $checks += Invoke-OptionalCheck 'Web TypeScript' '@acolira/web' 'typecheck'
        $checks += Invoke-OptionalCheck 'Mobile TypeScript' '@acolira/mobile' 'typecheck'
    }
    if ($RunUnitTests) {
        $checks += Invoke-OptionalCheck 'API unit' '@acolira/api' 'test'
        $checks += Invoke-OptionalCheck 'Web unit' '@acolira/web' 'test'
        $checks += Invoke-OptionalCheck 'Mobile push unit' '@acolira/mobile' 'push:test'
    }
    if ($RunMobileContracts) {
        $checks += Invoke-OptionalCheck 'Mobile contracts' '@acolira/mobile' 'contracts'
        $checks += Invoke-OptionalCheck 'Mobile tool renderer' '@acolira/mobile' 'tools:validate'
    }

    $baseline = [ordered]@{
        collectedAt = (Get-Date).ToString('o')
        projectRoot = $ProjectRoot
        git = @{ root=$gitRoot; commit=$gitHead; branch=$gitBranch; status=$gitStatus }
        runtime = @{ node=$nodeVersion; pnpm=$pnpmVersion }
        inventoriedSourceFiles = @($inventory).Count
        checks = @($checks)
        notRun = @('API integration (pode usar banco/migrations)', 'Playwright E2E (exige ambiente isolado)', 'Snapshots visuais autenticados', 'Build e testes em dispositivo físico')
        precautions = @('NENHUM .env lido ou copiado', 'Nenhuma migration executada', 'Nenhuma instalação de dependências efetuada')
    }
    $baseline | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $outputDirectory 'baseline-local.json') -Encoding UTF8
    Write-Host "Baseline salvo em: $outputDirectory"
    if ($gitStatus -ne '') { Write-Warning 'Existem alterações Git preexistentes. Não comece a mover arquivos antes de revisá-las.' }
    if (-not $RunTypeChecks -and -not $RunUnitTests -and -not $RunMobileContracts) {
        Write-Host 'Somente inventário. Passe -RunTypeChecks -RunUnitTests -RunMobileContracts para verificações opcionais.'
    }
} finally {
    Pop-Location
}
