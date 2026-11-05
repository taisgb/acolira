# Acolira — Etapa 00: baseline de arquitetura (iniciada)

**Estado:** inventário estático concluído com base nos anexos; **baseline de execução local pendente**.

**Fontes da conferência:** `arq.zip`, `pnpm-workspace.yaml`, `pnpm-lock.yaml` e `.gitignore` fornecidos nesta conversa. Não houve acesso ao repositório Windows em execução, ao Git original, ao banco de dados ou aos ambientes autenticados.

## 1. O que foi executado

- Leitura do índice do ZIP, estrutura dos aplicativos, fontes, configurações, testes e OpenAPI.
- Verificação de 1054 imports relativos por correspondência estática (considerando `.js` apontando para fontes `.ts` sob Node ESM); **0 import relativo não resolvido nesse método**. Isso não substitui o compilador.
- Conferência das referências de CSS declaradas em `apps/web/src/app/globals.css` e de imports diretos de CSS nos arquivos Web.
- Comparação dos **85 specifiers de dependências diretas declaradas** nos manifests de API, Web e Mobile com as entradas correspondentes do `pnpm-lock.yaml`: **0 diferenças de specifier**. Não houve instalação nem resolução real de pacotes.
- Inspeção das configurações do workspace e de `.gitignore`, sem alterá-las.
- Levantamento dos testes por arquivo e das operações declaradas no OpenAPI.
- Cálculo do SHA-256 do ZIP, para identificar o snapshot usado no futuro.

## 2. Inventário do ZIP

| Indicador | Quantidade |
|---|---:|
| Arquivos totais no ZIP | 989 |
| API `src/` | 106 |
| API `migrations/` | 96 arquivos |
| Web `src/` (excluídos backups de nome) | 110 |
| Web `src/styles/` | 42 arquivos CSS |
| Mobile `src/` | 75 |
| Mobile `app/` | 35 arquivos de rota/layout |
| Módulos de API | 20 |
| Caminhos documentados no OpenAPI | 121 |
| Operações documentadas no OpenAPI | 141 |

**API por módulos:** `account`, `admin`, `analytics`, `auth`, `billing`, `care`, `emotional-records`, `emotions`, `entitlements`, `feedback`, `goals`, `invitations`, `notifications`, `password-recovery`, `push-devices`, `relationships`, `reports`, `session-items`, `tools`, `users`.

**Arquivos mais extensos que merecem extração posterior:** `apps/web/src/components/tools.tsx` (1350 linhas); `apps/web/src/components/patient.tsx` (1190); `apps/mobile/src/components/session.tsx` (724); `apps/web/src/components/common.tsx` (518); CSS `11-patient-flows.css` (1380) e `28-patient-tools-tabs.css` (1092). Tamanho, sozinho, não é defeito.

## 3. Referência de testes — existência, não aprovação

| Grupo | Arquivos de testes encontrados | Execução |
|---|---:|---|
| API unitários | 45 | Pendente (ambiente local) |
| API integração | 23 | **Não executar no banco principal** |
| Web unitários | 18 | Pendente (ambiente local) |
| Web Playwright | 17 | Pendente (navegador + ambiente isolado) |
| Mobile Node push | 1 | Pendente |

O número de arquivos **não é número de casos de teste** nem demonstra cobertura efetiva. O script local oferece typecheck, unidades e verificações de contratos como opções; não executa integração nem E2E automaticamente.

## 4. Baseline de estilos

- `globals.css` contém **41 imports relativos de estilos**, todos apontando para arquivos presentes no ZIP.
- Há **1 arquivo de `src/styles/` sem importação direta pelo `globals.css`:** `apps/web/src/styles/30-care-goals-refinement.css`. A busca textual adicional no código Web do snapshot não encontrou referências diretas a ele. **Candidato a estilo órfão**, ainda não autorizado para exclusão.
- `src/components/shell.tsx` também importa `34-patient-goals-navigation.css`, já importado pelo `globals.css`: **ponto de atenção para ordem/cascata**, não erro funcional confirmado.
- Preservar obrigatoriamente a variável de tema `--primary`, tokens de cores e efeitos hover/focus antes de migrar a CSS Modules.

## 5. Reutilização e dependências

Arquivos TypeScript byte a byte iguais entre Web e Mobile, candidatos à futura consolidação (sem movimentação nesta etapa):

- `apps/web/src/lib/goal-weekly-trends.ts` ↔ `apps/mobile/src/lib/goal-weekly-trends.ts`
- `apps/web/src/lib/psychoeducation.ts` ↔ `apps/mobile/src/lib/psychoeducation.ts`
- `apps/web/src/lib/tool-runtime.ts` ↔ `apps/mobile/src/lib/tool-runtime.ts`

- `pnpm-workspace.yaml` já reconhece `apps/*` e `packages/*`. Não precisa ser modificado na Etapa 00.
- O lockfile contém os importers `apps/api`, `apps/web`, `apps/mobile`, `packages/config`, `packages/contracts` e `packages/design-tokens`.
- A pasta `packages/emotion-faces` contém `faces.json`, mas não consta como pacote com `package.json` no ZIP: tratar como asset até decisão explícita.
- A configuração do workspace contém **3 exceções CVE** em `auditConfig.ignoreCves`; a justificativa e a situação atual de cada exceção deverão ser auditadas separadamente. Não alteradas.
- `.gitignore` ignora `docs/` integralmente, inclusive o futuro `docs/architecture/`. É necessário rever essa regra na Etapa 01, ou adotar uma pasta versionada diferente.

## 6. Confidencialidade e integridade

- O ZIP contém **2 arquivos `.env.local`** e backups, além de artefatos `dist/` e arquivos de teste gerados. Os `.env` **não foram lidos, extraídos ou incluídos neste relatório**.
- Não foi possível determinar se há credenciais reais nesses arquivos. Se o ZIP tiver sido compartilhado fora de um ambiente de confiança, revisar as credenciais e rotacioná-las conforme risco.
- Nenhuma migration, alteração de RLS, requisição à API, escrita no banco, checkout ou modificação do código original foi realizada.
- Acesso aos dados por vínculo, permissão do administrador e privacidade de notas devem ser comprovados por testes isolados, não inferidos da estrutura de pastas.

## 7. Pendências para concluir a Etapa 00

| Item | Status | Como fechar |
|---|---|---|
| Commit, branch e árvore de trabalho do Git | Pendente | Executar script no repositório Windows |
| Versão Node e pnpm do Windows | Pendente | Executar script no repositório Windows |
| Checks de API/Web/Mobile | Pendente | `-RunTypeChecks` |
| Testes unitários API/Web/Mobile | Pendente | `-RunUnitTests` |
| Verificações de contratos e motor de ferramentas Mobile | Pendente | `-RunMobileContracts` |
| Evidência visual 320 / 390 / 768 / 1366 px | Pendente | Capturas em ambiente isolado, sem dados clínicos reais |
| Testes integração e isolamento RLS | Pendente | Banco de testes descartável; nunca principal |
| Fluxos reais em dispositivo Android / iOS | Pendente | Homologação controlada, sem efeito na produção |

**Resultado da Etapa 00 nesta conversa:** baseline estático concluído; **Etapa 00 ainda não encerrada**, pois validação do repositório e capturas/testes em execução exigem o ambiente local.

## 8. Arquivos entregues

- `baseline-estatico.json`: inventário e análise de imports/CSS/duplicação.
- `rotas-openapi.json`: lista de endpoints documentados para comparar antes/depois.
- `auditar_snapshot.py`: script reproduzível da conferência estática do ZIP (executado aqui).
- `coletar-baseline-local.ps1`: script local seguro com checks opt-in e saída ignorável pelo Git.

**SHA-256 `arq.zip`:** `54fe54822a102c5f5118621eb3830c363fa22030ff65c2bc5cd45f24e7619612`.
