import { escapeHtml } from "../security.js";

const LOGO_SVG = `<svg class="brand-logo" width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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

export const LOGO_SVG_SM = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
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

export function renderBrandMark(logoUrl: string | null | undefined, alt: string): string {
  if (!logoUrl) return LOGO_SVG;
  return `<img class="custom-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(alt)}" onerror="this.style.display='none'" />`;
}

const FAVICON_DATA =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none"><rect x="0.75" y="0.75" width="22.5" height="22.5" rx="5.5" fill="#171A18" stroke="#2F3733" stroke-width="1"/><path d="M10.4 6.9L20.6 4.1V12.3L10.4 9.5Z" fill="#F26430" fill-opacity="0.22"/><path d="M10.4 7.5L20.6 5.6V10.8L10.4 8.9Z" fill="#F26430" fill-opacity="0.45"/><path d="M8.5 4.2L11.2 6.2H5.8L8.5 4.2Z" fill="#F2EFE9"/><rect x="6.5" y="6.8" width="4" height="2.8" rx="0.6" fill="#F26430"/><rect x="5.4" y="10.2" width="6.2" height="1.2" rx="0.6" fill="#F2EFE9"/><path d="M6.4 12H10.6L11.1 14.6H5.9L6.4 12Z" fill="#F2EFE9"/><path d="M5.7 15.7H11.3L11.8 18.4H5.2L5.7 15.7Z" fill="#F2EFE9"/><rect x="4" y="19.3" width="16" height="1.5" rx="0.75" fill="#34A89A"/></svg>',
  );

export function renderFaviconLink(logoUrl?: string | null): string {
  if (logoUrl) return `<link rel="icon" href="${escapeHtml(logoUrl)}" />`;
  return `<link rel="icon" type="image/svg+xml" href="${FAVICON_DATA}" />`;
}

export const ICONS = {
  sun: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32l1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  moon: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  sliders: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/></svg>`,
  palette: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="13.5" cy="6.5" r=".5" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".5" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".5" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".5" fill="currentColor"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z"/></svg>`,
  activity: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>`,
  alert: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
  bell: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
  plus: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>`,
  refresh: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg>`,
  external: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/></svg>`,
  logout: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/></svg>`,
  close: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>`,
  globe: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/></svg>`,
  heartPulse: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/><path d="M3.22 12H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27"/></svg>`,
  shield: `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10"/></svg>`,
  chart: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
  arrowLeft: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>`,
};


export const THEME_SCRIPT = `
(function(){
  const saved = localStorage.getItem('toudai_theme');
  const dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
})();
function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('toudai_theme', next);
}
`;

export interface ThemeStylePayload {
  css: string;
  forcedMode: "light" | "dark" | null;
}

