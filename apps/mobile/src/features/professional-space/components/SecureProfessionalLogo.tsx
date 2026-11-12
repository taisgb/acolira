import { useEffect, useState } from "react";
import { Image, StyleSheet, Text, View } from "react-native";
import { professionalLogoDataUri } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

type Props = {
  path: "/patient/professional-space/logo" | "/me/professional-space/logo";
  name: string;
  available: boolean;
  accent: string;
  border: string;
  soft: string;
  size: number;
};

/** Uses the same authenticated logo endpoints as the professional space. */
export function SecureProfessionalLogo({ path, name, available, accent, border, soft, size }: Props) {
  const { user } = useAuth();
  const [image, setImage] = useState<{ key: string; uri: string } | null>(null);
  const imageKey = `${user?.id ?? ""}:${path}:${name}`;
  useEffect(() => {
    let active = true;
    setImage(null);
    if (available && user) void professionalLogoDataUri(path).then(uri => {
      if (active) setImage({ key: imageKey, uri });
    }).catch(() => { if (active) setImage(null); });
    return () => { active = false; };
  }, [path, available, imageKey]);
  const initials = name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toLocaleUpperCase("pt-BR") || "A";
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={name ? `Logo de ${name}` : "Identidade profissional"}
      style={[styles.frame, { width: size, height: size, borderRadius: size / 2, borderColor: border, backgroundColor: soft }]}>
      {available && image?.key === imageKey ? (
        <Image source={{ uri: image.uri }} resizeMode="contain" style={styles.image} onError={() => setImage(null)} accessible={false} />
      ) : (
        <Text style={{ color: accent, fontSize: size * 0.3, fontWeight: "700" }}>{initials}</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderWidth: 1, overflow: "hidden", alignItems: "center", justifyContent: "center", flexShrink: 0 },
  image: { width: "100%", height: "100%" },
});
