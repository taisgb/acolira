import Constants from "expo-constants";
const appEnv = process.env.EXPO_PUBLIC_APP_ENV ?? "development";
const apiOrigin = process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, "") ?? "";
const linkHost = process.env.EXPO_PUBLIC_LINK_HOST ?? "app.acolira.com.br";
const spaceDomain = process.env.EXPO_PUBLIC_SPACE_DOMAIN ?? "acolira.com.br";
const appVersion = process.env.EXPO_PUBLIC_APP_VERSION ?? "0.28.0";
const easProjectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID ?? Constants.easConfig?.projectId ?? Constants.expoConfig?.extra?.eas?.projectId ?? "";
const deployed = appEnv === "staging" || appEnv === "production";

if (deployed && (!apiOrigin || !apiOrigin.startsWith("https://"))) throw new Error("EXPO_PUBLIC_API_URL precisa usar HTTPS em staging/production");
if (deployed && !easProjectId) throw new Error("EXPO_PUBLIC_EAS_PROJECT_ID é obrigatório em staging/production");
if (!/^[a-z0-9.-]+$/i.test(linkHost)) throw new Error("EXPO_PUBLIC_LINK_HOST inválido");
if (!/^(?:localhost|(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})$/i.test(spaceDomain)) throw new Error("EXPO_PUBLIC_SPACE_DOMAIN inválido");
if (deployed && spaceDomain.toLowerCase() === "localhost") throw new Error("EXPO_PUBLIC_SPACE_DOMAIN precisa ser público em staging/production");

export const mobileEnvironment = { appEnv, apiOrigin: apiOrigin || "http://127.0.0.1:3000", linkHost, spaceDomain, appVersion, easProjectId, deployed } as const;
