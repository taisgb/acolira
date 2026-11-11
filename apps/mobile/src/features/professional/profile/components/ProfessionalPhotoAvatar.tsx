import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { Image, StyleSheet, Text, View } from "react-native";
import {
  api,
  privateProfessionalPhotoDataUri,
  professionalLogoDataUri,
} from "@/lib/api";
import type { ProfessionalSpace } from "@/lib/types";
import { useAuth } from "@/providers/auth-provider";
import { colors } from "@/theme/tokens";

type PhotoStatus = { available: boolean; version: number };
type AvatarImage = {
  accountId: string;
  uri: string;
  kind: "personal-photo" | "space-logo";
};

// Apenas em memória. Reuso durante navegação sem reexibir as iniciais a cada foco.
let lastVerifiedAvatar: AvatarImage | null = null;

type Props = {
  initials: string;
  size?: number;
  revision?: number;
};

/**
 * Avatar da conta profissional.
 * Prioridade: foto pessoal privada -> logo autorizado do Espaco Profissional -> iniciais.
 * Imagens sao buscadas pela API autenticada; nenhuma URL publica e exposta.
 */
export function ProfessionalPhotoAvatar({ initials, size = 46, revision = 0 }: Props) {
  const { user } = useAuth();
  const accountId = user?.role === "PSYCHOLOGIST" ? user.id : null;
  const [image, setImage] = useState<AvatarImage | null>(() =>
    revision === 0 && accountId && lastVerifiedAvatar?.accountId === accountId
      ? lastVerifiedAvatar : null,
  );
  const [imageFailed, setImageFailed] = useState(false);
  const [resolving, setResolving] = useState(() =>
    !(revision === 0 && accountId && lastVerifiedAvatar?.accountId === accountId),
  );

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const cached = revision === 0 && accountId && lastVerifiedAvatar?.accountId === accountId
        ? lastVerifiedAvatar : null;
      // Uma nova visita não apaga a foto validada; atualizamos em segundo plano.
      if (cached) { setImage(cached); setResolving(false); }
      else { setImage(null); setResolving(true); }
      setImageFailed(false);

      if (!accountId) { setResolving(false); return () => { active = false; }; }

      const load = async () => {
        let refreshFailed = false;
        // A foto pessoal nao depende do plano nem da personalizacao.
        try {
          const status = await api<PhotoStatus>("/me/professional-photo/status");
          if (status.available) {
            const uri = await privateProfessionalPhotoDataUri();
            if (active) {
              const next: AvatarImage = { accountId, uri, kind: "personal-photo" };
              lastVerifiedAvatar = next;
              setImage(next);
              setResolving(false);
            }
            return;
          }
        } catch {
          refreshFailed = true;
          // A falta de foto nao deve impedir a consulta do logo autorizado.
        }

        // Logo do Espaco Profissional: somente se a API confirmar disponibilidade.
        try {
          const space = await api<ProfessionalSpace>("/me/professional-space");
          if (space.enabled && space.active && space.logoAvailable) {
            const uri = await professionalLogoDataUri("/me/professional-space/logo");
            if (active) {
              const next: AvatarImage = { accountId, uri, kind: "space-logo" };
              lastVerifiedAvatar = next;
              setImage(next);
              setResolving(false);
            }
            return;
          }
        } catch {
          refreshFailed = true;
          // Sem logo autorizado/acessivel: manter iniciais.
        }
        if (active) {
          // Conservar a imagem anterior apenas se houver erro de rede ao revalidar.
          if (!refreshFailed) {
            lastVerifiedAvatar = null;
            setImage(null);
          }
          setResolving(false);
        }
      };
      void load();

      return () => { active = false; };
    }, [accountId, revision]),
  );

  const currentImage = accountId && image?.accountId === accountId && !imageFailed ? image : null;
  const normalizedInitials = initials.trim().toLocaleUpperCase("pt-BR").slice(0, 3) || "P";

  return (
    <View
      style={[styles.frame, { width: size, height: size, borderRadius: size / 2 }]}
      importantForAccessibility="no"
    >
      {currentImage ? (
        <Image
          source={{ uri: currentImage.uri }}
          resizeMode={currentImage.kind === "space-logo" ? "contain" : "cover"}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          onError={() => setImageFailed(true)}
        />
      ) : resolving ? null : (
        <Text numberOfLines={1} style={[styles.initials, { fontSize: size * 0.28 }]}>
          {normalizedInitials}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    backgroundColor: "#E9F0E7",
  },
  initials: { color: colors.primary, fontWeight: "800", includeFontPadding: false },
});
