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

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" fill="none">${compactInner}</svg>`;
const faviconHref = `data:image/svg+xml,${encodeURIComponent(faviconSvg)}`;

// 1. Update src/ui/shared.ts
const sharedSrc = readFileSync(SHARED_TS, "utf8");
const indentedInner = inner
  .split("\n")
  .map((line) => `  ${line.trim()}`)
  .join("\n");

let nextShared = sharedSrc.replace(
  /const LOGO_SVG = `<svg[\s\S]*?<\/svg>`;/,
  `const LOGO_SVG = \`<svg class="brand-logo" width="28" height="28" viewBox="${viewBox}" fill="none" aria-hidden="true">\n${indentedInner}\n</svg>\`;`,
);
nextShared = nextShared.replace(
  /export const LOGO_SVG_SM = `<svg[\s\S]*?<\/svg>`;/,
  `export const LOGO_SVG_SM = \`<svg width="18" height="18" viewBox="${viewBox}" fill="none" aria-hidden="true">\n${indentedInner}\n</svg>\`;`,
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
const siteIndentedInner = inner
  .split("\n")
  .map((line) => `          ${line.trim()}`)
  .join("\n");

let nextSite = siteSrc.replace(
  /(<link\s+rel="icon"\s+type="image\/svg\+xml"\s+href=")[^"]+(")/,
  `$1${faviconHref}$2`,
);
nextSite = nextSite.replace(
  /(<a class="brand"[^>]*>\s*)<svg[\s\S]*?<\/svg>/,
  `$1<svg width="30" height="30" viewBox="${viewBox}" fill="none" aria-hidden="true">\n${siteIndentedInner}\n        </svg>`,
);

if (nextSite === siteSrc) {
  console.log("[logo:sync] site/index.html already up to date.");
} else {
  writeFileSync(SITE_HTML, nextSite, "utf8");
  console.log("[logo:sync] Updated site/index.html");
}

// 3. Update site/app.js (interactive preview brand svg)
const appJsSrc = readFileSync(SITE_APP_JS, "utf8");
const appIndentedInner = inner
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
