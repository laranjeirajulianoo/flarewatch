import { escapeHtml } from "../security.js";

const RAW_HTML_BRAND = Symbol("RawHtml");

export interface RawHtml {
  readonly [RAW_HTML_BRAND]: true;
  readonly value: string;
}

/**
 * Marks a trusted, already-sanitized HTML fragment so `html` will not double-escape it.
 * Never pass untrusted user input directly to `raw()`.
 */
export function raw(trustedHtml: string): RawHtml {
  return { [RAW_HTML_BRAND]: true, value: trustedHtml };
}

type HtmlInterpolation = string | number | boolean | null | undefined | RawHtml | readonly HtmlInterpolation[];

function serializeInterpolation(value: HtmlInterpolation): string {
  if (value === null || value === undefined || value === false) return "";
  if (value === true) return "";
  if (typeof value === "object") {
    if (Array.isArray(value)) {
      return value.map((item) => serializeInterpolation(item)).join("");
    }
    if (RAW_HTML_BRAND in value) {
      return value.value;
    }
  }
  return escapeHtml(String(value));
}

/**
 * Auto-escaping HTML tagged template literal.
 * Every interpolated value is HTML-escaped by default unless explicitly wrapped in `raw(...)`.
 */
export function html(strings: TemplateStringsArray, ...values: HtmlInterpolation[]): string {
  let out = "";
  for (let i = 0; i < strings.length; i++) {
    out += strings[i];
    if (i < values.length) {
      out += serializeInterpolation(values[i]);
    }
  }
  return out;
}
