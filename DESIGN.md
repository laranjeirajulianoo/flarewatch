# Visual Identity & Design System: FlareWatch

## Visual Thesis
- **Archetype:** High-Density Devtool with a Warm Minimal canvas (status page as an instrument panel).
- **IS:** calm, legible at a glance, themeable.
- **IS NOT:** neon dashboard, glassmorphism, gradient-heavy SaaS template.
- **Signature:** warm paper/charcoal canvas, one Riso-orange accent, forest-teal for focus/structure, tabular numerals and a 90-day uptime bar strip.

## Color Tokens (default theme "Instrument", 60/30/10)
| Token | Light | Dark | Usage |
| :-- | :-- | :-- | :-- |
| `--bg` | `#f5f3ee` | `#101211` | canvas (60%) |
| `--surface` | see `src/theme.ts` | see `src/theme.ts` | panels, inputs (30%) |
| `--accent` | `#c2410c` | `#f26430` | primary action (10%) |
| `--accent-fg` | `#ffffff` | `#111111` | text on accent, computed per theme by best contrast |
| `--teal` | `#14534b` | see `src/theme.ts` | focus ring, active nav |
| `--up/--down/--warn` | per theme | per theme | status semantics (always paired with text/icon, never color alone) |

Rules: every theme ships `bg/surface/text/text_secondary/accent/up/down` pairs that must pass WCAG AA (verified with `check_contrast.py`). `accent-fg` is derived, so custom/imported themes never produce unreadable buttons. Private/local themes (`themes/*.local.json`) are gitignored and never shipped as official presets.

## Typography
System UI stack (zero font requests, best LCP) + `ui-monospace` for tokens/URLs. `tabular-nums` on all metrics. Micro text >= 11px.

## Spacing, Radius, Motion
- 4px rhythm; radius `7px` controls, `--radius` (theme) panels, `999px` pills.
- Motion: 120-140ms color/border/transform only (no `transition: all`), disabled under `prefers-reduced-motion`.
- Focus: 2px `--teal` outline with offset on every interactive element (`:focus-visible`).
- Touch: 44x44 minimum on coarse pointers.

## Iconography
Single inline SVG family (stroke icons in `ICONS`), no emoji as UI icons, every icon-only control has `aria-label`/`title`.
