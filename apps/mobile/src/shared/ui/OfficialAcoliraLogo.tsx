import { Image } from "react-native";

/** Marca oficial existente no repositório, sem recriar símbolos ou cores por CSS. */
export function OfficialAcoliraLogo({ width = 122 }: { width?: number }) {
  return (
    <Image
      accessibilityLabel="Acolira"
      source={require("../../../assets/patient/home/acolira-logo.png")}
      resizeMode="contain"
      style={{ width, height: width * (376 / 1136) }}
    />
  );
}
