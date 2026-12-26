import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const SOURCE_PATH = resolve(ROOT, "assets", "brand", "logo-mark.svg");
const SHARED_TS = resolve(ROOT, "src", "ui", "shared.ts");
const SITE_HTML = resolve(ROOT, "site", "index.html");
const SITE_APP_JS = resolve(ROOT, "site", "app.js");

const raw = readFileSync(SOURCE_PATH, "utf8").trim();

if (!raw.startsWith("<svg") || !raw.endsWith("</svg>")) {
  throw new Error("assets/brand/logo-mark.svg must be a single <svg>...</svg> element.");
}
if (/<\s*script|\bon[a-z]+\s*=|javascript:/i.test(raw)) {
  throw new Error("assets/brand/logo-mark.svg contains disallowed script or event attributes.");
}

const viewBoxMatch = raw.match(/viewBox="([^"]+)"/);
if (!viewBoxMatch) {
  throw new Error("assets/brand/logo-mark.svg must include a viewBox attribute.");
}
const viewBox = viewBoxMatch[1];

const innerMatch = raw.match(/^<svg[^>]*>([\s\S]*)<\/svg>$/);
if (!innerMatch) {
  throw new Error("Could not extract inner SVG markup from assets/brand/logo-mark.svg.");
}
const inner = innerMatch[1].trim();
const compactInner = inner.replace(/>\s+</g, "><").replace(/\s+/g, " ").trim();

// Standalone favicon keeps static high-contrast hex colors (browser tabs cannot read page CSS vars).
const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none">${compactInner}</svg>`;
const faviconHref = `data:image/svg+xml,${encodeURIComponent(faviconSvg)}`;

// Inline app/site SVGs map brand hexes to theme CSS custom properties with safe fallbacks.
function toThemedInner(markup, prefix = "") {
  const v = (name, fallback) => `var(--${prefix}${name}, ${fallback})`;
  return markup
    .replaceAll("#171A18", v("surface-subtle", "#171A18"))
    .replaceAll("#303733", v(prefix ? "border" : "border-strong", "#303733"))
    .replaceAll("#F26430", v("accent", "#F26430"))
    .replaceAll("#34A89A", v("teal", "#34A89A"))
    .replaceAll("#F2EFE9", v("text", "#F2EFE9"));
}

const themedInner = toThemedInner(inner);
const previewThemedInner = toThemedInner(inner, "pv-");

// 1. Update src/ui/shared.ts
const sharedSrc = readFileSync(SHARED_TS, "utf8");
const indentedInner = themedInner
  .split("\n")
  .map((line) => `  ${line.trim()}`)
  .join("\n");

let nextShared = sharedSrc.replace(
  /const LOGO_SVG = `<svg[\s\S]*?<\/svg>`;/,
  `const LOGO_SVG = \`<svg class="brand-logo" width="22" height="22" viewBox="${viewBox}" fill="none" aria-hidden="true">\n${indentedInner}\n</svg>\`;`,
);
nextShared = nextShared.replace(
  /export const LOGO_SVG_SM = `<svg[\s\S]*?<\/svg>`;/,
  `export const LOGO_SVG_SM = \`<svg width="14" height="14" viewBox="${viewBox}" fill="none" aria-hidden="true">\n${indentedInner}\n</svg>\`;`,
);
nextShared = nextShared.replace(
  /const FAVICON_DATA =\s*"data:image\/svg\+xml," \+\s*encodeURIComponent\(\s*'[^']*',\s*\);/,
  `const FAVICON_DATA =\n  "data:image/svg+xml," +\n  encodeURIComponent(\n    '${faviconSvg}',\n  );`,
);

if (nextShared === sharedSrc) {
  console.log("[logo:sync] src/ui/shared.ts already up to date.");
} else {
  writeFileSync(SHARED_TS, nextShared, "utf8");
  console.log("[logo:sync] Updated src/ui/shared.ts");
}

// 2. Update site/index.html (favicon + header brand svg)
const siteSrc = readFileSync(SITE_HTML, "utf8");
const siteIndentedInner = themedInner
  .split("\n")
  .map((line) => `          ${line.trim()}`)
  .join("\n");

let nextSite = siteSrc.replace(
  /(<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href=")[^"]+(")/,
  `$1${faviconHref}$2`,
);
nextSite = nextSite.replace(
  /(<a class="brand"[^>]*>\s*)<svg[\s\S]*?<\/svg>/,
  `$1<svg width="24" height="24" viewBox="${viewBox}" fill="none" aria-hidden="true">\n${siteIndentedInner}\n        </svg>`,
);

if (nextSite === siteSrc) {
  console.log("[logo:sync] site/index.html already up to date.");
} else {
  writeFileSync(SITE_HTML, nextSite, "utf8");
  console.log("[logo:sync] Updated site/index.html");
}

// 3. Update site/app.js interactive theme preview brand svg
const appJsSrc = readFileSync(SITE_APP_JS, "utf8");
const appIndentedInner = previewThemedInner
  .split("\n")
  .map((line) => `            ${line.trim()}`)
  .join("\n");

const nextAppJs = appJsSrc.replace(
  /(<span class="pv-brand">\s*)<svg[\s\S]*?<\/svg>/,
  `$1<svg width="24" height="24" viewBox="${viewBox}" fill="none" aria-hidden="true">\n${appIndentedInner}\n          </svg>`,
);

if (nextAppJs === appJsSrc) {
  console.log("[logo:sync] site/app.js already up to date.");
} else {
  writeFileSync(SITE_APP_JS, nextAppJs, "utf8");
  console.log("[logo:sync] Updated site/app.js");
}
