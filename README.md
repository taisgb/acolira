# Acolira

**Plataforma de acompanhamento emocional para pacientes e profissionais de psicologia.**

O Acolira reúne registros emocionais, histórico, ferramentas terapêuticas, metas e acompanhamento profissional em experiências integradas para **web e mobile**. O produto segue a direção de design **Quiet Clinical**: interfaces acessíveis, discretas, acolhedoras e sem excesso de ruído visual.

**Estado do projeto — 05/11/2026:** desenvolvimento e homologação técnica. O repositório descrito na documentação original está na linha **v0.28**, com evoluções posteriores de catálogo, notificações e áudio reportadas no projeto. **Não considerar a aplicação pronta para dados clínicos reais** sem homologação de infraestrutura, segurança, privacidade, provedores e fluxo completo nos dispositivos. Versões e migrations efetivamente aplicadas devem ser confirmadas no repositório e no banco de cada ambiente.

## Visão do produto

| Perfil | Canais | Principais recursos |
| --- | --- | --- |
| **Paciente** | Mobile prioritário e web responsiva | Check-in emocional, intensidade e contexto, histórico, metas, ferramentas, itens para próxima sessão e gestão de vínculos/consentimento. |
| **Psicóloga** | Web e mobile, com a mesma conta | Dashboard, pacientes vinculados, registros autorizados, evolução emocional, metas, atividades indicadas, convites, relatórios e assinatura. |
| **Administração** | Web separado | Contas, vínculos, planos, assinaturas, testes, convites, auditoria e operações, com menor privilégio. |

**Regras de negócio fundamentais**

- Pacientes **não pagam** pelo uso da plataforma; as assinaturas pertencem às profissionais.
- Cada psicóloga acessa **somente** dados de pacientes vinculados a sua conta, conforme autorizações e consentimentos aplicáveis.
- Um paciente pode registrar emoções antes de se vincular; o acesso profissional ao histórico anterior depende de consentimento específico e revogável.
- A área **“Para falar na próxima sessão”** (textos e áudios) é **compartilhada por padrão** com a psicóloga de vínculo ativo, dentro dos limites de autorização e histórico. **Não é exclusivamente privada.** Encerrado o vínculo, a psicóloga perde o acesso e o paciente mantém seus itens. Por decisão de produto, excluir a conta do paciente deve incluir os itens no processo de exclusão definitiva; o expurgo físico ainda não foi implementado integralmente e depende da política de retenção. Web, mobile e backend devem preservar essa regra. Consulte [a decisão de produto](docs/decisions/2026-11-18-para-falar-na-proxima-sessao.md).
- Administradores não devem consultar conteúdo clínico sem necessidade operacional e autorização legítima.
- Na interface, utilizar **“Psicóloga + nome”** ou apenas o nome; nunca o tratamento automático “Dra.”.

## Funcionalidades

### Paciente

- Registro rápido de emoção principal e variação, intensidade, data/hora e contexto opcional.
- Histórico de registros e visualização de evolução, sem inferir diagnóstico.
- Área “Para falar na próxima sessão”, com texto e fluxo de áudio limitado a até **60 segundos** onde habilitado.
- Ferramentas terapêuticas autoguiadas ou indicadas, com etapas, versões e feedback.
- Metas e check-ins com frequências flexíveis (diária, semanal, múltiplas vezes por semana, pontual ou quando puder).
- Convites, vínculos e consentimentos para acesso a histórico anterior.

### Psicóloga

- Acompanhamento rápido no mobile e dashboard analítico mais completo na web.
- Gestão de pacientes, convites e vínculos, com histórico emocional sujeito à autorização.
- Indicadores descritivos, frequência de registros, tendências e relatórios PDF, conforme plano.
- Gestão de metas, indicação e acompanhamento de atividades terapêuticas.
- Espaço profissional personalizável, conforme recursos disponíveis no plano: identificador/URL, mensagem, apresentação, paleta, identidade visual e links.

### Administração

- Gestão de profissionais, pacientes, associações, planos, assinatura, trial e contas convidadas.
- Auditoria, estado de filas/workers e configurações operacionais.
- Acesso com MFA e sem exposição desnecessária de registros sensíveis.

## Planos

O modelo comercial está preparado para segmentação de *entitlements* e limites por plano.

| Modalidade | Disponibilidade | Observações |
| --- | --- | --- |
| **Trial** | Novas psicólogas | A implementação histórica documenta **30 dias** e até **4 pacientes**; conferir regras atuais antes de divulgar. |
| **BETA** | Convite interno | Gratuito, não aparece no checkout público; histórico: até **4 pacientes**, com recursos equivalentes ao Avançado. |
| **Convidado** | Atribuição administrativa | Sem mensalidade e sem expiração automática; não é plano público. |
| **Essencial / Profissional / Avançado** | Comercialização futura ou condicionada à ativação | Limites e recursos por plano; preços e regras devem ser conferidos no catálogo ativo. |

Cobrança e ativação de provedores permanecem condicionadas à homologação. Não divulgar valores ou disponibilidade comercial sem confirmar o ambiente.

## Arquitetura

**Monólito modular** com API central, banco PostgreSQL e interfaces próprias para cada canal. Módulos de domínio incluem identidade, vínculos, consentimentos, emoções, itens de sessão, biblioteca, metas, planos, faturamento, notificações e administração.

### Stack de referência

- **Monorepo:** pnpm workspaces, TypeScript strict, Node.js 24 LTS.
- **API:** Fastify 5, Zod, OpenAPI/Swagger, Pino com *redaction* e testes Vitest / `fastify.inject()`.
- **Dados:** PostgreSQL 17, Drizzle ORM + `pg`, migrations SQL versionadas e Row-Level Security (RLS).
- **Mobile:** Expo SDK 57, React Native 0.86.3 e Expo Router (conforme documentação v0.28).
- **Web:** aplicação em `apps/web`, compartilhando contratos e tokens de design quando apropriado.
- **Integrações previstas/implementadas sob configuração:** e-mail/SMTP, Mailpit local, armazenamento privado compatível com S3, KMS, Mercado Pago, push Expo e App/Universal Links.

### Organização do repositório

```text
apps/
  api/
    src/
      config/
      infrastructure/database/
      security/
      shared/
    migrations/
    scripts/
    test/unit/
    test/integration/
    openapi/
  web/
    src/
      features/
      shared/ui/
      shared/hooks/
      shared/layout/
      shared/styles/
  mobile/
    src/
      features/
      shared/ui/
      shared/hooks/
      shared/accessibility/
packages/
  contracts/
  config/
  design-tokens/
infra/
  bootstrap.sql
docs/
ARCHITECTURE.md
```

As pastas `features/` e `shared/` foram iniciadas como estrutura-alvo de modularização. Sua existência **não comprova** que todo o código já tenha sido migrado. Consultar [`ARCHITECTURE.md`](ARCHITECTURE.md) para os limites entre módulos, dependências e plano de evolução; completar esse documento com base no código real.

## Segurança e privacidade

Informações emocionais podem constituir **dados pessoais sensíveis** sob a LGPD. Os controles devem operar de forma consistente na API, banco, arquivos, notificações e interfaces:

- Autenticação por JWT de curta duração, refresh rotativo, validação de sessão e papel no banco e revogação.
- Autorização por vínculo e consentimento; **ENABLE/FORCE RLS**, políticas de menor privilégio e testes negativos de IDOR.
- Identidade definida pelo servidor dentro de transações (`withIdentity` / `SET LOCAL`); nunca por cabeçalhos arbitrários do cliente.
- Credenciais separadas: `acolira_migrator` para migrations e `acolira_app` sem privilégios elevados; *startup* recusa credenciais de aplicação elevadas.
- Proteção de conteúdos sensíveis com criptografia em trânsito e mecanismos de criptografia de aplicação/armazenamento conforme domínio e configuração dos provedores.
- Logs sanitizados, auditoria de operações sensíveis, tokens protegidos e MFA obrigatório para administração.
- No mobile, refresh token em SecureStore; access token em memória; sem persistência de conteúdo clínico em AsyncStorage.
- **Offline-first clínico não está habilitado:** a estratégia de beta é *online-first* até existir fila local criptografada e homologada.
- Push e e-mails não devem incluir conteúdo clínico; envio remoto exige consentimento, proteção de dispositivos e ativação controlada.
- Retenção, exclusão física, backup, restauração e resposta a incidentes exigem políticas e testes antes de produção.

Consulte o [gate operacional do Beta](tools/architecture/BETA-READINESS.md) para configuração, segurança do banco, identidade, privacidade e fontes canônicas disponíveis nesta revisão.

## Como executar localmente

**Pré-requisitos:** Node.js 24 LTS, pnpm conforme `packageManager`, PostgreSQL 17 e Docker Compose opcional para serviços locais.

1. Instale dependências: `pnpm install --frozen-lockfile`.
2. Configure **segredos próprios** por ambiente conforme o [gate operacional do Beta](tools/architecture/BETA-READINESS.md). `.env.example` não está versionado nesta revisão. Nunca versionar `.env`.
3. Suba os serviços disponíveis no Compose: `docker compose up -d postgres mailpit` (confirme os nomes com `docker compose config --services` caso a configuração tenha mudado).
4. Conecte ao banco `acolira` como administrador e execute `\i infra/bootstrap.sql` **apenas na criação do banco**. Use bancos separados por ambiente.
5. Defina senhas para `acolira_migrator` e `acolira_app` via `\password`, configure URLs corretamente codificadas e nunca utilize a credencial administrativa na API.
6. Gere a chave JWT por ambiente:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
   ```

   Defina `JWT_SECRET_BASE64` sem expor o valor em logs ou commits. No desenvolvimento isolado, configure separadamente `LOCAL_CRYPTO_KEYS_JSON` conforme o [validador de criptografia](apps/api/src/modules/care/config.ts); staging exige KMS conforme o [gate operacional](tools/architecture/BETA-READINESS.md).
7. Execute `pnpm db:migrate`, `pnpm db:seed` e `pnpm dev`, após validar a necessidade de seed para o ambiente.

As fontes canônicas das variáveis e o roteiro de configuração estão no [gate operacional do Beta](tools/architecture/BETA-READINESS.md). O arquivo `.env` real não é versionado e deve ser preenchido por ambiente. `ACTIVITY_TIME_ZONE` define o fuso IANA usado como padrão na contagem de dias de inatividade (default `America/Sao_Paulo`). Referências históricas a `docs/` abaixo não estão disponíveis nesta revisão; para a homologação use o roteiro versionado do Beta.

**Serviços locais:** Mailpit disponibiliza a interface em `http://localhost:8025` no Compose documentado. Executar mobile em dispositivo físico exige configurar a URL acessível da API; `adb reverse` é uma opção de desenvolvimento USB, não de produção.

**Endpoints de saúde**

| Rota | Finalidade |
| --- | --- |
| `GET /api/v1/health/live` | Processo em execução |
| `GET /api/v1/health/ready` | Dependências prontas; falhas retornam HTTP 503 sem detalhes internos |

**Comandos de referência**

```bash
pnpm openapi
pnpm build
pnpm --filter @acolira/api start
pnpm --filter @acolira/mobile typecheck
```

`pnpm openapi` exporta `apps/api/openapi/openapi.json` para consumo privado/offline. **Não** disponibilizar console OpenAPI público em produção. Scripts adicionais e nomes dos serviços Compose devem ser verificados em `package.json` e na configuração efetiva.

## Migrations e integridade

- O runner mantém histórico em `migrations.applied`, com ordenação, SHA-256 e lock transacional para evitar concorrência.
- **Não usar `schema push`** nem executar migrations indiscriminadamente em ambientes com dados reais.
- Rollback local e migração corretiva em produção seguem procedimentos distintos; preservar trilha de auditoria e realizar backup antes de alterações.
- No histórico do projeto, as migrations **0043–0045** (catálogo/notificações) foram aplicadas localmente após verificação; registros posteriores indicam **0046** (catálogo) e **0047** (áudio) em validação local. **Não inferir que staging/produção tenham recebido essas migrations**.
- Após alterações de schema, conferir checksum, RLS, privilégios, compatibilidade API/web/mobile, backup e restauração isolada.

## Situação de entrega

| Área | Estado documentado | Próxima validação |
| --- | --- | --- |
| API, identidade e RLS | Implementações e testes locais registrados | Revisão de permissões e homologação com infraestrutura real |
| Web | Interface funcional sobre API real | Responsividade, acessibilidade, contratos e fluxos ponta a ponta |
| Mobile paciente | Fluxos de registro, histórico, convites, áudio e atividades na linha v0.28 | Testes em aparelhos Android/iOS e distribuição beta |
| Mobile psicóloga | Dashboard, pacientes, registros, analytics, ferramentas e convites | Consistência com web e testes de permissão |
| Catálogo emocional | Evoluções posteriores à primeira taxonomia de 12 famílias / 72 variações | Conferir catálogo selecionável e migration efetiva no banco |
| Notificações | Registro protegido e preferências; envios reais documentados como desativados | Consentimento, entrega em aparelho, opt-out e ativação controlada |
| Assinaturas e storage | Domínios e integrações preparados com flags | Homologar cobrança, webhooks, armazenamento privado e retenção |
| Infraestrutura de produção | Não homologada no README de origem | HTTPS, segredos, backups, restauração, observabilidade e resposta a incidentes |

**Não confundir testes de unidade e integração aprovados com homologação de produção.** O histórico reporta suítes bem-sucedidas, mas também problemas anteriores de parsing Flow em testes web, lint do PDF e entrega push real ainda não confirmada. Executar novamente os pipelines na revisão atual.

## Diretrizes UX/UI

- Adotar **Quiet Clinical**, mobile-first, contraste adequado, navegação simples e hierarquia tipográfica clara.
- Utilizar componentes reutilizáveis com estados de *loading*, vazio, erro, desabilitado e sucesso; contemplar leitores de tela, tamanho de toque e redução de movimento.
- Representar emoções com ícone e rótulo; **não depender apenas de cor**.
- Respeitar o tema selecionado do espaço profissional, incluindo estados interativos, sem reduzir legibilidade.
- Tratar funcionalidades premium por permissões reais e informar bloqueios com clareza, sem ocultar recursos essenciais de segurança.
- Evitar nomenclatura infantilizada, excesso de filtros e componentes densos em telas pequenas.

## Documentação técnica

| Tema | Referência |
| --- | --- |
| Arquitetura | [`ARCHITECTURE.md`](ARCHITECTURE.md) |
| Plataforma web | [`docs/web.md`](docs/web.md) |
| Identidade e segurança | [`docs/identity.md`](docs/identity.md), [`docs/database-security.md`](docs/database-security.md) |
| Domínio, vínculo e consentimento | [`docs/care.md`](docs/care.md), [`docs/session-items.md`](docs/session-items.md) |
| Catálogo de emoções | [`docs/emotion-catalog.md`](docs/emotion-catalog.md) |
| Metas e biblioteca | [`docs/library.md`](docs/library.md) |
| Analytics e relatórios | [`docs/analytics.md`](docs/analytics.md), [`docs/reports.md`](docs/reports.md) |
| Planos e faturamento | [`docs/saas.md`](docs/saas.md), [`docs/beta-plan.md`](docs/beta-plan.md) |
| Administração | [`docs/admin.md`](docs/admin.md) |
| Push e offline | [`docs/push-devices.md`](docs/push-devices.md), [`docs/mobile-offline-policy.md`](docs/mobile-offline-policy.md) |
| Homologação | [`docs/staging-homologation.md`](docs/staging-homologation.md) |

Os arquivos históricos `ROUND-4-MOBILE-FOUNDATION.md`, `ROUND-5-MOBILE-ACTIVITY-ENGINE.md` e `ROUND-8-MOBILE-HARDENING.md` complementam a trajetória de implementação mobile. Links e nomes de arquivos precisam ser validados no checkout atual.

## Critérios mínimos antes do beta com dados reais

- [ ] Homologar a política de compartilhamento autorizado dos itens “Para falar na próxima sessão”, inclusive RLS, API, web, mobile e exportação.
- [ ] Executar testes de autorização cruzada entre psicólogas e revogação de vínculo/consentimento.
- [ ] Validar migrations e catálogo em banco de homologação, com restauração comprovada.
- [ ] Homologar HTTPS, gestão de segredos, SMTP, storage privado, criptografia, logs e backups.
- [ ] Verificar notificações sem dados sensíveis e fluxo de consentimento/opt-out.
- [ ] Executar testes e2e nos canais web/Android/iOS, incluindo acessibilidade e erros de rede.
- [ ] Confirmar políticas LGPD, termos, retenção, exclusão, suporte e incidente.
- [ ] Verificar planos, limites e flags no catálogo real antes de divulgar a oferta.

---

**Acolira** — tecnologia para apoiar o acompanhamento emocional, sem substituir o cuidado ou a avaliação profissional.

### Organização Web

A Web utiliza `apps/web/src/features/` para funcionalidades, `shared/` para infraestrutura de interface e `app/_components/` para composição. Os caminhos antigos permanecem como exports de compatibilidade; novas implementações devem importar os módulos canônicos. Consulte o estado e os limites da refatoração em [ARCHITECTURE.md](ARCHITECTURE.md).
