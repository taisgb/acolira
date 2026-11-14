# Exceções globais Web

Registro de compatibilidade de 14/11/2026. Não é autorização para novas regras específicas de telas. Os componentes migrados têm CSS Modules canônicos; marcadores de integração permanecem até comprovar seus consumidores transversais. Seletores aparentemente residuais não são declarados sem uso somente por ausência de um import.

A contagem inclui tokens gerados e regras preservadas. Cada redução futura deve atualizar consumidor, módulo e teste, sem duplicar a declaração nem remover estilos de outros fluxos. A aprovação de extração Admin não antecipa remoção de suas classes atuais.

| Arquivo | Linhas | Razão da preservação |
|---|---:|---|
| 00-foundations.css | 211 | Reset, elementos HTML, tipografia, escalas, aliases semânticos e utilitários transversais. |
| 01-layout.css | 184 | Fundamentos compartilhados de conteúdo/grid/avatar e compatibilidade de primitivas ainda usadas em múltiplas telas. |
| 02-professional-dashboard.css | 7 | Compatibilidade de uma variante emocional dinâmica e busca compartilhada; não adicionar apresentação nova. |
| 03-patient-foundations.css | 106 | Seletores transversais históricos de paciente; consumidores e estados compostos preservados. |
| 04-account-billing.css | 45 | Compatibilidade de elementos compartilhados/legados de conta, assinatura e administração. |
| 05-layout-responsive.css | 132 | Breakpoints, limites de conteúdo, tipografia e compatibilidade responsiva transversal. |
| 06-professional-space.css | 180 | Identidade/ações públicas e slots compartilhados entre acesso, paciente e prévia profissional. |
| 07-admin.css | 151 | Classes comuns das telas administrativas durante a coexistência; extração Admin separada. |
| 09-feedback-library.css | 145 | Acessibilidade e animação compartilhada de skeletons; compatibilidade de feedback/biblioteca. |
| 10-account-settings.css | 56 | Compatibilidade de classes internas históricas de configurações; novas declarações ficam no módulo. |
| 11-patient-flows.css | 246 | Layout transversal de paciente/notas/registro e seletores compostos com outros módulos. |
| 12-professional-patients.css | 200 | Compatibilidade entre listagem, perfil e subpáginas profissionais. |
| 13-patient-history-tools.css | 199 | Menus, registros e controles compartilhados entre histórico/notas/ferramentas. |
| 14-auth-invitations.css | 17 | Compatibilidade residual de ações de convite/autenticação; layouts ativos estão colocados. |
| 15-shared-states.css | 52 | Animação de skeletons e estado de bootstrap do workspace, sem dados de domínio. |
| 16-accessibility-responsive.css | 106 | Fundamentos de acessibilidade, motion e responsividade transversal. |
| 17-analytics-activity-preview.css | 28 | Slots de análise e ferramentas com múltiplos consumidores históricos. |
| 18-patient-professional-brand.css | 27 | Contexto de identidade do paciente, com slots cruzados de layout. |
| 19-patient-home-featured.css | 62 | Compatibilidade do contexto de shell/Home identificada, sem alteração do fluxo. |
| 20-patient-reports.css | 10 | Compatibilidade de relatórios embutidos no perfil profissional. |
| 21-professional-patient-profile.css | 41 | Seletores de integração entre perfil e subpáginas; sem redefinir monitoramento. |
| 35-patient-goals-experience.css | 116 | Compatibilidade de raízes antigas e renderizações compostas de metas. |
| tokens.generated.css | 84 | Gerado exclusivamente de design-tokens; não editar manualmente. |

Quando o seletor é genérico, migrar junto da primitiva compartilhada e de todos os consumidores. Quando é específico, demonstrar proprietário por DOM/classes dinâmicas e estados; mover para o módulo colocado. Se aparenta estar substituído, verificar build, scripts, prévias e consumidores antes de excluir. Os hashes de classes não são API pública.
