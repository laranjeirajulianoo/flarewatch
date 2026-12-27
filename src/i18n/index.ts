import { en, type MessageKey, type Messages, type PartialMessages } from "./en.js";
import { es } from "./es.js";
import { ptBR } from "./pt-BR.js";

export type { MessageKey, Messages };

/**
 * Locale registry. Adding a language = one new dictionary module in this
 * folder (typed `satisfies PartialMessages`, so keys are checked against the
 * English contract and omissions are allowed) plus one entry here. Nothing
 * else needs to change: `Locale`, `resolveLocale` and `stringsFor` all
 * derive from this map, and missing keys fall back to English.
 */
export const localeRegistry = {
  en: { label: "English", messages: en },
  "pt-BR": { label: "Português (Brasil)", messages: ptBR },
  es: { label: "Español", messages: es },
} as const satisfies Record<string, { label: string; messages: PartialMessages }>;

/** Registered locale codes, derived from the registry keys. */
export type Locale = keyof typeof localeRegistry;

/** All registered locale codes, in registry order. */
export const LOCALES = Object.keys(localeRegistry) as Locale[];

const DEFAULT_LOCALE: Locale = "en";

/**
 * Resolve a raw LOCALE setting to a registered locale. Matching is
 * case-insensitive and treats "_" as "-": "pt_br"/"PT-BR" -> "pt-BR".
 * A bare language ("pt") or an unregistered region ("es-ES") falls back to
 * the registered locale for that language when exactly one exists.
 * Anything unknown resolves to English.
 */
export function resolveLocale(value?: string | null): Locale {
  const normalized = (value ?? "").trim().replaceAll("_", "-").toLowerCase();
  if (!normalized) return DEFAULT_LOCALE;
  const exact = LOCALES.find((code) => code.toLowerCase() === normalized);
  if (exact) return exact;
  const language = normalized.split("-")[0];
  const candidates = LOCALES.filter(
    (code) => code.toLowerCase() === language || code.toLowerCase().startsWith(`${language}-`),
  );
  return candidates.length === 1 ? candidates[0] : DEFAULT_LOCALE;
}

/**
 * Complete message dictionary for a locale: its own strings merged over
 * English, so any key the locale omits renders in English instead of blank.
 */
export function stringsFor(locale: Locale): Messages {
  return { ...en, ...localeRegistry[locale].messages };
}
