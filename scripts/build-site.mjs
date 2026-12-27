#!/usr/bin/env node
/**
 * Zero-dependency GitHub Pages generator & sync script.
 * Keeps site/ in sync with the repository's single sources of truth:
 *   - themes/*.json        -> site/site-data.js (Live Preview theme presets)
 *   - README.md (Features) -> site/index.html (<!-- SYNC:FEATURES -->)
 *   - docs/*.md + docs/adr -> site/docs/<slug>/index.html + site/docs/index.html
 *   - Topic index cards    -> site/index.html (<!-- SYNC:DOC_TOPICS -->)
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
const SITE_DOCS_DIR = path.join(SITE_DIR, "docs");
const INDEX_HTML_PATH = path.join(SITE_DIR, "index.html");
const SITE_DATA_PATH = path.join(SITE_DIR, "site-data.js");

const REPO_URL = "https://github.com/laranjeirajulianoo/toudai";
const SITE_BASE_URL = "https://laranjeirajulianoo.github.io/toudai";
const ASSET_VER = "7";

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

const FAVICON_DATA_URI =
  "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%2024%2024%22%20fill%3D%22none%22%3E%3Crect%20x%3D%220.75%22%20y%3D%220.75%22%20width%3D%2222.5%22%20height%3D%2222.5%22%20rx%3D%225.5%22%20fill%3D%22%23171A18%22%20stroke%3D%22%232F3733%22%20stroke-width%3D%221%22%2F%3E%3Cpath%20d%3D%22M10.4%206.9L20.6%204.1V12.3L10.4%209.5Z%22%20fill%3D%22%23F26430%22%20fill-opacity%3D%220.22%22%2F%3E%3Cpath%20d%3D%22M10.4%207.5L20.6%205.6V10.8L10.4%208.9Z%22%20fill%3D%22%23F26430%22%20fill-opacity%3D%220.45%22%2F%3E%3Cpath%20d%3D%22M8.5%204.2L11.2%206.2H5.8L8.5%204.2Z%22%20fill%3D%22%23F2EFE9%22%2F%3E%3Crect%20x%3D%226.5%22%20y%3D%226.8%22%20width%3D%224%22%20height%3D%222.8%22%20rx%3D%220.6%22%20fill%3D%22%23F26430%22%2F%3E%3Crect%20x%3D%225.4%22%20y%3D%2210.2%22%20width%3D%226.2%22%20height%3D%221.2%22%20rx%3D%220.6%22%20fill%3D%22%23F2EFE9%22%2F%3E%3Cpath%20d%3D%22M6.4%2012H10.6L11.1%2014.6H5.9L6.4%2012Z%22%20fill%3D%22%23F2EFE9%22%2F%3E%3Cpath%20d%3D%22M5.7%2015.7H11.3L11.8%2018.4H5.2L5.7%2015.7Z%22%20fill%3D%22%23F2EFE9%22%2F%3E%3Crect%20x%3D%224%22%20y%3D%2219.3%22%20width%3D%2216%22%20height%3D%221.5%22%20rx%3D%220.75%22%20fill%3D%22%2334A89A%22%2F%3E%3C%2Fsvg%3E";

const BRAND_LOGO_SVG = `<svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect x="0.75" y="0.75" width="22.5" height="22.5" rx="5.5" fill="var(--surface-subtle, #171A18)" stroke="#2F3733" stroke-width="1"/>
          <path d="M10.4 6.9L20.6 4.1V12.3L10.4 9.5Z" fill="var(--accent, #F26430)" fill-opacity="0.22"/>
          <path d="M10.4 7.5L20.6 5.6V10.8L10.4 8.9Z" fill="var(--accent, #F26430)" fill-opacity="0.45"/>
          <path d="M8.5 4.2L11.2 6.2H5.8L8.5 4.2Z" fill="var(--text, #F2EFE9)"/>
          <rect x="6.5" y="6.8" width="4" height="2.8" rx="0.6" fill="var(--accent, #F26430)"/>
          <rect x="5.4" y="10.2" width="6.2" height="1.2" rx="0.6" fill="var(--text, #F2EFE9)"/>
          <path d="M6.4 12H10.6L11.1 14.6H5.9L6.4 12Z" fill="var(--text, #F2EFE9)"/>
          <path d="M5.7 15.7H11.3L11.8 18.4H5.2L5.7 15.7Z" fill="var(--text, #F2EFE9)"/>
          <rect x="4" y="19.3" width="16" height="1.5" rx="0.75" fill="var(--teal, #34A89A)"/>
        </svg>`;

const DOC_TOPICS = [
  {
    slug: "monitoring",
    title: "Monitoring & Metrics",
    kicker: "01 · Telemetry",
    source: "docs/USE_CASES.md",
    summary:
      "HTTP/HTTPS checks, per-monitor 24h/7d/30d metrics (P50/P95/P99 & MTTR), raw check logs, dead-man's switch heartbeat recipes, SSL alerts, and SVG badges.",
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  },
  {
    slug: "deploy",
    title: "Deployment Guide",
    kicker: "02 · Operations",
    source: "docs/DEPLOYMENT.md",
    summary:
      "Step-by-step setup for Cloudflare Workers + D1 Free Tier, standalone Node.js 22+ with systemd, hardened Docker Compose, reverse proxies, and env vars.",
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/></svg>',
  },
  {
    slug: "security",
    title: "Security & Auth",
    kicker: "03 · Hardening",
    source: "docs/SECURITY_AUTH.md",
    summary:
      "HMAC-SHA256 sessions, D1 brute-force rate limiting, Cloudflare Zero Trust RS256 SSO, SSRF filtering, AES-256-GCM header encryption, and public error sanitization.",
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/></svg>',
  },
  {
    slug: "theming",
    title: "Theming & Branding",
    kicker: "04 · Design System",
    source: "docs/THEMING.md",
    summary:
      "5 bundled presets, validated JSON custom themes with zero redeploys, automatic WCAG AA button contrast, theme-aware SVG charts, and logo/favicon uploads.",
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="10" r="1"/><circle cx="15" cy="10" r="1"/><circle cx="12" cy="15" r="1"/></svg>',
  },
  {
    slug: "architecture",
    title: "Architecture & ADRs",
    kicker: "05 · Internals",
    source: "docs/ARCHITECTURE.md",
    includeAdrs: true,
    summary:
      "Dual-runtime TypeScript core (Hono + D1 / node:sqlite), free-tier durability, covering indexes, bounded SQL percentiles, and Architecture Decision Records.",
    icon: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path d="M13 8h4"/><path d="M13 12h4"/></svg>',
  },
];

const SOURCE_TO_SLUG = new Map(DOC_TOPICS.map((t) => [t.source, t.slug]));

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function slugifyHeading(text) {
  return text
    .toLowerCase()
    .replace(/`[^`]*`/g, (m) => m.slice(1, -1))
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-") || "section";
}

function rewriteHref(rawHref, depthPrefix) {
  const href = rawHref.trim();
  if (href.startsWith("http://") || href.startsWith("https://") || href.startsWith("#")) {
    return { href, external: href.startsWith("http") };
  }
  const normalized = href.replace(/^\.\.\//, "").replace(/^\.\//, "");
  if (SOURCE_TO_SLUG.has(normalized)) {
    return { href: `${depthPrefix}docs/${SOURCE_TO_SLUG.get(normalized)}/`, external: false };
  }
  const cleanRel = normalized.replace(/\/$/, "");
  const isDir = href.endsWith("/");
  return {
    href: `${REPO_URL}/${isDir ? "tree" : "blob"}/main/${cleanRel}`,
    external: true,
  };
}

function renderInlineMarkdown(md, depthPrefix = "../../") {
  // Stash inline code spans first so bold/italic/links never mutate inside code.
  const codeSlots = [];
  const withCodeTokens = md.trim().replace(/`([^`]+)`/g, (_m, code) => {
    const idx = codeSlots.length;
    codeSlots.push(`<code class="mono">${escapeHtml(code)}</code>`);
    return `@@TOUDAICODE${idx}@@`;
  });

  // Stash markdown links [label](href)
  const linkSlots = [];
  const withLinkTokens = withCodeTokens.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_m, label, url) => {
    const idx = linkSlots.length;
    const resolved = rewriteHref(url, depthPrefix);
    const attrs = resolved.external ? ' target="_blank" rel="noopener noreferrer"' : "";
    const inner = escapeHtml(label)
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>");
    linkSlots.push(`<a href="${escapeHtml(resolved.href)}"${attrs}>${inner}</a>`);
    return `@@TOUDAILINK${idx}@@`;
  });

  let html = escapeHtml(withLinkTokens)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>");

  html = html.replace(/@@TOUDAILINK(\d+)@@/g, (_m, i) => linkSlots[Number(i)] || "");
  html = html.replace(/@@TOUDAICODE(\d+)@@/g, (_m, i) => codeSlots[Number(i)] || "");
  return html;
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
              <h3>${renderInlineMarkdown(item.title, "./")}</h3>
            </div>
            <p>${renderInlineMarkdown(item.description, "./")}</p>
          </article>`,
    )
    .join("\n");
}

function renderTopicCardsHtml(basePrefix) {
  return DOC_TOPICS.map(
    (topic) => `          <a class="topic-card" href="${basePrefix}docs/${topic.slug}/">
            <div class="topic-card-top">
              <span class="topic-kicker mono">${escapeHtml(topic.kicker)}</span>
              <span class="topic-icon" aria-hidden="true">${topic.icon}</span>
            </div>
            <h3>${escapeHtml(topic.title)}</h3>
            <p>${escapeHtml(topic.summary)}</p>
            <span class="topic-link">Read guide <span aria-hidden="true">→</span></span>
          </a>`,
  ).join("\n");
}

function renderCodeBlock(lang, lines) {
  const cleanLang = (lang || "text").trim().toLowerCase();
  const code = escapeHtml(lines.join("\n"));
  return `<div class="doc-code-block">
            <div class="doc-code-bar">
              <span class="mono">${escapeHtml(cleanLang)}</span>
              <button type="button" class="btn doc-copy-btn" data-copy-code>Copy</button>
            </div>
            <pre tabindex="0"><code class="mono">${code}</code></pre>
          </div>`;
}

function renderMarkdownToHtml(markdown, depthPrefix = "../../") {
  const lines = markdown.split(/\r?\n/);
  const blocks = [];
  const toc = [];
  const usedIds = new Map();
  let pageTitle = null;
  let i = 0;

  function uniqueSlug(raw) {
    const base = slugifyHeading(raw);
    const n = usedIds.get(base) || 0;
    usedIds.set(base, n + 1);
    return n === 0 ? base : `${base}-${n + 1}`;
  }

  function isTableRow(line) {
    return /^\s*\|.+\|\s*$/.test(line);
  }
  function isTableSep(line) {
    return /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(line);
  }
  function splitCells(line) {
    return line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
  }

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push('<hr class="doc-hr" />');
      i++;
      continue;
    }

    // Fenced code block
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || "text";
      const codeLines = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(renderCodeBlock(lang, codeLines));
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const rawText = hMatch[2].trim();
      if (level === 1 && !pageTitle) {
        pageTitle = rawText;
        i++;
        continue;
      }
      const id = uniqueSlug(rawText);
      if (level === 2 || level === 3) {
        toc.push({ level, id, text: rawText.replace(/`([^`]+)`/g, "$1") });
      }
      blocks.push(`<h${level} id="${id}">${renderInlineMarkdown(rawText, depthPrefix)}</h${level}>`);
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const qLines = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(`<blockquote class="doc-callout"><p>${renderInlineMarkdown(qLines.join(" "), depthPrefix)}</p></blockquote>`);
      continue;
    }

    // Table
    if (isTableRow(line) && i + 1 < lines.length && isTableSep(lines[i + 1])) {
      const headers = splitCells(line);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i])) {
        rows.push(splitCells(lines[i]));
        i++;
      }
      const thHtml = headers.map((h) => `<th>${renderInlineMarkdown(h, depthPrefix)}</th>`).join("");
      const trHtml = rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInlineMarkdown(c, depthPrefix)}</td>`).join("")}</tr>`)
        .join("");
      blocks.push(`<div class="md-table-wrap" tabindex="0"><table class="doc-table"><thead><tr>${thHtml}</tr></thead><tbody>${trHtml}</tbody></table></div>`);
      continue;
    }

    // Lists (unordered or ordered, supporting indented continuation & fenced code blocks)
    const isUl = /^\s*[-*]\s+/.test(line);
    const isOl = /^\s*\d+\.\s+/.test(line);
    if (isUl || isOl) {
      const tag = isOl ? "ol" : "ul";
      const itemRe = isOl ? /^\s*\d+\.\s+(.*)$/ : /^\s*[-*]\s+(.*)$/;
      const items = [];
      while (i < lines.length) {
        const cur = lines[i];
        const m = cur.match(itemRe);
        if (!m) break;
        const parts = [renderInlineMarkdown(m[1], depthPrefix)];
        i++;
        while (i < lines.length) {
          const next = lines[i];
          const nextTrim = next.trim();
          if (!nextTrim) {
            i++;
            break;
          }
          if (itemRe.test(next) || /^(#{1,4}\s+|```|>|---)/.test(nextTrim)) break;
          if (/^\s{2,}```/.test(next)) {
            const lang = nextTrim.slice(3).trim() || "bash";
            const codeLines = [];
            i++;
            while (i < lines.length && !lines[i].trim().startsWith("```")) {
              codeLines.push(lines[i].replace(/^\s{1,4}/, ""));
              i++;
            }
            if (i < lines.length) i++;
            parts.push(renderCodeBlock(lang, codeLines));
            continue;
          }
          if (/^\s{2,}[-*]\s+/.test(next)) {
            const subItems = [];
            while (i < lines.length && /^\s{2,}[-*]\s+/.test(lines[i])) {
              subItems.push(`<li>${renderInlineMarkdown(lines[i].replace(/^\s*[-*]\s+/, ""), depthPrefix)}</li>`);
              i++;
            }
            parts.push(`<ul>${subItems.join("")}</ul>`);
            continue;
          }
          if (/^\s{2,}/.test(next)) {
            parts.push(`<br />${renderInlineMarkdown(nextTrim, depthPrefix)}`);
            i++;
            continue;
          }
          break;
        }
        items.push(`<li>${parts.join("\n")}</li>`);
      }
      blocks.push(`<${tag} class="doc-list">${items.join("\n")}</${tag}>`);
      continue;
    }

    // Paragraph
    const pLines = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        /^(#{1,4}\s+|```|>|---|\*{3,})/.test(curTrim) ||
        /^\s*[-*]\s+/.test(cur) ||
        /^\s*\d+\.\s+/.test(cur) ||
        (isTableRow(cur) && i + 1 < lines.length && isTableSep(lines[i + 1]))
      ) {
        break;
      }
      pLines.push(curTrim);
      i++;
    }
    if (pLines.length) {
      blocks.push(`<p>${renderInlineMarkdown(pLines.join(" "), depthPrefix)}</p>`);
    }
  }

  return { pageTitle, html: blocks.join("\n\n"), toc };
}

function renderSidebarHtml(depthPrefix, activePage, editSource = null) {
  const isHome = activePage === "home";
  const isHub = activePage === "docs-hub";
  const homeHref = isHome ? "#top" : depthPrefix;
  const previewHref = isHome ? "#preview" : `${depthPrefix}#preview`;
  const deployHref = isHome ? "#deploy" : `${depthPrefix}#deploy`;
  const hubHref = `${depthPrefix}docs/`;

  const homeIcon =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5"/></svg>';
  const eyeIcon =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 8h20"/></svg>';
  const rocketIcon =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>';
  const bookIcon =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>';

  const topicItems = DOC_TOPICS.map((t) => {
    const active = activePage === t.slug;
    return `            <a class="doc-nav-item${active ? " active" : ""}" href="${depthPrefix}docs/${t.slug}/"${active ? ' aria-current="page"' : ""}><span class="doc-nav-ic" aria-hidden="true">${t.icon}</span><span>${escapeHtml(t.title)}</span></a>`;
  }).join("\n");

  const editLink = editSource
    ? `\n            <a href="${REPO_URL}/blob/main/${editSource}" target="_blank" rel="noopener noreferrer">Edit this page ↗</a>`
    : "";

  return `          <div class="sidebar-drawer-head">
            <span class="mono">Navigation</span>
            <button id="sidebar-close" class="btn-icon" type="button" aria-label="Close navigation menu">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
            </button>
          </div>
          <div class="side-group">
            <div class="doc-side-title mono">Overview</div>
            <nav class="doc-side-nav" aria-label="Overview navigation">
              <a class="doc-nav-item${isHome ? " active" : ""}" href="${homeHref}"${isHome ? ' aria-current="page"' : ""}><span class="doc-nav-ic" aria-hidden="true">${homeIcon}</span><span>Home</span></a>
              <a class="doc-nav-item" href="${previewHref}"><span class="doc-nav-ic" aria-hidden="true">${eyeIcon}</span><span>Live Preview</span></a>
              <a class="doc-nav-item" href="${deployHref}"><span class="doc-nav-ic" aria-hidden="true">${rocketIcon}</span><span>Quickstart Deploy</span></a>
            </nav>
          </div>
          <div class="side-group">
            <div class="doc-side-title mono">Guides</div>
            <nav class="doc-side-nav" aria-label="Documentation guides">
              <a class="doc-nav-item${isHub ? " active" : ""}" href="${hubHref}"${isHub ? ' aria-current="page"' : ""}><span class="doc-nav-ic" aria-hidden="true">${bookIcon}</span><span>All Guides</span></a>
${topicItems}
            </nav>
          </div>
          <div class="doc-side-foot">
            <a href="${REPO_URL}/blob/main/DESIGN.md" target="_blank" rel="noopener noreferrer">Design System ↗</a>${editLink}
            <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">GitHub Repository ↗</a>
          </div>`;
}

function renderSharedShell({ title, description, canonicalPath, depthPrefix, activePage, editSource, bodyHtml }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:url" content="${SITE_BASE_URL}${canonicalPath}" />
  <link rel="icon" type="image/svg+xml" href="${FAVICON_DATA_URI}" />
  <link rel="stylesheet" href="${depthPrefix}styles.css?v=${ASSET_VER}" />
  <script>
    (function () {
      var saved = localStorage.getItem("toudai_site_theme");
      var dark = saved ? saved === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches;
      document.documentElement.dataset.theme = dark ? "dark" : "light";
    })();
  </script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>

  <header class="site-header">
    <div class="shell-container header-inner">
      <div class="header-left">
        <button
          id="sidebar-toggle"
          class="btn-icon sidebar-toggle"
          type="button"
          aria-label="Toggle navigation menu"
          aria-controls="site-sidebar"
          aria-expanded="false"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/></svg>
        </button>
        <a class="brand" href="${depthPrefix}" title="Toudai home">
          ${BRAND_LOGO_SVG}
          <span>Toudai</span>
          <span class="brand-tag">Docs</span>
        </a>
      </div>

      <div class="header-actions">
        <button
          id="page-theme-toggle"
          class="btn-icon theme-btn"
          type="button"
          aria-label="Toggle site dark mode"
          title="Toggle light/dark mode"
        >
          <span class="ic-sun" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>
          </span>
          <span class="ic-moon" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>
          </span>
        </button>
        <a class="btn" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4"/><path d="M9 18c-4.51 2-5-2-7-2"/></svg>
          <span>GitHub</span>
        </a>
      </div>
    </div>
  </header>

  <div class="shell-container site-shell">
    <aside id="site-sidebar" class="site-sidebar" aria-label="Site navigation">
${renderSidebarHtml(depthPrefix, activePage, editSource)}
    </aside>
    <div id="sidebar-backdrop" class="sidebar-backdrop" hidden></div>

    <main id="main" class="shell-main">
      ${bodyHtml}
    </main>
  </div>

  <footer class="site-footer">
    <div class="shell-container footer-inner">
      <span>Toudai · Open-source under the MIT License</span>
      <div class="footer-links">
        <a href="${depthPrefix}">Home</a>
        <a href="${depthPrefix}docs/">Docs</a>
        <a href="${REPO_URL}" target="_blank" rel="noopener noreferrer">Repository</a>
        <a href="${REPO_URL}/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">Security</a>
      </div>
    </div>
  </footer>

  <script src="${depthPrefix}docs.js?v=${ASSET_VER}" defer></script>
</body>
</html>
`;
}

function buildDocsPages() {
  fs.mkdirSync(SITE_DOCS_DIR, { recursive: true });

  // 1. Docs Hub (/docs/)
  const hubBody = `<section class="doc-hub-section">
        <div class="doc-crumb">
          <a href="../">Home</a>
          <span aria-hidden="true">/</span>
          <span>Docs</span>
        </div>
        <div class="section-head">
          <div>
            <p class="section-kicker">Documentation</p>
            <h1 class="doc-hub-title">Guides by topic</h1>
            <p class="section-sub">
              Every page below is rendered directly from <code class="mono">docs/*.md</code> and <code class="mono">docs/adr/</code> in the repository.
            </p>
          </div>
        </div>
        <div class="topic-grid">
          ${renderTopicCardsHtml("../")}
        </div>
        <div class="doc-repo-links">
          <span class="mono">Repository references:</span>
          <a href="${REPO_URL}/blob/main/DESIGN.md" target="_blank" rel="noopener noreferrer">DESIGN.md</a>
          <a href="${REPO_URL}/blob/main/assets/brand/README.md" target="_blank" rel="noopener noreferrer">Brand &amp; Logo Kit</a>
          <a href="${REPO_URL}/blob/main/CONTRIBUTING.md" target="_blank" rel="noopener noreferrer">CONTRIBUTING.md</a>
          <a href="${REPO_URL}/blob/main/SECURITY.md" target="_blank" rel="noopener noreferrer">SECURITY.md</a>
        </div>
      </section>`;

  fs.writeFileSync(
    path.join(SITE_DOCS_DIR, "index.html"),
    renderSharedShell({
      title: "Documentation · Toudai",
      description: "Toudai topic guides for monitoring, Cloudflare/Docker/Node deployment, security, theming, and architecture.",
      canonicalPath: "/docs/",
      depthPrefix: "../",
      activePage: "docs-hub",
      editSource: null,
      bodyHtml: hubBody,
    }),
    "utf-8",
  );

  // 2. Individual Topic Pages (/docs/<slug>/)
  DOC_TOPICS.forEach((topic, idx) => {
    const srcPath = path.join(ROOT, topic.source);
    let md = fs.readFileSync(srcPath, "utf-8");

    if (topic.includeAdrs) {
      const adrDir = path.join(ROOT, "docs", "adr");
      if (fs.existsSync(adrDir)) {
        const adrFiles = fs
          .readdirSync(adrDir)
          .filter((f) => f.endsWith(".md"))
          .sort();
        const adrChunks = adrFiles.map((file) => {
          const raw = fs.readFileSync(path.join(adrDir, file), "utf-8").trim();
          // Demote ADR headings by 2 levels (# -> ###, ## -> ####) so they nest cleanly under ## 4. ADRs
          return raw
            .replace(/^##\s+/gm, "#### ")
            .replace(/^#\s+/gm, "### ");
        });
        md = `${md.trim()}\n\n${adrChunks.join("\n\n---\n\n")}\n`;
      }
    }

    const parsed = renderMarkdownToHtml(md, "../../");
    const h1Title = parsed.pageTitle || topic.title;
    const prev = idx > 0 ? DOC_TOPICS[idx - 1] : null;
    const next = idx < DOC_TOPICS.length - 1 ? DOC_TOPICS[idx + 1] : null;

    const tocHtml = parsed.toc.length
      ? parsed.toc
          .map(
            (item) =>
              `<a class="doc-toc-link${item.level === 3 ? " sub" : ""}" href="#${item.id}">${escapeHtml(item.text)}</a>`,
          )
          .join("\n")
      : "";

    const pagerHtml = `<nav class="doc-pager" aria-label="Adjacent guides">
      ${prev ? `<a class="doc-pager-link" href="../${prev.slug}/"><span class="doc-pager-dir">← Previous</span><strong>${escapeHtml(prev.title)}</strong></a>` : "<span></span>"}
      ${next ? `<a class="doc-pager-link next" href="../${next.slug}/"><span class="doc-pager-dir">Next →</span><strong>${escapeHtml(next.title)}</strong></a>` : "<span></span>"}
    </nav>`;

    const bodyHtml = `<div class="doc-grid">
      <article class="doc-article">
        <div class="doc-crumb">
          <a href="../../">Home</a>
          <span aria-hidden="true">/</span>
          <a href="../">Docs</a>
          <span aria-hidden="true">/</span>
          <span>${escapeHtml(topic.title)}</span>
        </div>
        <header class="doc-article-head">
          <p class="section-kicker mono">${escapeHtml(topic.kicker)}</p>
          <h1>${escapeHtml(h1Title)}</h1>
          <p class="doc-lead">${escapeHtml(topic.summary)}</p>
        </header>
        <div class="doc-prose">
          ${parsed.html}
        </div>
        ${pagerHtml}
      </article>

      <aside class="doc-toc" aria-label="On this page">
        <div class="doc-toc-title mono">On this page</div>
        <nav class="doc-toc-nav">
          ${tocHtml}
        </nav>
      </aside>
    </div>`;

    const outDir = path.join(SITE_DOCS_DIR, topic.slug);
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(
      path.join(outDir, "index.html"),
      renderSharedShell({
        title: `${topic.title} · Toudai Docs`,
        description: topic.summary,
        canonicalPath: `/docs/${topic.slug}/`,
        depthPrefix: "../../",
        activePage: topic.slug,
        editSource: topic.source,
        bodyHtml,
      }),
      "utf-8",
    );
  });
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

if (themes.length === 0) throw new Error("No valid themes loaded from themes/*.json");
if (features.length === 0) throw new Error("No features parsed from README.md");

const siteDataJs = `// Auto-generated by scripts/build-site.mjs from themes/*.json. Do not edit manually.
window.__TOUDAI_THEMES__ = ${JSON.stringify(themes, null, 2)};
`;
fs.writeFileSync(SITE_DATA_PATH, siteDataJs, "utf-8");

buildDocsPages();

let html = fs.readFileSync(INDEX_HTML_PATH, "utf-8");
if (html.includes("<!-- SYNC:SIDEBAR:START -->")) {
  html = replaceBlock(html, "SIDEBAR", renderSidebarHtml("./", "home", null));
}
if (html.includes("<!-- SYNC:FEATURES:START -->")) {
  html = replaceBlock(html, "FEATURES", renderFeaturesHtml(features));
}
if (html.includes("<!-- SYNC:DOC_TOPICS:START -->")) {
  html = replaceBlock(html, "DOC_TOPICS", renderTopicCardsHtml("./"));
}
html = replaceInline(html, "THEME_COUNT", String(themes.length));
fs.writeFileSync(INDEX_HTML_PATH, html, "utf-8");

console.log(
  `[build-site] Synced ${themes.length} theme(s), ${features.length} feature(s), and generated ${DOC_TOPICS.length + 1} docs page(s).`,
);
