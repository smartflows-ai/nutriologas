const FALLBACK_RGB = "22 163 74";

// Converts "#16a34a" or "#1f2" into "22 163 74" so Tailwind can apply opacity modifiers (bg-primary/10).
export function hexToRgbChannels(hex: string | null | undefined): string {
  if (!hex) return FALLBACK_RGB;
  const clean = hex.trim().replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return FALLBACK_RGB;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `${r} ${g} ${b}`;
}

const LIGHT_TEXT = "#ffffff";
const DARK_TEXT = "#111827";
const LUMINANCE_THRESHOLD = 0.179;

/**
 * Text color that stays readable on the tenant's primary color: white or near-black, whichever contrasts more
 * (WCAG relative luminance of "r g b" channels). Anything unreadable falls back to white.
 */
export function readableTextOn(rgbChannels: string): string {
  const parts = rgbChannels.trim().split(/\s+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return LIGHT_TEXT;
  const [r, g, b] = parts.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > LUMINANCE_THRESHOLD ? DARK_TEXT : LIGHT_TEXT;
}

// The surfaces a chart sits on: a white card, and a gray-900 card in dark mode.
const LIGHT_SURFACE = "#ffffff";
const DARK_SURFACE = "#111827";
const MARK_CONTRAST = 3;
// The darkest light surface and the lightest dark one that brand-colored text sits on (the menu's active row).
const LIGHT_TEXT_SURFACE = "#f3f4f6";
const DARK_TEXT_SURFACE = "#1f2937";
const TEXT_CONTRAST = 4.5;

function luminanceOf(hex: string): number {
  const [r, g, b] = hexToRgbChannels(hex).split(" ").map((value) => {
    const c = Number(value) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [high, low] = [luminanceOf(a), luminanceOf(b)].sort((x, y) => y - x);
  return (high + 0.05) / (low + 0.05);
}

/**
 * The business color for chart marks on a surface: the color itself when it shows (3:1), else the same color moved
 * toward black on a light surface, or toward white on a dark one, only as far as needed.
 */
export function chartColorOn(hex: string, surface: string, minimum: number = MARK_CONTRAST): string {
  const channels = hexToRgbChannels(hex).split(" ").map(Number);
  const target = luminanceOf(surface) > LUMINANCE_THRESHOLD ? 0 : 255;
  for (let step = 0; step <= 20; step += 1) {
    const mixed = channels.map((c) => Math.round(c + (target - c) * (step / 20)));
    const color = `#${mixed.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
    if (contrastRatio(color, surface) >= minimum) return color;
  }
  return target === 0 ? "#000000" : "#ffffff";
}

export function themeColorVars(colors: { primaryColor?: string | null; secondaryColor?: string | null; accentColor?: string | null }) {
  const primaryRgb = hexToRgbChannels(colors.primaryColor);
  const chartBase = colors.primaryColor || "#16a34a";
  return {
    "--primary-text-light": chartColorOn(chartBase, LIGHT_TEXT_SURFACE, TEXT_CONTRAST),
    "--primary-text-dark": chartColorOn(chartBase, DARK_TEXT_SURFACE, TEXT_CONTRAST),
    "--chart-brand-light": chartColorOn(chartBase, LIGHT_SURFACE),
    "--chart-brand-dark": chartColorOn(chartBase, DARK_SURFACE),
    "--color-primary": colors.primaryColor || "#16a34a",
    "--color-primary-rgb": primaryRgb,
    // Text and icons placed on a primary fill (bg-primary): use text-[color:var(--on-primary)], never text-white.
    // Dark on a light business color, white on a dark one (decision of 2026-11-20; it replaced "always white" of
    // 2026-11-11, which read at 1.8:1 on a pale pink).
    "--on-primary": readableTextOn(primaryRgb),
    "--color-secondary": colors.secondaryColor || "#15803d",
    "--color-secondary-rgb": hexToRgbChannels(colors.secondaryColor || "#15803d"),
    "--color-accent": colors.accentColor || "#4ade80",
    "--color-accent-rgb": hexToRgbChannels(colors.accentColor || "#4ade80"),
  };
}
