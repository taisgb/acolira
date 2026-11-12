# Etapa 01 — Mapa de dependências do Acolira

Ferramenta de auditoria **somente leitura** para executar dentro da branch `refactor/acolira-architecture`.

## Instalação

Copie esta pasta `tools/architecture/` para `D:\Projetos\GB DES\acolira-v0.28\tools\architecture\`.

## Execução (PowerShell, raiz do projeto)

```powershell
node .\tools\architecture\map-dependencies.mjs
```

O script gera dois arquivos em `.acolira-backups/architecture-baseline/etapa01-dependencies-AAAAMMDD-HHMMSS/`:

- `dependencies.json`: dependências e consumidores diretos de arquivos prioritários, exports e referências CSS.
- `MAPA-DEPENDENCIAS.md`: visão resumida para revisão.

A geração só escreve em `.acolira-backups`, já ignorado pelo Git; não toca em arquivos-fonte, banco, CSS, dependências ou variáveis de ambiente.

## Verificação

```powershell
$ultimo = Get-ChildItem ".\.acolira-backups\architecture-baseline\etapa01-dependencies-*" -Directory |
  Sort-Object LastWriteTime -Descending | Select-Object -First 1
Get-Content (Join-Path $ultimo.FullName "MAPA-DEPENDENCIAS.md") -TotalCount 45
```

**Limites:** análise estática por expressões regulares, não valida semântica de imports dinâmicos. O número de consumidores pode diferir do snapshot anterior. Repetir o baseline e fazer testes de integração/visuais antes de mover componentes.
