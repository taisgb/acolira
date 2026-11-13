# Plano incremental de modernização

APROVADO: Web primeiro em `feat/web-modernization`; Mobile depois, em branch própria a definir, adotando o modelo consolidado. Não migrar todo o frontend de uma vez. A [matriz de compartilhamento](SHARED-RESOURCES.md) vale desde o início.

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
| W5 | Conta, auth e admin | Extrações pequenas após estabilizar sessão/layout | Recuperação, convites, sessões, assinatura e permissões | Segurança e contratos preservados; rollback do patch |
| W6 | Consolidação | Remover legado somente com consumidores verificados; medir bundle | Build, acessibilidade, integração e visual | Padrão documentado e testado antes da fase Mobile |

CSS migra por componente/consumidor. Sidebar não deve mudar DOM, roteamento e estilo simultaneamente. Não copiar manifestos antigos da branch paralela sobre atualizações de segurança. Contratos e regras do monitoramento permanecem fora do redesign.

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
| Assets | Fonte/consumidor conhecidos; URLs, emails CID e recursos de build preservados |

Preservar gates existentes da [CI](../../.github/workflows/ci.yml); sua presença não comprova aprovação da execução. Scripts de build, typegen, geradores e alguns testes escrevem arquivos ou alteram infraestrutura; distinguir inspeção estática de execução autorizada.

## Reversão e coordenação

- Entregas pequenas, com mudança de comportamento separada de movimentação estrutural.
- Não editar migrations históricas para reverter UI; não usar rollback de banco como estratégia de reversão visual.
- Preservar adaptadores e aliases enquanto houver consumidores.
- Registrar os arquivos compartilhados com trabalhos paralelos antes de editar. Havendo conflito, interromper a edição desses arquivos e coordenar.
- Dependência compartilhada só muda com evidência de compatibilidade Web/Mobile. Não integrar uma quebra ao Mobile e postergar a correção para a fase seguinte.
- Sem merge, commit, push ou implementação autorizados apenas por este documento.
