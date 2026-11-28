# Instruções globais do Acolira para agentes de desenvolvimento

## Regra obrigatória — “Para falar na próxima sessão”

**Decisão vigente (18/11/2026):** os textos e áudios curtos que o paciente registra nessa área **são compartilhados por padrão com a psicóloga vinculada**, enquanto houver **vínculo ativo** e **autorização para o período** (incluindo consentimento de histórico, quando aplicável). **Não são anotações exclusivamente privadas.**

- Não criar controles `privado/compartilhado` por nota e não esconder os itens da profissional autorizada.
- Paciente: autoria, edição/exclusão e acesso aos próprios itens conforme estado da conta.
- Psicóloga: **somente leitura** de itens autorizados de pacientes vinculados. Ao encerrar o vínculo, perder **imediatamente** o acesso; **não apagar** o histórico do paciente.
- Outro profissional, paciente ou administrador da plataforma: sem acesso por padrão ao conteúdo.
- Ao excluir a conta do paciente, os itens e áudios entram no **processo de exclusão definitiva**, ainda dependente de definição e implementação da política de retenção/backup. O fluxo atual de encerramento **não prova apagamento físico**.
- Gravação integral de sessão e transcrição automática: **fora do escopo atual**.
- Preservar RLS, autorização do backend, consentimento de histórico e criptografia. Não alterar migrations históricas: a antiga restrição de `0031` foi substituída pela autorização de `0036_session_items_professional_share.up.sql`.

**Referência normativa de produto no repositório:** [docs/decisions/2026-11-18-para-falar-na-proxima-sessao.md](docs/decisions/2026-11-18-para-falar-na-proxima-sessao.md). Antes de modificar API, mobile, web, testes, relatórios ou mensagens, conferir a regra e seus critérios de aceitação.
