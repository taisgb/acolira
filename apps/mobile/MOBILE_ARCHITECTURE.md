# Arquitetura Mobile — Acolira v0.29 (Feature-First)

## Princípios

- `app/` continua sendo a árvore de rotas do **Expo Router**. Os arquivos `_layout.tsx` preservam autenticação, navegação e pilhas de rotas; os arquivos de telas agora somente reexportam a implementação real.
- `src/features/` contém telas e componentes específicos do domínio, organizados por paciente, profissional e capacidades compartilhadas. O nome `professional` é de domínio; o role de autenticação continua `PSYCHOLOGIST`.
- `src/shared/ui/`, `src/shared/media/` e `src/shared/navigation/` guardam elementos transversais. Os componentes que dependem de assets nativos mantêm `require()` estático, com caminhos relativos recalculados.
- `src/providers/` continua concentrando estado de autenticação, onboarding e identidade profissional; `src/features/*/model/` contém modelos e apresentações de domínio; `src/lib/` preserva clientes API, tipagens e infraestrutura transversal (com wrappers de migração para alguns modelos).
- `src/components/` contém apenas **reexports de compatibilidade** durante a migração. Não criar implementações novas nessa pasta; importações novas devem apontar diretamente para `@/features/...` ou `@/shared/...`.

## Regras de segurança e produto preservadas

- Pacientes nunca são cobrados; assinaturas são exclusivamente para profissionais.
- Psicóloga vê apenas dados dos pacientes com vínculo e autorização válidos. O backend permanece a autoridade para escopo de leitura, consentimento e RLS.
- Os itens de **“Para falar na próxima sessão”**, inclusive áudio, são compartilhados por padrão **com a psicóloga de vínculo ativo**, respeitando consentimento de histórico e autorização. **Encerrar o vínculo revoga novas leituras profissionais sem excluir os itens do paciente.** Não torná-los exclusivamente privados. Referência: [decisão de produto](../../docs/decisions/2026-11-18-para-falar-na-proxima-sessao.md).
- A distinção `.native.tsx` / `.web.tsx` em áudio foi preservada. Não unificar implementações específicas de plataforma inadvertidamente.
- Nada foi alterado em `apps/api`, migrations, banco, pagamentos ou regras de sessão.

## Fluxo de validação local

```powershell
pnpm --filter @acolira/mobile typecheck
pnpm --filter @acolira/mobile contracts
pnpm --filter @acolira/mobile tools:validate
pnpm --filter @acolira/mobile push:test
```

Testes de execução no Android/iOS e verificação de rotas Expo devem ser feitos no ambiente local com dependências instaladas. **Este pacote não contém build nativo.**

## Limpeza futura

Não excluir wrappers de `src/components/` nesta entrega. A remoção deve ser feita somente após homologação integrada das rotas, áudio nativo, onboarding e fluxos de paciente/profissional.
