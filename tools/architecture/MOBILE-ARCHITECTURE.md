# Arquitetura-alvo Mobile

Atualização de 14/11/2026: a implementação Web está em [WEB-ARCHITECTURE.md](WEB-ARCHITECTURE.md) e [IMPLEMENTATION-STATUS.md](IMPLEMENTATION-STATUS.md). Esta aplicação continua em sua fase posterior; nenhum código foi extraído/reorganizado aqui. Adotar os mesmos limites de features/screens/shared, com renderizadores e estilos próprios.


APROVADO: mesma organização Feature-Based + Screens da Web, com componentes React Native próprios. A implementação ocorre depois da consolidação Web, em branch própria ainda a definir. Esta direção não autoriza refatorar Mobile durante a fase Web, salvo correções independentes e necessárias com escopo próprio.

Atualização aprovada sobre `ddd3bc3`: Admin será uma aplicação independente, também Feature-Based + Screens. Mobile permanece destinado a psicólogas e pacientes; não recebe telas ou credenciais administrativas. A extração não muda Expo Router, sessão nativa ou contratos Mobile. Pacotes comuns devem permanecer compatíveis com os três frontends; detalhes em [SHARED-RESOURCES.md](SHARED-RESOURCES.md).

## Estado real

FATO: [app/_layout.tsx](../../apps/mobile/app/_layout.tsx) monta sessão e observadores de links/notificações. Os grupos `(patient)` e `(psychologist)` verificam perfil e compõem providers. `src/features` já contém telas e modelos; `src/components` e parte de `src/lib` possuem adaptadores. Administração não é experiência Mobile existente.

FATO: [profile.tsx](../../apps/mobile/app/(patient)/(tabs)/profile.tsx) exporta `PatientProfileReferenceScreen`. O nome “Reference” não autoriza classificá-lo como inativo. Mapear consumidores antes de consolidar telas.

## Estrutura-alvo

```text
apps/mobile/
├── app/                          # Expo Router, layouts e deep links
├── src/
│   ├── features/
│   │   ├── professional/dashboard/
│   │   │   ├── screens/
│   │   │   │   ├── ProfessionalHomeScreen.tsx
│   │   │   │   └── ProfessionalHomeScreen.styles.ts
│   │   │   ├── components/
│   │   │   │   ├── DashboardMetricCard.tsx
│   │   │   │   └── DashboardMetricCard.styles.ts
│   │   │   ├── hooks/
│   │   │   └── model/
│   │   ├── professional/         # Domínios equivalentes, quando presentes
│   │   ├── patient/              # Home, registros, histórico, sessão, ferramentas, metas
│   │   └── auth/, account/, invitations/, emotions/, goals/, professional-space/,
│   │       therapeutic-tools/, feedback/, onboarding/, security/, notifications/, help/
│   ├── shared/{ui,layout,hooks,lib,accessibility,media}/
│   ├── providers/                # Composição e adaptação durante a transição
│   ├── theme/                    # Adaptação dos tokens a React Native
│   ├── lib/                      # Transporte e adaptadores de plataforma
│   └── components/               # Compatibilidade temporária
├── assets/
├── android/
├── plugins/
└── scripts/
```

PROPOSTA: `features/tools` pode migrar para o domínio comum `therapeutic-tools` na fase Mobile, preservando adaptadores. Não renomear durante a Web. Telas específicas e capacidades nativas não exigem correspondência artificial na Web.

## Estilos e componentes

- Não usar CSS Modules no React Native.
- Estilos pequenos podem usar `StyleSheet.create` no TSX; conjuntos maiores ficam em `Component.styles.ts` na mesma pasta.
- Manter nomes e responsabilidades equivalentes aos da Web, sem impor igualdade de implementação ou dimensão.
- UI comum à aplicação fica em `shared/ui`; composição de domínio fica na feature.
- Preservar `.native.tsx`, `.web.tsx` e arquivos-base quando a resolução de plataforma justificar a diferença.
- Componentes shared não importam features. O acoplamento atual de `RemoteAudio.native` a `SessionActionButton` deve ser tratado por props/slot ou contrato visual mínimo.

## Sessão e integração nativa

Preservar [auth-provider.tsx](../../apps/mobile/src/providers/auth-provider.tsx), armazenamento seguro, access token em memória, biometria, recuperação de sessão e limpeza por conta. Não transportar a implementação de cookies/BFF da Web para o Mobile.

Preservar links verificados, rotas de notificações, permissões, exportação privada e variantes de áudio. Recursos Android e plugins não são arquivos descartáveis por parecerem gerados. [plugins/README.md](../../apps/mobile/plugins/README.md) documenta a integração específica de áudio/Windows.

## Migração por feature e aceite

Revalidar baseline quando a fase Mobile começar. Migrar apresentação, hooks e estilos de uma feature; manter caminho de entrada e adaptadores; testar; somente então remover o caminho antigo. Ordem sugerida e reversão estão no [plano](MIGRATION-PLAN.md).

Aceite requer navegação por perfil, deep links, retomada, teclado, leitor de tela e dispositivos. Para features afetadas, testar também áudio, permissões negadas, interrupção/background, biometria, notificações e builds nativos. Preview web não comprova funcionamento nativo.
