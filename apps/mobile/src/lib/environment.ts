
import Constants from "expo-constants";
import { Platform } from "react-native";
import * as Device from "expo-device";

const appEnv =
  process.env.EXPO_PUBLIC_APP_ENV ?? "development";

const deployed =
  appEnv === "staging" || appEnv === "production";

// API principal: dispositivo físico e ambientes publicados
const defaultApiOrigin =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, "") ?? "";

// API específica do emulador Android
const emulatorApiOrigin =
  process.env.EXPO_PUBLIC_API_URL_ANDROID_EMULATOR?.replace(
    /\/+$/,
    ""
  ) ?? "";

// Detecta automaticamente o emulador Android
const isAndroidEmulator =
  appEnv === "development" &&
  Platform.OS === "android" &&
  Device.isDevice === false;

// Seleciona a URL correspondente ao ambiente
const apiOrigin = isAndroidEmulator
  ? emulatorApiOrigin || defaultApiOrigin || "http://127.0.0.1:3000"
  : defaultApiOrigin || (deployed ? "" : "http://127.0.0.1:3000");

const linkHost =
  process.env.EXPO_PUBLIC_LINK_HOST ?? "app.acolira.com.br";

const spaceDomain =
  process.env.EXPO_PUBLIC_SPACE_DOMAIN ?? "acolira.com.br";

const appVersion =
  process.env.EXPO_PUBLIC_APP_VERSION ?? "0.28.0";

const easProjectId =
  process.env.EXPO_PUBLIC_EAS_PROJECT_ID ??
  Constants.easConfig?.projectId ??
  Constants.expoConfig?.extra?.eas?.projectId ??
  "";

// Segurança: ambientes publicados exigem HTTPS
if (deployed && (!apiOrigin || !apiOrigin.startsWith("https://"))) {
  throw new Error(
    "EXPO_PUBLIC_API_URL precisa usar HTTPS em staging/production"
  );
}

if (deployed && !easProjectId) {
  throw new Error(
    "EXPO_PUBLIC_EAS_PROJECT_ID é obrigatório em staging/production"
  );
}

if (!/^[a-z0-9.-]+$/i.test(linkHost)) {
  throw new Error("EXPO_PUBLIC_LINK_HOST inválido");
}

if (
  !/^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/i.test(
    spaceDomain
  )
) {
  throw new Error("EXPO_PUBLIC_SPACE_DOMAIN inválido");
}

if (deployed && spaceDomain.toLowerCase() === "localhost") {
  throw new Error(
    "EXPO_PUBLIC_SPACE_DOMAIN precisa ser público em staging/production"
  );
}

export const mobileEnvironment = {
  appEnv,
  apiOrigin,
  linkHost,
  spaceDomain,
  appVersion,
  easProjectId,
  deployed,
} as const;
