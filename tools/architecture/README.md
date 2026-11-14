# Documentação arquitetural oficial do Acolira

Decisão formalizada em 13/11/2026, na branch `feat/web-modernization`.
Web, Admin e Mobile seguem Feature-Based + Screens, com implementações específicas e compartilhamento controlado. Atualização sobre `ddd3bc3`: arquitetura-alvo com quatro aplicações (`web`, `admin`, `mobile`, `api`); `apps/admin` ainda não existe. A modernização Web continua sendo o foco da branch.

## Índice e responsabilidade dos documentos

| Documento | Assunto canônico |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Monorepo, aplicações, camadas e dependências |
| [WEB-ARCHITECTURE.md](WEB-ARCHITECTURE.md) | Next.js, composição, features e CSS Modules |
| [ADMIN-ARCHITECTURE.md](ADMIN-ARCHITECTURE.md) | Admin independente, sessão, publicação e compatibilidade das rotas |
| [MOBILE-ARCHITECTURE.md](MOBILE-ARCHITECTURE.md) | Expo Router, arquitetura-alvo e estilos nativos |
| [SHARED-RESOURCES.md](SHARED-RESOURCES.md) | Matriz de compartilhamento e fronteiras dos pacotes |
| [DESIGN-SYSTEM.md](DESIGN-SYSTEM.md) | Quiet Clinical, semântica e personalização |
| [ASSET-GOVERNANCE.md](ASSET-GOVERNANCE.md) | Fontes, derivados, variantes e compatibilidade |
| [MIGRATION-PLAN.md](MIGRATION-PLAN.md) | Ondas, validação, aceite e reversão |
| [RISK-REGISTER.md](RISK-REGISTER.md) | Evidências, pendências e mitigações |
| [DECISIONS.md](DECISIONS.md) | Decisões aprovadas e decisões ainda pendentes |
| [STABILIZATION.md](STABILIZATION.md) | Encerramento: validações atuais, proveniência e proposta de commits |
| [stabilization-files.json](stabilization-files.json) | Lista completa de arquivos pendentes, origens e grupos de commit propostos |
| [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md) | Resultado, métricas, testes, riscos e estado Git desta execução |
| [WEB-TREE.md](WEB-TREE.md) | Árvore real e completa dos arquivos da aplicação Web, sem artefatos ignorados |
| [GLOBAL-STYLE-EXCEPTIONS.md](GLOBAL-STYLE-EXCEPTIONS.md) | Folhas globais residuais e sua política de compatibilidade |

Esta coleção orienta a modernização futura. O [ARCHITECTURE.md da raiz](../../ARCHITECTURE.md), os relatórios anteriores e a seção histórica abaixo permanecem como registros de seus respectivos baselines. Divergências históricas não autorizam alterar contratos em produção.

**Convenção:** FATO = observado nas auditorias; APROVADO = requisito autorizado; PROPOSTA = desenho ainda não implementado; PENDENTE = depende de decisão ou validação. Estruturas-alvo não afirmam que os arquivos já existem. O registro de riscos não constitui homologação de segurança.

`tools/architecture/` é versionável. `docs/` permanece ignorada; nenhuma mudança nessa política foi realizada. Não armazenar segredos, capturas de pacientes ou dumps nesta coleção.

## Ferramenta histórica — instruções preservadas

O texto abaixo descreve a ferramenta existente. Apesar da expressão histórica “somente leitura”, ela escreve relatórios em `.acolira-backups`; sua execução não faz parte de uma auditoria com proibição de escrita.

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
