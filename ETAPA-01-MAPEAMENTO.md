# Acolira — Etapa 01: análise e decisão de migração

**Data:** 05/11/2026. **Natureza:** análise do snapshot `arq.zip`; números podem variar no repositório atual.

## Resultado do mapeamento estático

A ferramenta de mapeamento foi executada em um snapshot filtrado do código enviado, com os arquivos JSON importados necessários para resolução.

| Arquivo | Exportações | Consumidores diretos | Estratégia |
|---|---:|---:|---|
| `apps/web/src/components/common.tsx` | 16 | 28 | Extrair por responsabilidade; manter reexports antigos |
| `apps/web/src/components/ui/button.tsx` | 1 | 22 | Reaproveitar CVA + Radix Slot; não criar Button duplicado |
| `apps/web/src/components/tools.tsx` | 5 | 3 | Migrar depois que os componentes básicos estiverem estabilizados |
| `apps/web/src/components/patient.tsx` | 7 | 2 | Extrair por funcionalidade na Etapa 05 |
| `apps/mobile/src/components/ui.tsx` | 14 | 39 | Extrair primitivas, manter barrel/compatibilidade |
| `apps/mobile/src/components/session.tsx` | 1 | 0 | Nenhum import estático detectado no snapshot; não excluir sem investigar possíveis usos dinâmicos |

**Atenção:** a contagem de linhas pode variar conforme quebras finais/versões do arquivo. O script local gerará números do repositório real.

No snapshot, 42 imports `@import` aparecem em `apps/web/src/app/globals.css`. Um CSS em `src/styles/` não foi referenciado diretamente nesse arquivo: `30-care-goals-refinement.css`. Isso não prova inutilização.

### Pontos de compatibilidade identificados

`common.tsx`:

- `ErrorText`/`useResource`: tratamento de erro, descarte de estado anterior na troca de recurso/identidade, recarga e substituição local;
- `Loading`, `Empty`, `ErrorState`, `Resource`, `Message`: apresentação de carregamento, vazio, falha, indisponibilidade de plano e estados com semântica acessível;
- `Header`, `Card`, `Pager`, `Status`: elementos visuais comuns;
- `useConfirmDialog`, `useInputDialog`: estado, foco e resolução de promessas. Precisam de testes específicos antes da migração.

`ui.tsx` Mobile:

- `Screen`, `Brand`, `Title`, `Subtitle`, `Card`, `SectionHeader`, `Field`, `Button`, `TextButton`, `Skeleton`, `Loading`, `Empty`, `ErrorText`, `uiStyles`.
- Preservar `SafeAreaView`, comportamento do teclado, props React Native e `accentColor`.
- `uiStyles` é parte do contrato exportado e não deve desaparecer inadvertidamente.

### Plano de extração (Etapa 02, **ainda não executada**)

1. Extrair primeiro `Loading`, `Empty`, `ErrorState` e `Message` da Web, sem CSS novo e sem reformatar markup.
2. Introduzir reexports em `common.tsx`, mantendo as assinaturas originais; typecheck e teste Web.
3. Separar `Header`, `Card`, `Pager`, `Status` com o mesmo padrão.
4. Isolar `useResource` e `ErrorText` depois de cobrir cache, troca de identidade e erros específicos com testes.
5. Extrair diálogos após verificar foco, teclas, limpeza de resolvers e acessibilidade.
6. No Mobile, extrair `Screen`, `Field`, `Button`, estados de carregamento e componentes básicos em commits pequenos. Preservar `uiStyles`.

**Não tocar:** arquivos de rota, `globals.css`, migrations, RLS, contratos HTTP, motor de ferramentas, banco e configuração de planos.

## Validação concluída neste ambiente

- `node --check` do script de mapeamento.
- Execução do script em snapshot com 364 arquivos-fonte analisados e 1.052 dependências internas identificadas.
- Zero referências internas não resolvidas após incluir os JSON importados do snapshot e tratar resolução `.native`/`.web`.
- Zero violações da regra `shared → features`, pois a reorganização ainda não foi aplicada.
- Nenhum arquivo do repositório local do usuário foi alterado; a execução local é a próxima validação.

## Execução no Windows

1. Extrair o pacote na raiz do Acolira, adicionando somente `tools/architecture/`.
2. Executar `node .\tools\architecture\map-dependencies.mjs`.
3. Comparar o relatório gerado com o inventário deste documento.
4. Fazer screenshots de referência com dados sintéticos, cobrindo 320, 390, 768 e 1368 px na Web e telas principais do Mobile.
5. Executar novamente o baseline 8/8 antes da migração dos componentes.
