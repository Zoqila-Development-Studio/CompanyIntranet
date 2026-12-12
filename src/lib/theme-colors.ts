import { darlingPortalColors } from "./theme-presets";

// Colour inputs and exported email HTML need a concrete hex value, not a CSS variable.
export function getThemePrimaryHex(): string {
  if (typeof document === "undefined") return darlingPortalColors.primary;
  const value = getComputedStyle(document.documentElement).getPropertyValue(
    "--primary",
  );
  const parts = value.trim().split(/\s+/).map(parseFloat);
  if (parts.length !== 3 || parts.some(Number.isNaN))
    return darlingPortalColors.primary;
  const [h, saturation, lightness] = parts;
  const s = saturation / 100;
  const l = lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(255 * value)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

// Email clients do not inherit portal CSS; keep their export palette here.
export const emailColors = {
  foreground: "#333333",
  company: "#444444",
  contact: "#555555",
  title: "#666666",
  address: "#777777",
  muted: "#888888",
  disclaimer: "#999999",
  border: "#e0e0e0",
  onPrimary: "#ffffff",
};

const channels = (hex: string) => {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return match
    ? match.slice(1).map((value) => parseInt(value, 16) / 255)
    : null;
};
const luminance = (hex: string) => {
  const values = channels(hex);
  return values
    ? values
        .map((value) =>
          value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
        )
        .reduce(
          (sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index],
          0,
        )
    : null;
};
const hsl = (hex: string) => {
  const values = channels(hex);
  if (!values) return null;
  const [r, g, b] = values,
    high = Math.max(...values),
    low = Math.min(...values),
    delta = high - low;
  const lightness = (high + low) / 2;
  const saturation =
    delta === 0 ? 0 : delta / (1 - Math.abs(2 * lightness - 1));
  let hue =
    delta === 0
      ? 0
      : high === r
        ? ((g - b) / delta) % 6
        : high === g
          ? (b - r) / delta + 2
          : (r - g) / delta + 4;
  hue = (hue * 60 + 360) % 360;
  return `${hue} ${saturation * 100}% ${lightness * 100}%`;
};

// Choose the stronger WCAG relative-luminance contrast, including saturated colours.
export function getContrastColor(hex: string): string {
  const value = luminance(hex);
  if (value === null) return "#000000";
  return (value + 0.05) / 0.05 >= 1.05 / (value + 0.05) ? "#000000" : "#ffffff";
}

// Keep shadcn surfaces/labels in step with the existing saved palette. These are
// derived CSS values only; administrator/user preferences are never rewritten.
export function applyThemeSemantics(palette: {
  background?: string;
  foreground?: string;
  articleCardBg?: string;
  primary?: string;
  secondary?: string;
  accent?: string;
}) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (palette.background && channels(palette.background))
    root.classList.toggle(
      "dark",
      getContrastColor(palette.background) === "#ffffff",
    );
  const surface = palette.articleCardBg || palette.background;
  if (surface && hsl(surface)) {
    const requested = palette.foreground;
    const surfaceLight = luminance(surface)!;
    const textLight = requested ? luminance(requested) : null;
    const contrast =
      textLight === null
        ? 0
        : (Math.max(surfaceLight, textLight) + 0.05) /
          (Math.min(surfaceLight, textLight) + 0.05);
    const text =
      requested && contrast >= 4.5 ? requested : getContrastColor(surface);
    for (const name of ["card", "popover"]) {
      root.style.setProperty(`--${name}`, hsl(surface)!);
      root.style.setProperty(`--${name}-foreground`, hsl(text)!);
    }
  }
  for (const name of ["primary", "secondary", "accent"] as const) {
    const color = palette[name];
    if (color && channels(color))
      root.style.setProperty(
        `--${name}-foreground`,
        hsl(getContrastColor(color))!,
      );
  }
}
