# API — consolidação modular (06/11/2026)

## Implementado

- Rotas de convites, verificação de e-mail, emoções, vínculos e registros emocionais agora pertencem aos seus módulos. O registro agregado em care/routes.ts continua compatível. Cada registrador recebe somente os serviços necessários; schemas HTTP permanecem compatíveis.
- Autenticação, sessões, transações com identidade, RLS, políticas, contratos de áudio e integrações permanecem vigentes. authenticatedIdentity concentra a obtenção da identidade já validada nas rotas extraídas.
- SessionItemRepository concentra leituras próprias e compartilhadas. Os textos e áudios de “Para falar na próxima sessão” são compartilhados com a psicóloga de vínculo ativo e dentro do histórico autorizado; o fim do vínculo interrompe novas leituras, sem excluir os itens do paciente. A leitura compartilhada verifica papel e app.can_access_patient na mesma transação antes da consulta sob RLS. Decisão: [política do produto](../../../docs/decisions/2026-11-18-para-falar-na-proxima-sessao.md). Descriptografia, upload e operações sincronizadas continuam no serviço.
- ProfessionalSpaceService separa identidade, logos e slugs da orquestração de pagamentos. BillingService mantém delegações compatíveis; a persistência existente é recebida por uma interface restrita (Pick), sem dependência do provedor de pagamento.
- Analytics não possui mais o ciclo calculations → enrichment → calculations. statistics.ts contém funções puras, preservadas sem mudança de fórmulas; exports antigos continuam disponíveis.
- Dois parâmetros intencionalmente ignorados de download foram explicitados para corrigir lint preexistente. URLs assinadas de áudio continuam bloqueadas com AUDIO_SIGNED_URL_DISABLED.

## Validação

- API typecheck, lint e build: aprovados.
- API unitários: 264 testes, 48 arquivos, aprovados.
- OpenAPI: 121 caminhos semanticamente idênticos ao snapshot anterior e ao contrato versionado. Teste permanente compara o documento completo, inclusive schemas, respostas e segurança.
- Teste arquitetural: sem ciclos de dependências em runtime; repositórios não dependem de rotas HTTP.
- Novos testes: negativa de acesso às notas/áudios, identidade e ordem transacional, filtros de streaming, limites de papel/plano e compatibilidade do serviço de espaço profissional.

## Limites e pendências

- Integração PostgreSQL não executada: TEST_DATABASE_ADMIN_URL ausente no processo. O helper altera senhas de papéis no cluster e faz cleanup destrutivo de fixtures; executar somente em instância PostgreSQL 17 isolada e descartável, nunca no cluster principal.
- Testes com conexão simulada comprovam a orquestração; não substituem homologação de RLS, revogação/consentimento no PostgreSQL e storage real.
- Mantidos deliberadamente a composição care, os contratos compartilhados existentes, as delegações de billing e as transações de escrita sincronizada. Não há módulo parcialmente migrado. Remoção de compatibilidade e decomposição adicional de serviços complexos ficam para mudanças específicas, não uma reescrita geral.
- Web, Mobile, migrations e banco principal não foram alterados. Sem commits ou staging automático.

## Arquivos (22)

- apps/api/ARCHITECTURE.md
- apps/api/src/infrastructure/storage/encrypted-audio.ts
- apps/api/src/infrastructure/storage/r2.ts
- apps/api/src/modules/analytics/calculations.ts
- apps/api/src/modules/analytics/enrichment.ts
- apps/api/src/modules/analytics/statistics.ts
- apps/api/src/modules/billing/service.ts
- apps/api/src/modules/care/professional-routes.ts
- apps/api/src/modules/care/routes.ts
- apps/api/src/modules/emotional-records/routes.ts
- apps/api/src/modules/emotions/routes.ts
- apps/api/src/modules/invitations/routes.ts
- apps/api/src/modules/professional-space/service.ts
- apps/api/src/modules/relationships/routes.ts
- apps/api/src/modules/session-items/repository.ts
- apps/api/src/modules/session-items/service.ts
- apps/api/src/modules/users/routes.ts
- apps/api/src/security/authentication.ts
- apps/api/test/unit/app.test.ts
- apps/api/test/unit/architecture.test.ts
- apps/api/test/unit/professional-space-service.test.ts
- apps/api/test/unit/session-item-repository.test.ts
