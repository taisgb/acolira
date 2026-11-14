"use client";

import { withStyles } from "@/shared/lib/css-modules";
import viewStyles from "./ProfessionalSpacePublic.module.css";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { CalendarDays, Globe2, Leaf, MessageCircle } from "lucide-react";
import type { PublicProfessionalSpace } from "@/lib/types";
import { accentStyleVars } from "@/features/professional-space/model/professional-space";


function InstagramMark() {
  return (
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect width="18" height="18" x="3" y="3" rx="5" ry="5" />
      <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37Z" />
      <path d="M17.5 6.5h.01" />
    </svg>
  );
}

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
    <div className={withStyles(viewStyles, "professional-public-identity")}>
      <div className={withStyles(viewStyles, "professional-public-logo")} aria-hidden={!space.logoAvailable}>
        {space.logoAvailable ? (
          <span
            className={withStyles(viewStyles, "space-image")}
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
      <div className={withStyles(viewStyles, "professional-public-eyebrow")}>ESPAÇO PROFISSIONAL</div>
      {preview ? <h2>{space.spaceName}</h2> : <h1>{space.spaceName}</h1>}
      <p className={withStyles(viewStyles, "professional-public-owner")}>
        Acompanhamento com {space.professionalName}
      </p>
      {space.registration && (
        <p className={withStyles(viewStyles, "professional-public-registration")}>{space.registration}</p>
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
      ? { href: space.instagramUrl, label: "Instagram", icon: <InstagramMark /> }
      : null,
  ].filter(link => { if (!link) return false; try { return new URL(link.href).protocol === "https:"; } catch { return false; } }) as Array<{
    href: string;
    label: string;
    icon: ReactNode;
  }>;

  if (!links.length) return null;

  return (
    <nav className={withStyles(viewStyles, "professional-public-links")} aria-label="Links profissionais">
      {links.map(({ href, label, icon }) => (
        <a key={label} href={href} target="_blank" rel="noopener noreferrer">
          {icon}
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
    <div className={withStyles(viewStyles, `professional-public-page${preview ? " is-preview" : ""}${showLinks ? " is-presentation" : ""}`)} style={style} data-accent="personalized">
      <header className={withStyles(viewStyles, "professional-public-topbar")}>
        <Link href="/" className={withStyles(viewStyles, "brand professional-public-brand")} aria-label="Acolira">
          <Leaf aria-hidden="true" />
          acolira<span>•</span>
        </Link>
        <span className={withStyles(viewStyles, "professional-public-topline")}>
          TECNOLOGIA A SERVIÇO DO CUIDADO
        </span>
      </header>

      <LayoutTag className={withStyles(viewStyles, "professional-public-layout")}>
        <section className={withStyles(viewStyles, "professional-public-story")} aria-label="Acolira">
          <div className={withStyles(viewStyles, "professional-public-story-copy")}>
            <div className={withStyles(viewStyles, "professional-public-kicker")}>
              <span aria-hidden="true" />
              ESPAÇO PROFISSIONAL
            </div>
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
          <div className={withStyles(viewStyles, "professional-public-room")} aria-hidden="true" />
        </section>

        <section className={withStyles(viewStyles, "professional-public-panel")}>
          <div className={withStyles(viewStyles, "professional-public-card")}>
            <ProfessionalIdentity space={space} slug={slug} logoUrl={logoUrl} preview={preview} />

            {showWelcome && space.welcomeMessage && (
              <div className={withStyles(viewStyles, "professional-public-welcome")}>
                <span aria-hidden="true" />
                <p>{space.welcomeMessage}</p>
              </div>
            )}

            {showLinks && space.publicBio && <p className={withStyles(viewStyles, "professional-public-bio")}>{space.publicBio}</p>}
            {showLinks && <ProfessionalLinks space={space} />}

            {children}

            <div className={withStyles(viewStyles, "professional-public-powered")}>
              <Leaf size={16} aria-hidden="true" />
              <span>Tecnologia Acolira</span>
            </div>
          </div>
        </section>
      </LayoutTag>
    </div>
  );
}
