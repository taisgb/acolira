import { webLegacy } from "./semantic";
import { white } from "./primitives";

/** Appearance changes surfaces, never professional identity or emotion colors. */
export const APPEARANCE = {
  light: {
    canvas: webLegacy.cream, surface: webLegacy.surface,
    subtle: webLegacy.surfaceSubtle, quiet: webLegacy.surfaceQuiet,
    ink: webLegacy.ink, muted: webLegacy.muted,
    border: webLegacy.border, borderStrong: webLegacy.borderStrong,
    danger: webLegacy.danger,
    dangerFill: webLegacy.colorDestructive, onDanger: white,
  },
  dark: {
    canvas: "#15171A", surface: "#23262B", subtle: "#292D33", quiet: "#1B1E23",
    ink: "#F1F2F4", muted: "#B7BDC5", border: "#383D45", borderStrong: "#4C525B",
    danger: "#F29D98",
    dangerFill: webLegacy.colorDestructive, onDanger: white,
  },
} as const;

export type Appearance = keyof typeof APPEARANCE;

/** DOM adapter, additive to the existing native and legacy token contracts. */
export function appearanceCss(): string {
  const names = {
    canvas: "cream", surface: "surface", subtle: "surface-subtle", quiet: "surface-quiet",
    ink: "ink", muted: "muted", border: "border", borderStrong: "border-strong", danger: "danger",
  } as const;
  return Object.entries(APPEARANCE).map(([mode, values]) =>
    `${mode === "light" ? ":root" : ':root[data-appearance="dark"]'} {\n` +
    `  color-scheme: ${mode};\n` +
    Object.entries(values).map(([name, value]) => `  --ds-appearance-${name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)}: ${value};`).join("\n") +
    (mode === "dark" ? "\n" + Object.entries(names).map(([name, alias]) =>
      `  --${alias}: var(--ds-appearance-${name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)});`).join("\n") +
      "\n  --ds-legacy-color-card: var(--surface);\n  --ds-legacy-color-muted: var(--surface-subtle);\n  --ds-legacy-color-border: var(--border);\n  --ds-legacy-color-destructive: var(--ds-appearance-danger-fill);" : "") +
    "\n}\n").join("");
}
