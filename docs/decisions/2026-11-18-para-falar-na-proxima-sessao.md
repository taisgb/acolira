# Decisão de produto — “Para falar na próxima sessão”

**Status:** decisão vigente, confirmada em 18/11/2026.  
**Aplica-se a:** API, PostgreSQL/RLS, web, mobile, testes, documentação, suporte e futuras migrações.

## Contrato funcional e de privacidade

1. Os textos e áudios curtos cadastrados pelo **paciente** em **“Para falar na próxima sessão”** são **compartilhados por padrão** com a(s) psicóloga(s) que tenham vínculo **ativo** e permissão efetiva para consultar o período correspondente. **Não são notas exclusivamente privadas do paciente.**
2. Não existe um controle por item `privado/compartilhado` para tornar esses conteúdos invisíveis à profissional vinculada. A consulta de **conteúdo anterior ao vínculo** continua sujeita ao consentimento de histórico, suas janelas temporais e revogações. Sem vínculo ativo ou autorização de histórico aplicável, a profissional **não acessa** o item; isso não altera a natureza compartilhável do recurso.
3. O paciente é o autor e mantém o controle sobre criação, edição e exclusão lógica dos próprios itens. A psicóloga autorizada pode **consultar**, mas não editar nem excluir o conteúdo como se fosse o paciente.
4. O **encerramento de um vínculo**, seja pela paciente, pela psicóloga ou pela administração, **revoga imediatamente novas leituras** da profissional por aquele vínculo, inclusive áudio. **Não exclui** os itens da conta do paciente. Outro vínculo não herda automaticamente as autorizações do vínculo encerrado.
5. O conteúdo permanece acessível ao paciente conforme suas permissões de conta, independentemente do término do vínculo profissional.
6. Quando o **paciente solicita a exclusão da própria conta**, os itens e os objetos de áudio devem **integrar o processo de exclusão definitiva**. A implementação atual distingue fechamento/bloqueio de conta de expurgo físico: o prazo, as exceções legais, a limpeza de storage, backups e chaves **ainda dependem da política de retenção**. **Não afirmar que o fechamento já apaga fisicamente os dados.**
7. O **administrador não recebe acesso ao conteúdo clínico** por seu papel administrativo. Dados de texto/áudio e seus conteúdos não devem aparecer em logs, push, mensagens de suporte ou relatórios administrativos.
8. **Gravação integral de sessões de psicoterapia e transcrição automática estão fora do escopo atual.** Não introduzir tabelas ou fluxos para isso como parte desta decisão.

## Regras de implementação

- Fonte de dados atual: `app.session_items`, sob RLS, autorização por vínculo, janela histórica, proprietário e soft delete.
- A regra em `0031_professional_space_refinement.up.sql` restringia historicamente a leitura ao paciente. **Ela foi substituída em `0036_session_items_professional_share.up.sql`**, que passou a usar `app.can_read_record(patient_id, created_at)` e `app.can_read_record(patient_id, authored_at)`. A fonte histórica não representa a política final da cadeia de migrations.
- **Não editar migrations históricas aplicadas**, renomeá-las ou alterar seus hashes/checksums para atualizar textos. Novos ajustes de banco exigem migration nova, revisão de permissões e regressão.
- Web/mobile devem informar **antes do salvamento** que o item será compartilhado com a psicóloga vinculada; sem vínculo atual, explicar que poderá ser visto futuramente dentro do histórico autorizado. Não usar “notas privadas” para descrever esses itens.
- Em agregações que **não incluem o conteúdo dos itens**, usar “não inclui os itens de ‘Para falar na próxima sessão’” em vez de sugerir que esses itens são privados.
- Nenhum canal deve usar permissão de interface como substituto de RLS/autorização no backend.

## Critérios de aceitação

- Vínculo ativo + janela válida: a psicóloga correta pode listar o texto e acessar áudio autorizado; não pode editar.
- Sem vínculo, vínculo encerrado, vínculo alheio, conta bloqueada ou período fora da janela: leitura profissional negada, inclusive áudio, sem IDOR.
- Encerramento de vínculo conserva o item do paciente e interrompe a leitura pela profissional.
- Consentimento de histórico não é ampliado automaticamente ao criar outro vínculo.
- Fechamento da conta bloqueia acesso, sem declarar expurgo físico implementado. Exclusão definitiva será homologada em fluxo separado quando a política for aprovada.
- Ajuda, onboarding, telas de criação, documentação e testes usam a **mesma interpretação**.

> Esta decisão prevalece sobre textos antigos que descrevam as notas da próxima sessão como exclusivamente privadas. Não altera direitos de acesso do banco sem uma migration e testes específicos.
