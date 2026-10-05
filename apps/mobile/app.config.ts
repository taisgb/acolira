import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const host=process.env.EXPO_PUBLIC_LINK_HOST ?? "app.acolira.com.br";
  const projectId=process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  return {
    ...(config as ExpoConfig),
    name:"Acolira",slug:"acolira",scheme:"acolira",version:"0.28.0",orientation:"portrait",userInterfaceStyle:"light",newArchEnabled:true,
    ios:{...config.ios,supportsTablet:false,bundleIdentifier:"br.com.acolira.app",associatedDomains:[`applinks:${host}`]},
    android:{...config.android,package:"br.com.acolira.app",intentFilters:[{action:"VIEW",autoVerify:true,data:[{scheme:"https",host,pathPrefix:"/accept-invitation"}],category:["BROWSABLE","DEFAULT"]}]},
    extra:{...config.extra,eas:projectId?{projectId}:config.extra?.eas},
  };
};
