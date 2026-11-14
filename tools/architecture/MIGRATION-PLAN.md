# Plano incremental de modernização

APROVADO: Web primeiro em `feat/web-modernization`; Mobile depois, em branch própria a definir, adotando o modelo consolidado. Não migrar todo o frontend de uma vez. A [matriz de compartilhamento](SHARED-RESOURCES.md) vale desde o início.

Atualização sobre `ddd3bc3`: Admin independente é direção aprovada, com extração em etapa específica e branch própria a definir. A branch atual continua focada na modernização Web; não cria Admin nem antecipa sidebar/Home por causa desta decisão. O início da extração e sua posição em relação à fase Mobile dependem de autorização e capacidade, preservando Web primeiro e Mobile posteriormente.

## Trilhas independentes

Correções P1 de segurança operacional são registradas em [RISK-REGISTER.md](RISK-REGISTER.md). Exigem escopo próprio; não contam como primeira implementação visual e não autorizam refatorar o Mobile. Não executar testes que alterem banco/roles sem infraestrutura exclusiva comprovada.

## Ondas Web

| Onda | Objetivo e áreas | Pré-requisito / mudança | Risco e teste | Aceite / reversão |
|---|---|---|---|---|
| W0 | Baseline e fronteiras | Usar auditorias; mapear consumidores dos arquivos a mudar, sem nova auditoria geral | Drift de branches; registrar estado inicial | Escopo isolado; nenhuma mudança funcional |
| W1 | Fundamentos, gerador e shell | Alinhar `components.json` com shared/ui; delimitar sidebar curva e aparência local antes de integrar | Rotas, foco, drawer, compacto, tema e versões | Navegação preservada; reverter patch de infraestrutura visual |
| W2 | Home profissional | Extrair blocos de `ProfessionalDashboard`, CSS colocado e composição aprovada | Feed, indicadores, plano, vazio/erro, responsividade e consumidores cruzados | Primeira tela visual completa aprovada; reverter somente Home/estilos migrados |
| W3 | Profissional | Pacientes/perfil, convites, biblioteca e espaço, uma feature por vez | Abas, vínculo, ações e tema | Mesmas URLs/contratos; reversão individual |
| W4 | Paciente | Home, registros, histórico, notas, ferramentas e metas | Rascunhos, mídia, compartilhamento e acesso | Sem perda de dados; reversão por fluxo |
| W5 | Conta e auth Web | Extrações pequenas após estabilizar sessão/layout; Admin atual permanece compatível | Recuperação, convites, sessões, assinatura e permissões | Segurança e contratos preservados; rollback do patch |
| W6 | Consolidação Web | Remover legado somente com consumidores verificados; Admin aguarda sua etapa; medir bundle | Build, acessibilidade, integração e visual | Padrão documentado e testado antes da fase Mobile; nenhuma remoção administrativa antecipada |

CSS migra por componente/consumidor. Sidebar não deve mudar DOM, roteamento e estilo simultaneamente. Não copiar manifestos antigos da branch paralela sobre atualizações de segurança. Contratos e regras do monitoramento permanecem fora do redesign.

FATO: a fundação W1A consta em `ddd3bc3` (aliases, boundaries e convenção de CSS Modules). Na validação anterior, lint e 24 testes passaram; typecheck permaneceu com três módulos nativos ausentes, reproduzidos no baseline, e Vitest avisou sobre handles no encerramento. Esse histórico não é uma nova execução nem autoriza considerar os gates globais aprovados.

## Etapa específica de extração Admin

Arquitetura, matriz inicial de URLs e segurança: [ADMIN-ARCHITECTURE.md](ADMIN-ARCHITECTURE.md). A implementação exige autorização própria; não se mistura ao redesign Web ou a correções P1. Nomes das branches e cronograma continuam pendentes.

| Etapa | Trabalho futuro | Gate para avançar / reversão |
|---|---|---|
| A0 — Preparar | Registrar origem/rota/consumidor/owner, inclusive `/app` e conta ADMIN, links de recuperação, dependências de auth/BFF/CSS e deploy atual | Aprovar mapa de compatibilidade, política de sessão/MFA/cookies e responsabilidades; não remover nada |
| A1 — Fundação própria | Criar app em branch dedicada, scripts pnpm, configuração Next proposta, aliases/boundaries locais, build/CI/deploy independentes | Publicação de homologação sem substituir Web; rollback somente do novo artefato |
| A2 — Autenticação | Validar login ADMIN/MFA, refresh, expiração, logout/revogação e recuperação na nova origem | Testes positivos e negativos de papel, sessão, MFA, cookie, Origin/CSRF e redirect; falha mantém origem antiga |
| A3 — Leituras | Migrar dashboard, listagens, financeiro e operação por feature | Paridade por rota, filtros/paginação e acesso direto; não ampliar dados retornados nem cachear conteúdo privado |
| A4 — Ações | Migrar gestão, convites/Beta e feedback com revelação/retenção conforme contratos atuais | Auditoria, erros e confirmações preservados; nenhum duplo envio, mudança de regra ou bypass MFA/RLS |
| A5 — Corte gradual | Habilitar rota/coorte aprovada; atualizar links e encaminhamento de forma reversível | Login independente validado; coexistência sem copiar tokens/cookies; preservar links antigos e plano de rollback |
| A6 — Retirada | Encerrar compatibilidade após janela e aceite; só então remover rotas/código/CSS/BFF administrativos Web sem consumidores | Web, Admin, Mobile e API aprovados; remover confiança legada somente quando não for mais necessária; manter release anterior |

Gates Admin incluem lint, typecheck, unitários, boundaries entre aplicações, build independente, E2E em ambiente apropriado, acessibilidade e testes de API com acesso negado. Validar MFA incorreto/ausente, conta bloqueada, sessão expirada/revogada, usuário comum, logout entre abas, 429/503 e operação repetida. Pacotes comuns exigem validação de todos os consumidores afetados. Infraestrutura integrada deve ser dedicada e comprovada; não executar agora.

Até A5 validada, manter rotas e implementação administrativas atuais. Mesmo após corte, retirar somente o que passou pela janela de compatibilidade e A6. Falha deve permitir voltar ao fluxo antigo com novo login, sem rollback de banco, relaxamento de segurança ou encaminhamento de credenciais. Mudanças necessárias em API/infra devem ser compatíveis e aprovadas separadamente; a extração não as autoriza implicitamente.

## Fase Mobile

Antes de abrir a fase: confirmar Web consolidada, dependências compartilhadas compatíveis e baseline Mobile atual. Não copiar detalhes DOM/CSS da Web.

1. Preparar branch própria, vocabulário de domínios, consumidores e critérios nativos.
2. Consolidar fronteiras shared, primitivas e colocação de estilos, sem redesenho global.
3. Migrar Home/dashboard e listagens/convites por feature.
4. Migrar perfil/personalização, histórico/registros e depois metas/ferramentas/notas, preservando contratos.
5. Tratar autenticação e integrações nativas em lotes pequenos e específicos.
6. Validar distribuição e retirar adaptadores após comprovar ausência de consumidores.

PROPOSTA: a ordem pode ser ajustada conforme o baseline da fase Mobile. Cada feature exige entrada de rota preservada, testes existentes, comparação funcional/visual e reversão independente. Variantes `.native/.web` só são consolidadas se houver equivalência demonstrada.

## Gates e critérios de aceite

| Área | Critério |
|---|---|
| Organização | Screens nas features; shared não importa features; nenhuma implementação cruzada entre apps |
| Estilos | CSS Modules colocados Web; StyleSheet/estilos colocados Mobile; fundamentos globais limitados |
| Pacotes | Alterações aditivas durante Web; consumidores Mobile existentes permanecem compatíveis |
| Navegação | Acesso direto, SPA, deep links, perfil, foco, drawer/tabs e retorno preservados |
| Dados | Sem mudança de consentimento, vínculo, autorização, regra clínica ou contrato do monitoramento |
| Sessão/mídia | Troca de conta, logout, resultado tardio e limpeza de recursos validados |
| Visual | Quiet Clinical, nomes longos, zoom, contraste, movimento reduzido e temas suportados |
| Web | Typecheck/lint, testes direcionados, build, E2E e comparação renderizada em ambiente apropriado |
| Mobile | Testes de lógica, typecheck, contratos e dispositivo; áudio, biometria, notificações e permissões quando afetados |
| Admin | Sessão/MFA/cookies isolados, autorização API/RLS preservada, paridade de rotas, recuperação e publicação/rollback próprios antes de retirar legado |
| Assets | Fonte/consumidor conhecidos; URLs, emails CID e recursos de build preservados |

Preservar gates existentes da [CI](../../.github/workflows/ci.yml); sua presença não comprova aprovação da execução. Scripts de build, typegen, geradores e alguns testes escrevem arquivos ou alteram infraestrutura; distinguir inspeção estática de execução autorizada.

## Reversão e coordenação

- Entregas pequenas, com mudança de comportamento separada de movimentação estrutural.
- Não editar migrations históricas para reverter UI; não usar rollback de banco como estratégia de reversão visual.
- Preservar adaptadores e aliases enquanto houver consumidores.
- Registrar os arquivos compartilhados com trabalhos paralelos antes de editar. Havendo conflito, interromper a edição desses arquivos e coordenar.
- Dependência compartilhada só muda com evidência de compatibilidade Web/Mobile. Não integrar uma quebra ao Mobile e postergar a correção para a fase seguinte.
- Sem merge, commit, push ou implementação autorizados apenas por este documento.

## Checkpoint executado — 14/11/2026

A execução integral autorizada aproveitou a fundação e a sidebar já integradas. Sessão/fuso, resolução de screens, frame/topbar, navegação, drawer, diálogos, colocação de estilos, aparência e governança de assets receberam implementação. Fachadas sem consumidores e folhas vazias/substituídas foram retiradas; manifestos registram a proveniência. Os números finais e os testes estão no registro de implementação, substituindo o resultado histórico de módulos nativos ausentes como descrição do ambiente atual.

As folhas globais residuais constituem exceções explícitas de compatibilidade, sem autorização para novas regras de tela. Concluir sua retirada exige validar consumidores transversais e comparar estados visuais. A nova composição de produto da Home, a extração Admin, a migração Mobile e as correções operacionais P1 continuam trilhas distintas; não foram executadas como efeito colateral.

Antes de integrar: revisão humana do diff e da aparência; confirmar base estável do usuário; repetir gates no checkout final; aprovar ambiente integrado dedicado. Reversão deve reverter o patch de cada responsabilidade e suas referências juntos, preservando a base do usuário e URLs dos assets. Nenhum commit/merge/push realizado.
