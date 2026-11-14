"use client";
import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./PatientProfessionalIdentity.module.css";
import type { CSSProperties } from "react";
import { Leaf } from "lucide-react";
import type { PatientProfessionalSpace } from "@/lib/types";
import { accentStyleVars } from "@/features/professional-space/model/professional-space";

/**
 * A identidade profissional do espaço de acompanhamento é exibida na Home do paciente, com logotipo, nome do profissional, nome do espaço,
 *  mensagem de boas-vindas e orientação.
 * O logotipo é exibido se disponível, caso contrário, as iniciais do profissional são mostradas.
 * A identidade padrão permanece inalterada para a visualização ao vivo do profissional.
 *
 * @param space - Objeto contendo informações do espaço profissional do paciente, incluindo nome do profissional, nome do espaço, mensagem de boas-vindas, orientação, tema de destaque e disponibilidade do logotipo.
 * @param logoUrl - URL do logotipo do espaço profissional.
 * @param featured - Indica se a identidade deve ser exibida em destaque na Home do paciente (padrão: false).
 * A apresentação em destaque é exclusivamente para a Home do paciente.
 * A identidade padrão permanece inalterada para a visualização ao vivo do profissional.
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
  const professionalName =
  typeof space.professionalName === "string"
    ? space.professionalName.trim()
    : "";

  const initials = professionalName
    ? professionalName
        .split(/\s+/)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join("")
    : "";

  return (
    <section
      style={accentStyleVars(space.accentTheme, space.accentHex) as CSSProperties}
      className={withStyles(viewStyles, `professional-welcome patient-professional-context${featured ? " patient-identity-featured" : ""}`)}
      aria-label={
        professionalName
          ? `Espaço de acompanhamento com ${professionalName}`
          : "Espaço de acompanhamento"
      }
    >
      <div className={withStyles(viewStyles, "professional-welcome-main patient-professional-hero")}>
        <span className={withStyles(viewStyles, "professional-welcome-mark patient-professional-mark")} aria-hidden="true">
          {space.logoAvailable ? (
            <span className={withStyles(viewStyles, "space-image")} style={{ backgroundImage: `url('${logoUrl}')` }} />
          ) : (
            initials || "•"
          )}
        </span>
        <div className={withStyles(viewStyles, "patient-professional-copy")}>
          <div className={withStyles(viewStyles, "eyebrow")}>SEU ESPAÇO DE ACOMPANHAMENTO</div>
          <h2>{professionalName || "Espaço de acompanhamento"}</h2>
          <small>{space.spaceName}</small>
          {featured && (
            <p className={withStyles(viewStyles, "patient-featured-intro")}>
              {space.welcomeMessage || "Este é seu espaço para acompanhar como você está se sentindo entre as sessões, no seu tempo e do seu jeito."}
            </p>
          )}
        </div>
      </div>
      <div className={withStyles(viewStyles, "patient-professional-content")}>
        {!featured && (
          <p className={withStyles(viewStyles, "patient-professional-message")}>
            {space.welcomeMessage || "Este é o seu espaço de acompanhamento entre sessões. Aqui você pode registrar emoções e pontos importantes para retomar no seu acompanhamento."}
          </p>
        )}
        {space.guidance ? (
          <div className={withStyles(viewStyles, "professional-guidance patient-professional-guidance")}>
            {featured && <Leaf size={22} strokeWidth={1.6} aria-hidden="true" />}
            <div>
              <strong>Uma orientação para você</strong>
              <p>{space.guidance}</p>
            </div>
          </div>
        ) : featured ? (
          <div className={withStyles(viewStyles, "professional-guidance patient-professional-guidance")}>
            <Leaf size={22} strokeWidth={1.6} aria-hidden="true" />
            <div>
              <strong>Um espaço para você</strong>
              <p>Registre suas emoções e o que deseja conversar na próxima sessão, no seu próprio ritmo.</p>
            </div>
          </div>
        ) : null}
        {!featured && <div className={withStyles(viewStyles, "professional-welcome-platform patient-professional-signature")}><span />acolira · acompanhamento entre sessões</div>}
      </div>
    </section>
  );
}
