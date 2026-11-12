"use client";
import { createContext, useContext, type ReactNode } from "react";
import { useResource } from "@/shared/hooks/useResource";
import type { ProfessionalSpace } from "@/lib/types";

type OwnSpace = ReturnType<typeof useResource<ProfessionalSpace>>;
const idle = { data: null, error: "", loading: false, reload: () => {}, replace: () => {} } as unknown as OwnSpace;
const OwnSpaceContext = createContext<OwnSpace>(idle);

/** Espaço profissional da própria psicóloga: uma única consulta compartilhada entre Shell (tema) e tela de configurações. Só em memória; use `key={user.id}`. */
export function ProfessionalOwnSpaceProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const resource = useResource<ProfessionalSpace>(enabled ? "/me/professional-space" : null);
  return <OwnSpaceContext.Provider value={resource}>{children}</OwnSpaceContext.Provider>;
}
export const useProfessionalOwnSpace = () => useContext(OwnSpaceContext);
