"use client";
import type { CSSProperties } from "react";
import type { PatientProfessionalSpace } from "@/lib/types";
import { accentForTheme } from "@/lib/professional-space";
export function PatientProfessionalIdentity({space, logoUrl}: {space: PatientProfessionalSpace; logoUrl: string}) {
  return (        <section style={{"--primary":accentForTheme(space.accentTheme)} as CSSProperties} className="professional-welcome patient-professional-context">
          <div className="professional-welcome-main patient-professional-hero">
            <span className="professional-welcome-mark patient-professional-mark">
              {space.logoAvailable ? (
                <span
                  className="space-image"
                  style={{ backgroundImage: `url('${logoUrl}')` }}
                  aria-hidden
                />
              ) : (
                space.spaceName.slice(0, 2).toUpperCase()
              )}
            </span>
            <div className="patient-professional-copy">
              <div className="eyebrow">SEU ESPAÇO DE ACOMPANHAMENTO</div>
              <h2>{space.professionalName}</h2>
              <small>{space.spaceName}</small>
            </div>
          </div>

          <div className="patient-professional-content">
            <p className="patient-professional-message">
              {space.welcomeMessage || "Este é o seu espaço de acompanhamento entre sessões. Aqui você pode registrar emoções e pontos importantes para retomar no seu acompanhamento."}
            </p>
            {space.guidance && (
              <div className="professional-guidance patient-professional-guidance">
                <strong>Orientação para você</strong>
                <p>{space.guidance}</p>
              </div>
            )}
            <div className="professional-welcome-platform patient-professional-signature"><span />acolira · acompanhamento entre sessões</div>
          </div>
        </section>);
}
