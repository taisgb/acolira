# API local no Android

Com a API em execução, conecte e autorize o aparelho por USB (ou inicie o emulador).
Em apps/mobile, execute `pnpm android`. Esse comando prepara o encaminhamento da
porta da API antes de iniciar o Expo. Para uma instalação já aberta, use apenas
`pnpm android:connect` e repita a ação no aplicativo.

`127.0.0.1` no aparelho representa o próprio aparelho. O encaminhamento ADB
permite acessar a API do computador sem expor o backend na rede local. Ele pode
ser perdido ao reconectar o USB ou reiniciar o ADB; repita android:connect.

`pnpm exec expo run:android` invoca o Expo diretamente e não executa essa preparação.
O script respeita EXPO_PUBLIC_API_URL e não cria encaminhamento para URLs remotas
nem para ambientes staging/production. Não altere a URL de produção para localhost.

Para abrir o app já instalado preparando a API e o Metro, use `pnpm start:android`.
Na raiz: `pnpm --filter @acolira/mobile start:android`. Mantenha a API ligada e o USB conectado.
