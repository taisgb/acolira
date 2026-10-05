# Acolira Mobile

Aplicativo React Native/Expo do Acolira.

## Requisitos

- Node 24 do monorepo;
- Expo SDK 57;
- API Acolira acessível pelo dispositivo/emulador.

Copie `.env.example` para `.env` e ajuste `EXPO_PUBLIC_API_URL`.

O mobile integra o workspace e o pnpm-lock.yaml. Na raiz, execute `pnpm install --frozen-lockfile` e `pnpm mobile:typecheck`. A exportação Metro não substitui compilação nativa e testes em dispositivos.

## Segurança

O access token não é persistido. O refresh token fica no SecureStore (Keychain/Keystore) e é rotacionado na restauração de sessão. Não adicionar tokens, conteúdo clínico ou respostas terapêuticas a AsyncStorage.


## v0.26

Fluxos adicionais: áudio PCM16/WAV para Próxima sessão, edição/exclusão, vínculos e consentimentos, convite/deep link e fundação de notificações. Consulte `../../ROUND-6-MOBILE-PATIENT-FLOWS.md`.


## v0.27

Experiência mobile da psicóloga: dashboard de acompanhamento rápido, pacientes, histórico emocional, itens para próxima sessão, analytics descritivos, ferramentas/atividades, feedback profissional, convites e visão do plano. O web continua sendo o ambiente principal para gestão analítica e configurações avançadas. Consulte `../../ROUND-7-MOBILE-PSYCHOLOGIST.md`.

## v0.28 — hardening para staging

- registro do Expo push token somente após permissão explícita;
- token remoto criptografado pelo backend e vinculado à sessão de login;
- instalação UUIDv7 persistida somente no SecureStore;
- App/Universal Links configuráveis por ambiente;
- `eas.json` com staging interno e produção;
- API obrigatoriamente HTTPS em staging/produção;
- writes de registros e itens usam `clientGeneratedId`/`operationId` UUIDv7 quando o contrato permite;
- sem fila clínica persistente offline nesta etapa.

Variáveis adicionais:

```text
EXPO_PUBLIC_APP_ENV
EXPO_PUBLIC_LINK_HOST
EXPO_PUBLIC_APP_VERSION
EXPO_PUBLIC_EAS_PROJECT_ID
```

O `EXPO_PUBLIC_EAS_PROJECT_ID` deve ser configurado no projeto EAS antes de gerar um build de staging/produção. Para App/Universal Links, o web deve receber `APPLE_TEAM_ID` e `ANDROID_APP_SHA256_CERT_FINGERPRINT` reais; valores fictícios não devem ser publicados.
