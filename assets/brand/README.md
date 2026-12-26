# Toudai (灯台) Brand & Logo Kit

**Toudai** (*灯台*, Japanese for *lighthouse*) uses the **Instrument Panel** visual system defined in [DESIGN.md](../../DESIGN.md). The official lighthouse beacon mark in [`logo-mark.svg`](./logo-mark.svg) is an original geometric SVG built for Toudai's Instrument palette.

## Palette Tokens (Instrument Theme)

| Role | Light Canvas | Dark Canvas | Inside Dark Badge (`#171A18`) |
| :--- | :--- | :--- | :--- |
| Canvas | `#F5F3EE` (Warm Alabaster) | `#101211` (Obsidian-Pine) | `#171A18` |
| Signal Accent | `#C2410C` (Signal Copper) | `#F26430` (Signal Copper) | `#F26430` |
| Structural Teal | `#14534B` (Deep Petrol) | `#2A8C7E` / `#4EC5B5` | `#2A8C7E` or `#34A89A` |
| Neutral Ink | `#171614` | `#F2EFE9` | `#F2EFE9` |

> [!IMPORTANT]
> If the mark uses a dark rounded-square container (`#171A18`), use `#F26430` and `#2A8C7E`/`#34A89A` (or `#F2EFE9`) inside it rather than `var(--accent)` / `var(--teal)` so contrast stays crisp in Light Mode too.

## Recommended Workflow & Free Tools

1. **Reference study:** Browse monochrome geometric marks at [Logobook](https://www.logobook.com/) (*lighthouse*, *beacon*, *beam*, *tower*).
2. **Vector editor:** Import [`logo-grid-24.svg`](./logo-grid-24.svg) into **Penpot** (open-source web), **Figma** (free web), **Inkscape** (open-source desktop), or **Affinity** (free desktop).
3. **Craft checklist (before exporting):**
   - Works in **1 solid color** (black on white) without needing color to explain the shape.
   - Readable at **`16×16` px** (browser tab favicon), **`18×18` px** (footer), and **`28×28`–`30×30` px** (header).
   - Built from clean geometric shapes/boolean ops; no gradients, drop shadows, or embedded rasters.
4. **Optimize & sync:**
   - Clean the exported SVG with [SVGOMG](https://svgomg.net/).
   - Save it over `assets/brand/logo-mark.svg` (keep `viewBox="0 0 24 24"`).
   - Run:
     ```bash
     pnpm run logo:sync
     ```
   This automatically updates the inline header/footer SVGs and `data:image/svg+xml` favicon in both `src/ui/shared.ts` and `site/index.html`.
