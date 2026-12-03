import Image from "next/image";

/**
 * Logo oficial Acolira (direção Vínculo · traço único).
 * Arquivos em /public/brand. Regras: cores fixas da marca (nunca o tema da psicóloga),
 * horizontal ≥ 120 px de largura, símbolo ≥ 32 px (abaixo disso use "symbol-small").
 */
const SOURCES = {
  horizontal: { green: "/brand/acolira-horizontal.svg", paper: "/brand/acolira-horizontal-papel.svg", ratio: 760 / 131 },
  vertical: { green: "/brand/acolira-vertical.svg", paper: "/brand/acolira-vertical.svg", ratio: 526 / 387 },
  symbol: { green: "/brand/acolira-simbolo.svg", paper: "/brand/acolira-simbolo-papel.svg", ratio: 1 },
  "symbol-small": { green: "/brand/acolira-simbolo-pequeno.svg", paper: "/brand/acolira-simbolo-pequeno.svg", ratio: 1 },
} as const;

export type LogoVariant = keyof typeof SOURCES;

export function Logo({
  variant = "horizontal",
  tone = "green",
  height = 28,
  decorative = false,
  className,
}: {
  variant?: LogoVariant;
  /** "paper" = versão clara, para fundo verde ou verde noite. */
  tone?: "green" | "paper";
  /** Altura em px; a largura segue a proporção do arquivo. */
  height?: number;
  /** true quando o nome "Acolira" já aparece em texto ao lado. */
  decorative?: boolean;
  className?: string;
}) {
  const source = SOURCES[variant];
  return (
    <Image
      src={source[tone]}
      alt={decorative ? "" : "Acolira"}
      aria-hidden={decorative || undefined}
      width={Math.round(height * source.ratio)}
      height={height}
      style={{ width: Math.round(height * source.ratio), height }}
      className={className ? `logo ${className}` : "logo"}
      unoptimized
      priority
    />
  );
}
