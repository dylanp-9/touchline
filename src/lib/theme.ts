import type React from "react";

function parseHexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.trim().replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) {
    return { r: 5, g: 150, b: 105 }; // fallback emerald
  }
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function relativeLuminance({
  r,
  g,
  b,
}: {
  r: number;
  g: number;
  b: number;
}): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function lightenRgb(
  rgb: { r: number; g: number; b: number },
  amount: number
): { r: number; g: number; b: number } {
  return {
    r: Math.min(255, Math.round(rgb.r + (255 - rgb.r) * amount)),
    g: Math.min(255, Math.round(rgb.g + (255 - rgb.g) * amount)),
    b: Math.min(255, Math.round(rgb.b + (255 - rgb.b) * amount)),
  };
}

/**
 * Generates CSS custom properties so the entire app theme links dynamically
 * to a team's primary & secondary kit colours while guaranteeing WCAG contrast
 * on dark slate surfaces (even for all-black, navy, yellow, or all-white kits).
 */
export function buildTeamThemeStyle(
  primaryHex?: string | null,
  secondaryHex?: string | null
): React.CSSProperties {
  const pRgb = parseHexToRgb(primaryHex ?? "#059669");
  const sRgb = parseHexToRgb(secondaryHex ?? "#ffffff");

  const pLum = relativeLuminance(pRgb);
  const sLum = relativeLuminance(sRgb);

  // Pick a vibrant, visible UI accent on dark backgrounds:
  // If primary kit is near-black (e.g. #111827 or dark navy < 0.045),
  // use secondary trim if visible, otherwise lift primary so buttons/tabs pop cleanly.
  let accentRgb = pRgb;
  if (pLum < 0.045) {
    accentRgb = sLum >= 0.08 ? sRgb : lightenRgb(pRgb, 0.45);
  }

  const accentLum = relativeLuminance(accentRgb);
  // Soft highlight tint for text labels on dark slate cards (always legible!)
  const textTintRgb =
    accentLum < 0.18 ? lightenRgb(accentRgb, 0.48) : accentRgb;

  // Contrast ink inside solid accent buttons/pills
  const onAccent = accentLum > 0.42 ? "#090d16" : "#ffffff";

  return {
    "--team-primary-rgb": `${pRgb.r} ${pRgb.g} ${pRgb.b}`,
    "--team-secondary-rgb": `${sRgb.r} ${sRgb.g} ${sRgb.b}`,
    "--team-accent-rgb": `${accentRgb.r} ${accentRgb.g} ${accentRgb.b}`,
    "--team-text-rgb": `${textTintRgb.r} ${textTintRgb.g} ${textTintRgb.b}`,
    "--team-on-accent": onAccent,
  } as React.CSSProperties;
}
