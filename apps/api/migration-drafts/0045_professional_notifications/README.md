# 0045 — rascunho de implantação das notificações profissionais
Migration completa e rollback validados somente no PostgreSQL isolado. Não são descobertos pelo runner (ficam fora de migrations/).
Leia docs/notifications/README.md antes de promover estes arquivos.
Categorias opt-in: LINK_ACCEPTED, ACTIVITY_COMPLETED, GOAL_CHECKIN.
Rollback remove preferências e metadados de notificações; não remove registros clínicos. Não executar rollback em produção sem revisão.
A integração exige a 0044 anterior, ACOLIRA_PROFESSIONAL_PUSH_ENABLED e credenciais de push. Não há envio real comprovado.
