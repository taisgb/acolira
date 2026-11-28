# Design System — Quiet Clinical

APROVADO: direção moderna, profissional, discreta, com hierarquia clara e baixo ruído. Este documento define princípios; não substitui decisões clínicas ou contratos de produto.

O Admin independente segue o mesmo vocabulário Quiet Clinical e os tokens existentes, com navegação, layout e componentes locais. PROPOSTA: apresentação institucional, sem herdar o acento ou a identidade de um espaço profissional. Densidade de tabelas e ações operacionais pode diferir das experiências clínica e nativa. Não importar componentes de `apps/web`; eventual biblioteca DOM comum exige necessidade demonstrada e decisão própria.

## Fontes e semântica

Fonte canônica de cores: [packages/design-tokens](../../packages/design-tokens/src/index.ts). Usar tokens semânticos e adaptadores; não criar outra paleta concorrente em CSS, telas ou temas nativos.

| Dimensão | Regra |
|---|---|
| Marca institucional | Preservar fontes e cores oficiais |
| Acento profissional | Respeitar espaço ativo/habilitado e permissão de personalização |
| Identidade emocional | Cores fixas de `fixed.ts`; não derivar do acento |
| Aparência clara/escura | Dimensão distinta da marca e da emoção |
| Status e feedback | Usar rótulos e semântica; não depender só de cor |
| Métricas clínicas | Preservar significado e janela temporal do contrato |

FATO: o Web ainda usa ponte `--ds-legacy-*` e valores literais; Mobile reexporta `nativeColors` e mantém suas escalas de espaçamento/raio em [theme/tokens.ts](../../apps/mobile/src/theme/tokens.ts). Não exigir igualdade numérica entre plataformas nem tratar toda diferença como erro.

## Tipografia, espaçamento e densidade

Definir papéis consistentes para título de tela, título de seção, corpo, legenda e indicador; preservar fontes existentes até homologação visual. Na migração, substituir valores repetidos por escalas semânticas locais, sem presumir que o pacote atual já exporta todos esses tokens. Compartilhar novas escalas somente quando houver equivalência entre plataformas.

Agrupar informação relacionada com espaçamento consistente; usar bordas, superfícies e elevação discretas. Layout deve acomodar conteúdo real e texto ampliado. Breakpoints Web e adaptação nativa seguem o espaço disponível; não transferir larguras fixas do desktop para o Mobile. Valores finais e novos tokens dependem da implementação visual aprovada, sem criar uma paleta ou escala paralela por feature.

## Componentes e colocação dos estilos

- `shared/ui`: Button, Card, estados, campos e primitivas sem consultas de domínio.
- Feature: cards de pacientes, registros, ferramentas e outras composições de domínio.
- Web: `Component.tsx` + `Component.module.css`, na mesma pasta quando houver estilo próprio. Este também é o padrão proposto para o futuro Admin Next.js.
- Mobile: `StyleSheet.create` local ou `Component.styles.ts` colocado; variantes de plataforma preservadas.
- Não compartilhar artificialmente componentes DOM/React Native. Compartilhar vocabulário visual, tokens, dados e regras puras.
- Reutilizar componentes existentes antes de criar novos. Consolidar métricas, abas e diálogos por contrato de apresentação, sem unificar regras de domínio diferentes.

## Acessibilidade e responsividade

Manter estrutura de títulos, nomes acessíveis, foco visível, operação por teclado e alvos de toque adequados. Tabs precisam de associação com painéis e comportamento de teclado; diálogos precisam gerenciar foco, Escape, retorno e background.

No Admin, preservar confirmações e estados de erro de ações operacionais, incluindo recursos auditados. Ocultar uma ação no layout não substitui autorização da API; feedback excepcionalmente revelado não pode aparecer em previews, telemetria ou cache público.

Testar zoom, textos longos, diferentes larguras, leitores de tela e contraste em todos os temas suportados. Respeitar movimento reduzido. Pill não pode ser o único meio de comunicar estado. Textos auxiliares devem continuar legíveis.

Não usar intensidade emocional como diagnóstico, valência ou indicador automático de melhora. Preservar cores e geometria oficiais das emoções.

## Temas e dark mode

IMPLEMENTADO em 14/11/2026: tokens neutros em `packages/design-tokens/src/appearance.ts`, gerador CSS e preferência por conta/host em `useAppearance`. Superfícies e ações usam semântica separada do HEX de identidade. A cobertura de renderização e seus limites estão em IMPLEMENTATION-STATUS.md.

FATO: personalização atual está em [professional-space/model](../../apps/web/src/features/professional-space/model/professional-space.ts) e no modelo equivalente Mobile. A aparência da base estável do usuário foi consolidada nesta branch, mantendo o Admin claro.

APROVADO nesta execução: aparência global para paciente e profissional. A aparência não redefine cores oficiais de emoções nem a marca. Homologação visual humana e cobertura exaustiva de estados seguem como limites de validação, sem declarar aprovação de produção.

## Verificação

Snapshots de strings CSS protegem alguns contratos, mas não comprovam contraste, comportamento ou aparência. Exigir comparação renderizada e testes acessíveis por componente/fluxo. Mudanças em tokens precisam verificar consumidores Web e Mobile, inclusive estados personalizados e institucionais. Reversão deve restaurar apenas o patch visual da feature, sem alterar dados ou contratos.

## Correção de contraste na homologação — 14/11/2026

A aparência distingue texto de alerta (danger), fundo de ação destrutiva (dangerFill) e texto sobre essa ação (onDanger). O texto de alerta escuro mantém o rosa claro; o botão usa o fundo destrutivo já existente e foreground canônico. Não reutilizar um token de texto como fundo. O adaptador CSS publica os papéis separadamente e o Button consome destructive-foreground. Os testes verificam contraste de pelo menos 4,5:1 nos dois modos e nos estados normal/hover renderizados, sem modificar desativação, consentimento ou autenticação.
