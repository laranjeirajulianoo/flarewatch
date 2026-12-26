# ADR-0003: Build-Time Theme Presets + Runtime D1 Custom Themes

- **Status:** Accepted
- **Date:** 2026-12-25

## Context
Cloudflare Workers has no runtime filesystem access, yet FlareWatch needs curated built-in themes (`themes/*.json`), runtime theme imports via the Admin UI, and a way to keep private/local themes out of the public repository.

## Decision
- Compile `themes/*.json` at build time into gitignored `src/generated-themes.ts` via `scripts/build-themes.mjs`.
- Gitignore `themes/*.local.json` so personal themes stay strictly local and never ship in commits.
- Persist user-imported themes in D1 (`custom_themes` table) after strict schema/color validation (`src/theme.ts`), falling back safely to `instrument` on any corrupt input.
- Derive `--accent-fg` dynamically by relative luminance so every theme maintains WCAG AA button contrast.

## Consequences
- **Positive:** Zero runtime I/O for built-in themes, safe user customization without redeploys, and guaranteed legibility across light, dark, and custom palettes.
- **Trade-off:** Adding a new bundled preset requires running `pnpm run build:themes` (automated in all build/test scripts).
