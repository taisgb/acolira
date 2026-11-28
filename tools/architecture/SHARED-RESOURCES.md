# Recursos compartilhados e fronteiras

APROVADO: compartilhar recursos puros quando houver equivalência comprovada. Não importar componentes ou implementações diretamente de uma aplicação para outra. Pacotes existentes não dependem de aplicações.

A arquitetura-alvo inclui Web, Admin e Mobile. Admin é consumidor futuro; as referências abaixo não indicam que `apps/admin` ou seus exports já foram criados.

## Matriz canônica

| Recurso | Fonte existente | Consumidores / diretriz |
|---|---|---|
| Cores e acentos | [design-tokens](../../packages/design-tokens/package.json) | Web e Mobile atuais; Admin futuro reutiliza tokens sem herdar personalização profissional |
| Cores fixas das emoções | [fixed.ts](../../packages/design-tokens/src/fixed.ts) | Independentes da personalização profissional |
| Geometria das emoções | [faces.json](../../packages/emotion-faces/faces.json) | Renderizadores Web e Mobile próprios; Admin somente se uma funcionalidade legítima precisar |
| Tipos/runtime de ferramentas | [tools.ts](../../packages/contracts/src/tools.ts) | Web e Mobile; regras puras existentes |
| DTOs adicionais | Tipos locais das aplicações | Contratos administrativos puros podem ir a `contracts` após equivalência e responsabilidade demonstradas; API mantém schemas/políticas autoritativos |
| Datas e transformações puras | Utilitários locais | Extração somente após testes de equivalência e benefício real |
| Marca e ilustrações comuns | Fontes e derivados existentes | Admin reutiliza fontes oficiais; derivados de deploy rastreáveis, sem depender do public Web; ver [ASSET-GOVERNANCE.md](ASSET-GOVERNANCE.md) |
| Configuração comum | `packages/config`, reservado | Não preencher sem demanda concreta |

FATO: `contracts` já contém lógica usada, embora seu manifesto ainda descreva reserva. Formalizar exports, responsabilidade e testes é proposta de melhoria. `emotion-faces` é um diretório JSON sem pacote npm; não presumir um export `@acolira/emotion-faces` existente.

## O que permanece específico

| Área | Web | Admin (futuro) | Mobile |
|---|---|---|---|
| Renderização | DOM / React | DOM / React proposto; componentes locais | React Native |
| Roteador | Next.js | Next.js App Router proposto | Expo Router |
| Estilos | CSS Modules | CSS Modules colocados propostos | StyleSheet / estilos nativos |
| Sessão | Cookies e BFF | Fluxo ADMIN/MFA e BFF próprios; cookies isolados | Memória e armazenamento seguro nativo |
| Mídia | APIs do navegador e Blob URLs | Recursos operacionais autorizados, sem acesso clínico adicional | APIs e ciclo de vida nativos |
| Navegação | Sidebar, drawer e links | Navegação e layout administrativos próprios | Tabs, stacks e gestos |
| Distribuição | Hospedagem Web | Build/deploy/domínio próprios | EAS, projeto nativo, permissões e plugins |

Tokens, tipos, contratos e transformações puras são candidatos a compartilhamento entre os três frontends quando necessários. Implementações de sessão, MFA, BFF, guards, telas e layout continuam locais. Não compartilhar segredos ou regras de autorização do servidor por pacotes de cliente. Reaproveitar uma especificação de UI não autoriza importar `apps/web/src/shared` pelo Admin; um pacote DOM comum exige caso concreto e decisão posterior.

## Regras de dependência

1. Aplicações podem consumir pacotes puros; pacotes não importam aplicações, DOM, React Native, roteadores, cookies ou SecureStore.
2. Nenhuma aplicação importa a implementação de outra. Verificações de integração entre consumidores devem ser explicitamente separadas dos testes internos de pacote.
3. `shared` de cada aplicação não importa features ou `app`. Features não importam entradas de rota.
4. APIs públicas de features devem evitar dependências profundas de implementação. Não criar barrels amplos apenas para esconder acoplamentos.
5. API mantém schemas Zod, políticas e validação autoritativa. Regra compartilhada de cliente não concede acesso nem dispensa validação do servidor.
6. Durante a fase Web e a futura extração Admin, alterações em pacotes são compatíveis e aditivas; verificar consumidores existentes sem refatorá-los. Um frontend com publicação independente não permite quebrar contratos dos demais.
7. Não mover todos os tipos de `lib/types.ts` para um pacote de uma vez. Comparar significado, opcionalidade e evolução de cada DTO.

```mermaid
flowchart TD
    Web[Web] --> Tokens[design-tokens]
    Mobile[Mobile] --> Tokens
    Admin[Admin futuro] --> Tokens
    Web --> Rules[contracts / regras puras]
    Mobile --> Rules
    Admin --> Rules
    Web --> Faces[emotion-faces]
    Mobile --> Faces
    API[API / validação autoritativa] --> Own[Schemas e políticas de servidor]
```

## Compatibilidade e extração

FATO: clientes reexportam regras de ferramentas por caminhos relativos profundos. Testes de tokens importam o Mobile. Esses vínculos devem ser explicitados e reduzidos progressivamente, sem quebrar consumidores.

PROPOSTA: testes internos de pacote autocontidos e testes separados de integração com adaptadores. Antes de ampliar um pacote, demonstrar dois consumidores reais, comportamento puro, contrato estável, testes e política de compatibilidade. Novos pacotes exigem justificativa e aprovação; não há aprovação para `packages/ui`, `packages/domain` ou `packages/assets`.

## Resultado desta implementação

Design-tokens recebeu semântica de aparência aditiva; o adaptador nativo e suas cores atuais não mudaram. Emotion-faces e contratos clínicos ficaram intactos. Não foram criados pacotes UI/assets/domain. O manifesto de assets controla autoria comum e derivados de build, mantendo fontes exclusivas na aplicação responsável. Datas/fusos Web/Mobile ainda têm cópias idênticas protegidas por teste de equivalência; a formalização de exports e sua extração permanecem para etapa compatível, sem criar dependência de framework ou alterar o Mobile agora. Testes cross-platform existentes continuam isolando Expo/React Native; não foram removidos nem mascarados.
