"use client";

import { CalendarDays, Globe2, MessageCircle } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Logo } from "@/shared/ui/Logo";
import type { PublicProfessionalSpace } from "@/lib/types";
import { accentStyleVars } from "@/features/professional-space/model/professional-space";


type ProfessionalSpacePublicFrameProps = {
  space: PublicProfessionalSpace;
  slug: string;
  children: ReactNode;
  showWelcome?: boolean;
  showLinks?: boolean;
  logoUrl?: string;
  preview?: boolean;
};

function ProfessionalIdentity({
  space,
  slug,
  logoUrl,
  preview = false,
}: {
  space: PublicProfessionalSpace;
  slug: string;
  logoUrl?: string;
  preview?: boolean;
}) {
  return (
    <div className="professional-public-identity">
      <div className="professional-public-logo" aria-hidden={!space.logoAvailable}>
        {space.logoAvailable ? (
          <span
            className="space-image"
            style={{
              backgroundImage: `url('${logoUrl ?? `/api/backend/public/professional-spaces/${slug}/logo`}')`,
            }}
            role="img"
            aria-label={`Identidade visual de ${space.spaceName}`}
          />
        ) : (
          <span>{space.spaceName.slice(0, 2).toUpperCase()}</span>
        )}
      </div>
      {preview ? <h2>{space.spaceName}</h2> : <h1>{space.spaceName}</h1>}
      <p className="professional-public-owner">
        Acompanhamento com {space.professionalName}
      </p>
      {space.registration && (
        <p className="professional-public-registration">{space.registration}</p>
      )}
    </div>
  );
}

function ProfessionalLinks({ space }: { space: PublicProfessionalSpace }) {
  const links = [
    space.siteUrl
      ? { href: space.siteUrl, label: "Site", icon: <Globe2 size={19} aria-hidden="true" /> }
      : null,
    space.schedulingUrl
      ? { href: space.schedulingUrl, label: "Agendamento", icon: <CalendarDays size={19} aria-hidden="true" /> }
      : null,
    space.whatsappUrl
      ? { href: space.whatsappUrl, label: "WhatsApp", icon: <MessageCircle size={19} aria-hidden="true" /> }
      : null,
    space.instagramUrl
      ? { href: space.instagramUrl, label: "Instagram" }
      : null,
  ].filter(link => { if (!link) return false; try { return new URL(link.href).protocol === "https:"; } catch { return false; } }) as Array<{
    href: string;
    label: string;
  }>;

  if (!links.length) return null;

  return (
    <nav className="professional-public-links" aria-label="Links profissionais">
      {links.map(({ href, label }) => (
        <a key={label} href={href} target="_blank" rel="noopener noreferrer">
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}

export function ProfessionalSpacePublicFrame({
  space,
  slug,
  children,
  showWelcome = false,
  showLinks = false,
  logoUrl,
  preview = false,
}: ProfessionalSpacePublicFrameProps) {
  const style = accentStyleVars(space.accentTheme, space.accentHex) as CSSProperties;
  // Avoid a second main landmark when embedded in the settings preview.
  const LayoutTag = preview ? "div" : "main";

  return (
    <div className={`professional-public-page${preview ? " is-preview" : ""}${showLinks ? " is-presentation" : ""}`} style={style} data-accent="personalized">
      <header className="professional-public-topbar">
        <Link href="/" className="brand professional-public-brand" aria-label="Acolira">
          <Logo height={28} decorative />
        </Link>
        <span className="professional-public-topline">
          TECNOLOGIA A SERVIÇO DO CUIDADO
        </span>
      </header>

      <LayoutTag className="professional-public-layout">
        <section className="professional-public-story" aria-label="Acolira">
          <div className="professional-public-story-copy">
            <h2>
              Um espaço
              <br />
              para o que
              <br />
              realmente importa.
            </h2>
            <p>
              Pequenos registros.
              <br />
              Novas perspectivas.
            </p>
          </div>
          <div className="professional-public-room" aria-hidden="true" />
        </section>

        <section className="professional-public-panel">
          <div className="professional-public-card">
            <ProfessionalIdentity space={space} slug={slug} logoUrl={logoUrl} preview={preview} />

            {showWelcome && space.welcomeMessage && (
              <div className="professional-public-welcome">
                <span aria-hidden="true" />
                <p>{space.welcomeMessage}</p>
              </div>
            )}

            {showLinks && space.publicBio && <p className="professional-public-bio">{space.publicBio}</p>}
            {showLinks && <ProfessionalLinks space={space} />}

            {children}

            <div className="professional-public-powered">
              <span>Tecnologia</span>
              <Logo height={16} />
            </div>
          </div>
        </section>
      </LayoutTag>
    </div>
  );
}
