/**
 * FlareWatch Theme Engine (Fail-Safe)
 * - Loads bundled themes from themes/*.json via src/generated-themes.ts
 * - Supports multiple imported D1 custom themes (custom_themes table)
 * - Strictly validates every color token (#RGB/#RRGGBB) & radius (0-20px)
 * - Always falls back safely to Instrument if any theme is corrupt or missing
 */

import { GENERATED_THEMES } from "./generated-themes.js";
import type { ThemePreset, ThemeTokens } from "./types.js";

const FALLBACK_INSTRUMENT: ThemePreset = {
  id: "instrument",
  name: "Instrument",
  description: "Warm Alabaster & Obsidian-Pine with Signal Copper",
  mode: "adaptive",
  swatches: ["#f5f3ee", "#101211", "#c2410c", "#14534b"],
  light: {
    bg: "#f5f3ee",
    surface: "#fdfcfa",
    surface_subtle: "#ece8df",
    border: "#ddd7ca",
    text: "#171614",
    text_secondary: "#57534b",
    accent: "#c2410c",
    teal: "#14534b",
    up: "#15803d",
    down: "#c82829",
    warn: "#b45309",
    radius: "9px",
  },
  dark: {
    bg: "#101211",
    surface: "#171a18",
    surface_subtle: "#1f2421",
    border: "#2a302c",
    text: "#f2efe9",
    text_secondary: "#a6a298",
    accent: "#f26430",
    teal: "#2a8c7e",
    up: "#34d399",
    down: "#f87171",
    warn: "#fbbf24",
    radius: "9px",
  },
};

export const THEME_PRESETS: Record<string, ThemePreset> = {
  instrument: FALLBACK_INSTRUMENT,
  ...GENERATED_THEMES,
};

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const RADIUS_RE = /^([0-9]|1[0-9]|20)px$/;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;

const REQUIRED_COLOR_KEYS: ReadonlyArray<keyof Omit<ThemeTokens, "radius">> = [
  "bg",
  "surface",
  "surface_subtle",
  "border",
  "text",
  "text_secondary",
  "accent",
  "teal",
  "up",
  "down",
  "warn",
];

export interface ValidatedCustomTheme {
  id?: string;
  name: string;
  mode: "adaptive" | "dark" | "light";
  swatches: [string, string, string, string];
  light?: ThemeTokens;
  dark: ThemeTokens;
}

function validateTokenBlock(
  raw: unknown,
  label: string,
): { ok: true; tokens: ThemeTokens } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: `'${label}' must be a JSON object.` };
  }
  const obj = raw as Record<string, unknown>;
  const out: Partial<ThemeTokens> = {};
  for (const key of REQUIRED_COLOR_KEYS) {
    const val = String(obj[key] ?? "").trim();
    if (!HEX_COLOR_RE.test(val)) {
      return { ok: false, error: `'${label}.${key}' must be a valid hex color (e.g. #1a1b26).` };
    }
    out[key] = val.toLowerCase();
  }
  if (obj.radius !== undefined) {
    const r = String(obj.radius).trim();
    if (!RADIUS_RE.test(r)) {
      return { ok: false, error: `'${label}.radius' must be between 0px and 20px (e.g. 8px).` };
    }
    out.radius = r;
  } else {
    out.radius = "8px";
  }
  return { ok: true, tokens: out as ThemeTokens };
}

export function slugifyThemeId(raw: string): string {
  const slug = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return ID_RE.test(slug) ? slug : `custom-${Date.now().toString(36)}`;
}

/**
 * Strictly validates a custom theme JSON string.
 * Accepts either { id?, name?, mode, light?, dark } or a flat single-mode token object.
 */
export function validateCustomThemeJson(
  rawJson: string,
): { ok: true; theme: ValidatedCustomTheme } | { ok: false; error: string } {
  if (rawJson.length > 8192) {
    return { ok: false, error: "Custom theme JSON exceeds 8KB limit." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: "Custom theme is not valid JSON." };
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return { ok: false, error: "Custom theme root must be a JSON object." };
  }
  const obj = parsed as Record<string, unknown>;
  const name = typeof obj.name === "string" && obj.name.trim() ? obj.name.trim().slice(0, 60) : "Custom Theme";
  const id = typeof obj.id === "string" && ID_RE.test(obj.id.trim().toLowerCase()) ? obj.id.trim().toLowerCase() : undefined;

  if ("bg" in obj && !("dark" in obj) && !("light" in obj)) {
    const single = validateTokenBlock(obj, "tokens");
    if (!single.ok) return single;
    const mode = obj.mode === "light" ? "light" : "dark";
    return {
      ok: true,
      theme: {
        id,
        name,
        mode,
        swatches: [single.tokens.bg, single.tokens.surface, single.tokens.accent, single.tokens.teal],
        light: mode === "light" ? single.tokens : undefined,
        dark: single.tokens,
      },
    };
  }

  const mode = obj.mode === "light" || obj.mode === "dark" || obj.mode === "adaptive" ? obj.mode : "adaptive";
  const darkCheck = validateTokenBlock(obj.dark ?? obj.light, "dark");
  if (!darkCheck.ok) return darkCheck;

  let lightTokens: ThemeTokens | undefined;
  if (obj.light) {
    const lightCheck = validateTokenBlock(obj.light, "light");
    if (!lightCheck.ok) return lightCheck;
    lightTokens = lightCheck.tokens;
  }

  const swatches: [string, string, string, string] =
    Array.isArray(obj.swatches) && obj.swatches.length === 4 && obj.swatches.every((s) => HEX_COLOR_RE.test(String(s)))
      ? [
          String(obj.swatches[0]).toLowerCase(),
          String(obj.swatches[1]).toLowerCase(),
          String(obj.swatches[2]).toLowerCase(),
          String(obj.swatches[3]).toLowerCase(),
        ]
      : [(lightTokens ?? darkCheck.tokens).bg, darkCheck.tokens.bg, darkCheck.tokens.accent, darkCheck.tokens.teal];

  return {
    ok: true,
    theme: { id, name, mode, swatches, light: lightTokens, dark: darkCheck.tokens },
  };
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function luminance(hex: string): number {
  const full = hex.replace("#", "").length === 3 ? hex.replace("#", "").split("").map((c) => c + c).join("") : hex.replace("#", "");
  const ch = [0, 2, 4].map((i) => {
    const v = parseInt(full.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (ch[0] ?? 0) + 0.7152 * (ch[1] ?? 0) + 0.0722 * (ch[2] ?? 0);
}

/** Picks white or near-black text, whichever has more contrast on the accent. */
function readableOn(hex: string): string {
  const l = luminance(hex);
  const white = 1.05 / (l + 0.05);
  const dark = (l + 0.05) / (luminance("#111111") + 0.05);
  return white >= dark ? "#ffffff" : "#111111";
}

function tokensToCssVars(t: ThemeTokens): string {
  return [
    `--bg:${t.bg};`,
    `--surface:${t.surface};`,
    `--surface-subtle:${t.surface_subtle};`,
    `--border:${t.border};`,
    `--border-strong:${t.border};`,
    `--text:${t.text};`,
    `--text-secondary:${t.text_secondary};`,
    `--text-muted:${t.text_secondary};`,
    `--accent:${t.accent};`,
    `--accent-fg:${readableOn(t.accent)};`,
    `--accent-soft:${hexToRgba(t.accent, 0.14)};`,
    `--teal:${t.teal};`,
    `--teal-soft:${hexToRgba(t.teal, 0.15)};`,
    `--up:${t.up};`,
    `--up-bg:${hexToRgba(t.up, 0.13)};`,
    `--down:${t.down};`,
    `--down-bg:${hexToRgba(t.down, 0.14)};`,
    `--warn:${t.warn};`,
    `--warn-bg:${hexToRgba(t.warn, 0.14)};`,
    `--radius:${t.radius || "8px"};`,
  ].join("");
}

function renderPresetToCss(th: Pick<ValidatedCustomTheme, "mode" | "light" | "dark">): {
  css: string;
  forcedMode: "light" | "dark" | null;
} {
  if (th.mode === "dark") {
    const vars = tokensToCssVars(th.dark);
    return { css: `:root,[data-theme="dark"],[data-theme="light"]{${vars}}`, forcedMode: "dark" };
  }
  if (th.mode === "light" && th.light) {
    const vars = tokensToCssVars(th.light);
    return { css: `:root,[data-theme="light"],[data-theme="dark"]{${vars}}`, forcedMode: "light" };
  }
  const lightVars = tokensToCssVars(th.light ?? th.dark);
  const darkVars = tokensToCssVars(th.dark);
  return { css: `:root{${lightVars}}[data-theme="dark"]{${darkVars}}`, forcedMode: null };
}

/**
 * Fail-safe resolver: never throws, always falls back to FALLBACK_INSTRUMENT
 * if a preset ID is missing or a saved JSON theme is corrupt.
 */
export function buildThemeOverrideCss(presetId: string | null, customJson: string | null): {
  css: string;
  forcedMode: "light" | "dark" | null;
  fellBack: boolean;
} {
  if (customJson) {
    const validated = validateCustomThemeJson(customJson);
    if (validated.ok) {
      return { ...renderPresetToCss(validated.theme), fellBack: false };
    }
    return { ...renderPresetToCss(FALLBACK_INSTRUMENT), fellBack: true };
  }

  const key = presetId || "instrument";
  const preset = THEME_PRESETS[key];
  if (!preset) {
    return { ...renderPresetToCss(FALLBACK_INSTRUMENT), fellBack: true };
  }
  return { ...renderPresetToCss(preset), fellBack: false };
}
