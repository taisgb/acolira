import { ACCENT_PALETTES, defaultAccentPalette, type AccentPalette, type AccentTheme } from "./themes";

/** Shared contrast-safe shades; existing named palettes remain unchanged. */
export function paletteForHex(hex?: string | null) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) return null;
  const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const luminance = (values: number[]) => values.reduce((sum, value, i) => {
    const c = value / 255;
    return sum + (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4) * [ .2126, .7152, .0722 ][i]!;
  }, 0);
  // 7:1 against white also keeps strong text readable on the tinted surfaces.
  while (luminance(rgb) > .10) for (let i = 0; i < 3; i++) rgb[i] = Math.floor(rgb[i]! * .95);
  const color = (white: number, scale = 1) => '#' + rgb.map(c => Math.round(c * scale * (1 - white) + 255 * white).toString(16).padStart(2, '0')).join('').toUpperCase();
  return { strong: color(0), pressed: color(0, .82), soft: color(.90), faint: color(.97), border: color(.72) };
}

/**
 * Mesma semântica do antigo paletteForTheme do mobile: HEX válido (e autorizado) vence o tema;
 * sem HEX usa o tema; sem tema usa a paleta padrão. `customColorEnabled` omitido = autorizado.
 */
export function resolveAccentPalette(input: {
  theme?: AccentTheme | null;
  accentHex?: string | null;
  customColorEnabled?: boolean;
}): AccentPalette {
  const hex = input.customColorEnabled === false ? null : input.accentHex;
  return paletteForHex(hex) ?? (input.theme ? ACCENT_PALETTES[input.theme] : defaultAccentPalette);
}
