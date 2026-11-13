# Administração do Acolira

Este documento reúne procedimentos operacionais da área administrativa. Operações aqui descritas nunca são expostas por HTTP.

## Acesso e plano (concessões e limite individual)

A área "Acesso e plano" do detalhe de cada psicóloga permite, a administradores autorizados:

- ler a assinatura comercial, a situação real do pagamento, o programa BETA/Convidado, o período de teste, a concessão vigente, o limite padrão e o individual, e o histórico;
- criar e revogar **concessões de plano** (acesso com início e fim, independente da assinatura comercial);
- definir e remover o **limite individual de pacientes**.

Regras (aplicadas no banco, não apenas na interface):

- A concessão nunca escreve em `app.subscriptions`, `app.billing_events` nem `billing_private.checkouts`; a situação real do pagamento permanece intacta.
- Padrão de 30 dias, máximo de 90 dias por operação, início entre 5 minutos no passado e 30 dias no futuro, sem sobreposição. Renovação é uma nova operação (início igual ao fim da anterior). Revogação tem efeito imediato; concessão vencida não mantém recursos (avaliado a cada leitura, sem job).
- Somente planos pagos (`PAID`) ativos podem ser concedidos. Convidado (GUEST) e BETA continuam separados e sem expiração por concessão.
- A concessão nunca reduz o que uma assinatura válida oferece: capacidades somadas e limite de pacientes igual ao maior entre assinatura válida e concessão. O limite individual prevalece sobre ambos, inclusive no BETA; reduzi-lo não encerra vínculos, apenas bloqueia novos.
- A Biblioteca Terapêutica pela concessão vale enquanto ela estiver vigente e nunca grava em `app.tool_beta_access`.
- Toda operação exige sessão ADMIN com MFA vivo, a permissão `PLAN_GRANTS` vigente, motivo predefinido e justificativa de 10 a 300 caracteres. A justificativa não pode conter e-mail, telefone/documento nem dado clínico; ela fica na tabela da concessão/limite (o log de auditoria guarda apenas ids, datas, plano, limite e o código do motivo).
- Auditoria: `ADMIN_PLAN_GRANT_CREATED`, `ADMIN_PLAN_GRANT_REVOKED`, `ADMIN_PATIENT_LIMIT_SET`, `ADMIN_PATIENT_LIMIT_CLEARED`, `ADMIN_PERMISSION_GRANTED`, `ADMIN_PERMISSION_REVOKED`.

### Permissão `PLAN_GRANTS`

A permissão é concedida e revogada **somente** pelo script `admin:grant-permission`, executado por operador com o papel de migração. Nenhuma rota ou tela concede, revoga ou altera permissões, e a migration 0075 não concede a ninguém. O painel apenas consulta (`GET /api/v1/admin/me/permissions`) se o administrador logado a possui, para habilitar a interface; o banco revalida em cada escrita.

Requisitos do alvo: administrador ativo (`ADMIN`) com MFA já confirmado (primeiro login concluído). Inicialmente, somente a conta administrativa principal.

Procedimento (executar em par: um operador executa, outro confere):

1. Registrar a solicitação no controle interno e anotar o identificador (opcional no script, recomendado).
2. Exportar `MIGRATION_DATABASE_URL` (papel `acolira_migrator`) e enviar o pedido por stdin, como no `admin:provision`:

   ```sh
   printf '%s' '{"email":"admin@exemplo.com","permission":"PLAN_GRANTS","action":"grant","reference":"CTRL-2026-001"}' \
     | pnpm admin:grant-permission
   ```

   - `action`: `grant` ou `revoke`. `permission`: `PLAN_GRANTS`. `reference`: opcional, 3 a 80 caracteres alfanuméricos (`A-Z a-z 0-9 espaço _ . # / : -`), nunca dado pessoal.
   - A saída é uma linha JSON sem segredo: `{"userId":"...","permission":"PLAN_GRANTS","action":"grant","changed":true}`. `changed:false` indica que o estado já era o pedido (idempotente, sem nova auditoria).
   - Falhas imprimem apenas "Administrator permission change failed" (sem detalhes) e saem com código 1.
3. Conferir: o administrador vê `planGrants: true` em `GET /api/v1/admin/me/permissions` e há uma linha `ADMIN_PERMISSION_GRANTED` na auditoria. Registrar a conclusão no controle interno.
4. Revogação: mesmo comando com `"action":"revoke"`; o efeito é imediato, inclusive para sessões já abertas.

O que o script faz: abre transação, confere `session_user = acolira_migrator`, trava o usuário-alvo, exige ADMIN ativo com MFA confirmado, grava a linha em `auth_private.admin_permissions` (histórico preservado: uma nova concessão após revogação cria outra linha) e audita sem ator, como o `admin:provision`.

### Reversão da migration 0075

O `down` restaura as definições anteriores de acesso, capacidades, limite, espaço profissional e biblioteca, e **descarta** concessões, limites individuais, permissões e os metadados das ações de auditoria novas. Use apenas em ambientes de teste; em ambientes implantados, prefira uma migration corretiva.
