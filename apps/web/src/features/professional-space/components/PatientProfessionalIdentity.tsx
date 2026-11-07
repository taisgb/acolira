"use client";
import type { CSSProperties } from "react";
import { Leaf } from "lucide-react";
import type { PatientProfessionalSpace } from "@/lib/types";
import { accentForTheme } from "@/features/professional-space/model/professional-space";

/**
 * The featured presentation is exclusively for the patient's Home.
 * The default identity remains unchanged for the professional's live preview.
 */
export function PatientProfessionalIdentity({
  space,
  logoUrl,
  featured = false,
}: {
  space: PatientProfessionalSpace;
  logoUrl: string;
  featured?: boolean;
}) {
  const initials = space.professionalName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toLocaleUpperCase("pt-BR");

  return (
    <section
      style={{ "--primary": accentForTheme(space.accentTheme, space.accentHex) } as CSSProperties}
      className={`professional-welcome patient-professional-context${featured ? " patient-identity-featured" : ""}`}
      aria-label={`Espaço de acompanhamento com ${space.professionalName}`}
    >
      <div className="professional-welcome-main patient-professional-hero">
        <span className="professional-welcome-mark patient-professional-mark" aria-hidden="true">
          {space.logoAvailable ? (
            <span className="space-image" style={{ backgroundImage: `url('${logoUrl}')` }} />
          ) : (
            initials || "•"
          )}
        </span>
        <div className="patient-professional-copy">
          <div className="eyebrow">SEU ESPAÇO DE ACOMPANHAMENTO</div>
          <h2>{space.professionalName}</h2>
          <small>{space.spaceName}</small>
          {featured && (
            <p className="patient-featured-intro">
              {space.welcomeMessage || "Este é seu espaço para acompanhar como você está se sentindo entre as sessões, no seu tempo e do seu jeito."}
            </p>
          )}
        </div>
      </div>
      <div className="patient-professional-content">
        {!featured && (
          <p className="patient-professional-message">
            {space.welcomeMessage || "Este é o seu espaço de acompanhamento entre sessões. Aqui você pode registrar emoções e pontos importantes para retomar no seu acompanhamento."}
          </p>
        )}
        {space.guidance ? (
          <div className="professional-guidance patient-professional-guidance">
            {featured && <Leaf size={22} strokeWidth={1.6} aria-hidden="true" />}
            <div>
              <strong>Uma orientação para você</strong>
              <p>{space.guidance}</p>
            </div>
          </div>
        ) : featured ? (
          <div className="professional-guidance patient-professional-guidance">
            <Leaf size={22} strokeWidth={1.6} aria-hidden="true" />
            <div>
              <strong>Um espaço para você</strong>
              <p>Registre suas emoções e o que deseja conversar na próxima sessão, no seu próprio ritmo.</p>
            </div>
          </div>
        ) : null}
        {!featured && <div className="professional-welcome-platform patient-professional-signature"><span />acolira · acompanhamento entre sessões</div>}
      </div>
    </section>
  );
}
