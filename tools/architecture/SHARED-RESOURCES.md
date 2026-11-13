# Recursos compartilhados e fronteiras

APROVADO: compartilhar recursos puros quando houver equivalência comprovada. Não importar componentes ou implementações diretamente de uma aplicação para outra. Pacotes existentes não dependem de aplicações.

## Matriz canônica

| Recurso | Fonte existente | Consumidores / diretriz |
|---|---|---|
| Cores e acentos | [design-tokens](../../packages/design-tokens/package.json) | Web e Mobile; preservar adaptadores |
| Cores fixas das emoções | [fixed.ts](../../packages/design-tokens/src/fixed.ts) | Independentes da personalização profissional |
| Geometria das emoções | [faces.json](../../packages/emotion-faces/faces.json) | Renderizadores Web e Mobile próprios |
| Tipos/runtime de ferramentas | [tools.ts](../../packages/contracts/src/tools.ts) | Web e Mobile; regras puras existentes |
| DTOs adicionais | Tipos locais das aplicações | Candidatos a `contracts` após comprovação de equivalência |
| Datas e transformações puras | Utilitários locais | Extração somente após testes de equivalência e benefício real |
| Marca e ilustrações comuns | Fontes e derivados existentes | Ver [ASSET-GOVERNANCE.md](ASSET-GOVERNANCE.md) |
| Configuração comum | `packages/config`, reservado | Não preencher sem demanda concreta |

FATO: `contracts` já contém lógica usada, embora seu manifesto ainda descreva reserva. Formalizar exports, responsabilidade e testes é proposta de melhoria. `emotion-faces` é um diretório JSON sem pacote npm; não presumir um export `@acolira/emotion-faces` existente.

## O que permanece específico

| Área | Web | Mobile |
|---|---|---|
| Renderização | DOM / React | React Native |
| Roteador | Next.js | Expo Router |
| Estilos | CSS Modules | StyleSheet / estilos nativos |
| Sessão | Cookies e BFF | Memória e armazenamento seguro nativo |
| Mídia | APIs do navegador e Blob URLs | APIs e ciclo de vida nativos |
| Navegação | Sidebar, drawer e links | Tabs, stacks e gestos |
| Distribuição | Hospedagem Web | EAS, projeto nativo, permissões e plugins |

## Regras de dependência

1. Aplicações podem consumir pacotes puros; pacotes não importam aplicações, DOM, React Native, roteadores, cookies ou SecureStore.
2. Nenhuma aplicação importa a implementação de outra. Verificações de integração entre consumidores devem ser explicitamente separadas dos testes internos de pacote.
3. `shared` de cada aplicação não importa features ou `app`. Features não importam entradas de rota.
4. APIs públicas de features devem evitar dependências profundas de implementação. Não criar barrels amplos apenas para esconder acoplamentos.
5. API mantém schemas Zod, políticas e validação autoritativa. Regra compartilhada de cliente não concede acesso nem dispensa validação do servidor.
6. Durante a fase Web, alterações em pacotes são compatíveis e aditivas; verificar consumidores Mobile existentes sem refatorá-los.
7. Não mover todos os tipos de `lib/types.ts` para um pacote de uma vez. Comparar significado, opcionalidade e evolução de cada DTO.

```mermaid
flowchart TD
    Web[Web] --> Tokens[design-tokens]
    Mobile[Mobile] --> Tokens
    Web --> Rules[contracts / regras puras]
    Mobile --> Rules
    Web --> Faces[emotion-faces]
    Mobile --> Faces
    API[API / validação autoritativa] --> Own[Schemas e políticas de servidor]
```

## Compatibilidade e extração

FATO: clientes reexportam regras de ferramentas por caminhos relativos profundos. Testes de tokens importam o Mobile. Esses vínculos devem ser explicitados e reduzidos progressivamente, sem quebrar consumidores.

PROPOSTA: testes internos de pacote autocontidos e testes separados de integração com adaptadores. Antes de ampliar um pacote, demonstrar dois consumidores reais, comportamento puro, contrato estável, testes e política de compatibilidade. Novos pacotes exigem justificativa e aprovação; não há aprovação para `packages/ui`, `packages/domain` ou `packages/assets`.
