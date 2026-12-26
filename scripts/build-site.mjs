#!/usr/bin/env node
/**
 * Zero-dependency GitHub Pages sync script.
 * Keeps site/ in sync with the repository's single sources of truth:
 *   - themes/*.json        -> site/site-data.js (Live Preview theme presets)
 *   - README.md (Features) -> site/index.html (<!-- SYNC:FEATURES -->)
 *   - README.md (Docs)     -> site/index.html (<!-- SYNC:DOCS -->)
 *
 * Run locally via `pnpm run build:site` and automatically in `.github/workflows/pages.yml`.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const THEMES_DIR = path.join(ROOT, "themes");
const README_PATH = path.join(ROOT, "README.md");
const SITE_DIR = path.join(ROOT, "site");
const INDEX_HTML_PATH = path.join(SITE_DIR, "index.html");
const SITE_DATA_PATH = path.join(SITE_DIR, "site-data.js");

const REPO_URL = "https://github.com/laranjeirajulianoo/flarewatch";
const HEX_RE = /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})$/;
const RADIUS_RE = /^([0-9]|1[0-9]|20)px$/;
const ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/;
const REQUIRED_COLORS = [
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

function escapeHtml(str) {
  return str
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderInlineMarkdown(md) {
  // Escape raw HTML first, then convert inline `code` and **bold**.
  const escaped = escapeHtml(md.trim());
  return escaped
    .replace(/`([^`]+)`/g, '<code class="mono">$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}

function relativeLuminance(hex) {
  let clean = hex.replace("#", "");
  if (clean.length === 3) {
    clean = clean
      .split("")
      .map((c) => c + c)
      .join("");
  }
  const [r, g, b] = [0, 2, 4].map((i) => {
    const channel = Number.parseInt(clean.slice(i, i + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function pickContrastFg(bgHex) {
  const lum = relativeLuminance(bgHex);
  const contrastWhite = 1.05 / (lum + 0.05);
  const contrastDark = (lum + 0.05) / 0.056;
  return contrastWhite >= contrastDark ? "#ffffff" : "#111111";
}

function validateTokens(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out = {};
  for (const key of REQUIRED_COLORS) {
    const val = String(raw[key] ?? "").trim();
    if (!HEX_RE.test(val)) return null;
    out[key] = val.toLowerCase();
  }
  const radius = raw.radius === undefined ? "8px" : String(raw.radius).trim();
  if (!RADIUS_RE.test(radius)) return null;
  out.radius = radius;
  out.accent_fg =
    raw.accent_fg && HEX_RE.test(String(raw.accent_fg).trim())
      ? String(raw.accent_fg).trim().toLowerCase()
      : pickContrastFg(out.accent);
  return out;
}

function loadThemes() {
  if (!fs.existsSync(THEMES_DIR)) return [];
  const files = fs
    .readdirSync(THEMES_DIR)
    .filter((f) => f.endsWith(".json"))
    .sort((a, b) => (a === "instrument.json" ? -1 : b === "instrument.json" ? 1 : a.localeCompare(b)));

  const themes = [];
  for (const file of files) {
    try {
      const obj = JSON.parse(fs.readFileSync(path.join(THEMES_DIR, file), "utf-8"));
      const fallbackId = path.basename(file, ".json").toLowerCase().replace(/[^a-z0-9_-]/g, "-");
      const id = String(obj.id ?? fallbackId).trim().toLowerCase();
      if (!ID_RE.test(id)) continue;

      const dark = validateTokens(obj.dark ?? obj.light);
      if (!dark) continue;
      const light = obj.light ? validateTokens(obj.light) : null;
      const mode = obj.mode === "light" || obj.mode === "dark" || obj.mode === "adaptive" ? obj.mode : "adaptive";
      const swatches =
        Array.isArray(obj.swatches) && obj.swatches.length === 4 && obj.swatches.every((s) => HEX_RE.test(String(s)))
          ? obj.swatches.map((s) => String(s).toLowerCase())
          : [(light ?? dark).bg, dark.bg, dark.accent, dark.teal];

      themes.push({
        id,
        name: String(obj.name ?? id).trim().slice(0, 60),
        mode,
        swatches,
        ...(light ? { light } : {}),
        dark,
      });
    } catch (err) {
      console.warn(`[build-site] Skipping invalid theme themes/${file}: ${err.message}`);
    }
  }
  return themes;
}

function extractSection(markdown, heading) {
  const lines = markdown.split(/\r?\n/);
  const target = `## ${heading}`.toLowerCase();
  const start = lines.findIndex((line) => line.trim().toLowerCase() === target);
  if (start === -1) return "";
  const out = [];
  for (let i = start + 1; i < lines.length; i++) {
    if (/^##\s+/.test(lines[i])) break;
    out.push(lines[i]);
  }
  return out.join("\n").trim();
}

function parseFeatures(readme) {
  const section = extractSection(readme, "Features");
  const items = [];
  for (const line of section.split(/\r?\n/)) {
    const m = line.match(/^\s*-\s+\*\*([^*]+?)(?::)?\*\*:?\s*(.+)$/);
    if (!m) continue;
    items.push({
      title: m[1].replace(/:$/, "").trim(),
      description: m[2].trim(),
    });
  }
  return items;
}

function parseDocs(readme) {
  const section = extractSection(readme, "Documentation");
  const rows = [];
  for (const line of section.split(/\r?\n/)) {
    const m = line.match(/^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|\s*([^|]+?)\s*\|$/);
    if (!m) continue;
    const title = m[1].trim();
    const relPath = m[2].trim();
    const description = m[3].trim();
    const isDir = relPath.endsWith("/");
    const href = relPath.startsWith("http")
      ? relPath
      : `${REPO_URL}/${isDir ? "tree" : "blob"}/main/${relPath.replace(/\/$/, "")}`;
    rows.push({ title, relPath, href, description });
  }
  return rows;
}

function pickFeatureIcon(title) {
  const t = title.toLowerCase();
  if (t.includes("ssl") || t.includes("cert")) {
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>';
  }
  if (t.includes("admin ui") || t.includes("web admin")) {
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M13 8h4"/><path d="M13 12h4"/></svg>';
  }
  if (t.includes("auth") || t.includes("security")) {
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/></svg>';
  }
  if (t.includes("portable") || t.includes("free-tier")) {
    return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>';
  }
  return '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>';
}

function renderFeaturesHtml(features) {
  return features
    .map(
      (item) => `          <article class="feature-item">
            <div class="feature-head">
              <div class="feature-icon" aria-hidden="true">
                ${pickFeatureIcon(item.title)}
              </div>
              <h3>${renderInlineMarkdown(item.title)}</h3>
            </div>
            <p>${renderInlineMarkdown(item.description)}</p>
          </article>`,
    )
    .join("\n");
}

function renderDocsHtml(docs) {
  return docs
    .map(
      (row) => `          <a class="doc-row" href="${escapeHtml(row.href)}" target="_blank" rel="noopener noreferrer">
            <div>
              <span class="doc-title">${escapeHtml(row.title)} <span class="doc-path mono">${escapeHtml(row.relPath)}</span></span>
              <span class="doc-desc">${renderInlineMarkdown(row.description)}</span>
            </div>
            <span class="doc-arrow" aria-hidden="true">&#8599;</span>
          </a>`,
    )
    .join("\n");
}

function replaceBlock(html, name, replacement) {
  const re = new RegExp(`(<!-- SYNC:${name}:START -->)[\\s\\S]*?(<!-- SYNC:${name}:END -->)`);
  if (!re.test(html)) {
    throw new Error(`Missing marker <!-- SYNC:${name}:START --> in site/index.html`);
  }
  return html.replace(re, `$1\n${replacement}\n          $2`);
}

function replaceInline(html, name, value) {
  const re = new RegExp(`(<!-- SYNC:${name} -->)[\\s\\S]*?(<!-- /SYNC:${name} -->)`, "g");
  return html.replace(re, `$1${value}$2`);
}

const readme = fs.readFileSync(README_PATH, "utf-8");
const themes = loadThemes();
const features = parseFeatures(readme);
const docs = parseDocs(readme);

if (themes.length === 0) throw new Error("No valid themes loaded from themes/*.json");
if (features.length === 0) throw new Error("No features parsed from README.md");
if (docs.length === 0) throw new Error("No documentation rows parsed from README.md");

const siteDataJs = `// Auto-generated by scripts/build-site.mjs from themes/*.json. Do not edit manually.
window.__FLAREWATCH_THEMES__ = ${JSON.stringify(themes, null, 2)};
`;
fs.writeFileSync(SITE_DATA_PATH, siteDataJs, "utf-8");

let html = fs.readFileSync(INDEX_HTML_PATH, "utf-8");
if (html.includes("<!-- SYNC:FEATURES:START -->")) {
  html = replaceBlock(html, "FEATURES", renderFeaturesHtml(features));
}
if (html.includes("<!-- SYNC:DOCS:START -->")) {
  html = replaceBlock(html, "DOCS", renderDocsHtml(docs));
}
html = replaceInline(html, "THEME_COUNT", String(themes.length));
fs.writeFileSync(INDEX_HTML_PATH, html, "utf-8");

console.log(
  `[build-site] Synced ${themes.length} theme(s), ${features.length} feature(s), and ${docs.length} doc link(s).`,
);
