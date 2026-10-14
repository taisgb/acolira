"use client";
import type { CSSProperties } from "react";
import { Leaf } from "lucide-react";
import type { PatientProfessionalSpace } from "@/lib/types";
import { accentForTheme } from "@/lib/professional-space";

/**
 * Botanical ornament drawn in SVG to keep the Home scalable at any viewport.
 * Decoration never receives focus or hides clinical information.
 */
function BotanicalBranch({ position }: { position: "left" | "middle" | "right" }) {
  return (
    <svg
      className={`patient-hero-branch patient-hero-branch--${position}`}
      viewBox="0 0 270 370"
      fill="none"
      aria-hidden="true"
      focusable="false"
      preserveAspectRatio="xMidYMax meet"
    >
      <path d="M48 377C79 327 89 293 98 252C112 193 162 128 234 -7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" opacity=".22" />
      <path d="M91 277C63 251 36 239 4 244M112 220C76 206 60 178 48 150M145 163C163 123 193 99 237 92M177 105C155 68 160 32 184 3M110 227C145 206 182 208 210 220M70 332C44 317 21 319 0 331" stroke="currentColor" strokeWidth="1.5" opacity=".2" />
      <g fill="currentColor" fillOpacity=".34">
        <path d="M91 276C59 271 26 257 4 244C26 222 69 238 91 276Z" />
        <path d="M95 274C72 245 53 207 58 181C86 201 110 237 95 274Z" />
        <path d="M112 220C76 209 51 181 48 150C81 156 109 182 112 220Z" />
        <path d="M114 216C115 183 128 155 157 137C166 170 145 202 114 216Z" />
        <path d="M145 163C159 126 190 104 237 92C227 127 187 160 145 163Z" />
        <path d="M177 105C151 73 152 34 184 3C195 43 192 80 177 105Z" />
        <path d="M177 106C193 75 221 59 263 57C253 91 219 108 177 106Z" />
        <path d="M110 227C148 202 185 202 210 220C183 242 140 250 110 227Z" />
        <path d="M70 332C48 302 17 303 0 331C25 346 52 346 70 332Z" />
      </g>
      <g stroke="currentColor" strokeWidth=".8" opacity=".12">
        <path d="M91 276L4 244M112 220L48 150M145 163L237 92M177 105L184 3M110 227L210 220" />
      </g>
    </svg>
  );
}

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
      style={{ "--primary": accentForTheme(space.accentTheme) } as CSSProperties}
      className={`professional-welcome patient-professional-context${featured ? " patient-identity-featured" : ""}`}
      aria-label={`Espaço de acompanhamento com ${space.professionalName}`}
    >
      {featured && (
        <div className="patient-hero-foliage" aria-hidden="true">
          <BotanicalBranch position="left" />
          <BotanicalBranch position="middle" />
          <BotanicalBranch position="right" />
        </div>
      )}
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
