/// <reference types="node" />

import { existsSync } from "node:fs";
import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const host =
    process.env.EXPO_PUBLIC_LINK_HOST ?? "app.acolira.com.br";

  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;

  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON ??
    (existsSync("./google-services.json")
      ? "./google-services.json"
      : config.android?.googleServicesFile);

  const plugins = config.plugins ?? [];

  return {
    ...(config as ExpoConfig),

    name: "Acolira",
    slug: "acolira",
    scheme: "acolira",
    version: "0.28.0",
    orientation: "portrait",
    userInterfaceStyle: "light",

    plugins: [
      ...plugins,
      ...(
        plugins.some((plugin) =>
          typeof plugin === "string"
            ? plugin === "expo-sharing"
            : plugin[0] === "expo-sharing"
        )
          ? []
          : ["expo-sharing"]
      ),
    ],

    ios: {
      ...config.ios,
      supportsTablet: false,
      bundleIdentifier: "br.com.acolira.app",
      associatedDomains: [`applinks:${host}`],
    },

    android: {
      ...config.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
      permissions: [
        ...new Set([
          ...(config.android?.permissions ?? []),
          "android.permission.POST_NOTIFICATIONS",
        ]),
      ],
      package: "br.com.acolira.app",
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: true,
          data: [
            {
              scheme: "https",
              host,
              pathPrefix: "/accept-invitation",
            },
            {
              scheme: "https",
              host,
              path: "/confirm-email-change",
            },
          ],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },

    extra: {
      ...config.extra,
      eas: projectId
        ? { projectId }
        : config.extra?.eas,
    },
  };
};
