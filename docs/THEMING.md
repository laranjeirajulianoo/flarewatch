# Toudai Theming Guide

Toudai ships with **5 built-in themes** and a **safe JSON custom theme engine** designed for solo developers and companies that want a branded status page without touching CSS or redeploying.

---

## 1. Built-in Presets

Select any preset in **Admin → Settings → Appearance** (stored in Cloudflare D1, applied immediately to `/` and `/admin`):

| Preset ID | Mode | Style |
| :--- | :--- | :--- |
| `instrument` | Adaptive (Light + Dark) | Default Swiss telemetry look: Warm Alabaster / Obsidian-Pine + Signal Copper & Petrol Teal |
| `corporate` | Adaptive (Light + Dark) | Clean B2B white & slate + royal blue brand accent |
| `tokyo-night` | Dark | Midnight indigo (`#1a1b26`) with cyan & amber |
| `dracula` | Dark | Classic Dracula graphite (`#282a36`) |
| `catppuccin` | Dark | Catppuccin Mocha (`#1e1e2e`) pastel-on-dark |

---

## 2. Creating a Custom Brand Theme (Companies & White-Label)

For security, Toudai **never executes arbitrary raw CSS**. Instead, custom themes use a strictly validated JSON token file (max 8 KB, strict `#RRGGBB` hex colors, `radius` between `0px` and `20px`).

Start by copying [`templates/custom-theme.template.json`](../templates/custom-theme.template.json):

```json
{
  "name": "Acme Corp",
  "mode": "adaptive",
  "light": {
    "bg": "#f8fafc",
    "surface": "#ffffff",
    "surface_subtle": "#f1f5f9",
    "border": "#e2e8f0",
    "text": "#0f172a",
    "text_secondary": "#475569",
    "accent": "#2563eb",
    "teal": "#0284c7",
    "up": "#16a34a",
    "down": "#dc2626",
    "warn": "#d97706",
    "radius": "8px"
  },
  "dark": {
    "bg": "#0b1120",
    "surface": "#0f172a",
    "surface_subtle": "#1e293b",
    "border": "#263248",
    "text": "#f8fafc",
    "text_secondary": "#94a3b8",
    "accent": "#3b82f6",
    "teal": "#38bdf8",
    "up": "#22c55e",
    "down": "#f87171",
    "warn": "#fbbf24",
    "radius": "8px"
  }
}
```

### Modes
- `"adaptive"`: Uses `light` in Light Mode and `dark` in Dark Mode (recommended for public company status pages).
- `"dark"`: Forces the `dark` palette regardless of OS preference (you only need to provide the `dark` block).
- `"light"`: Forces the `light` palette regardless of OS preference (you only need to provide the `light` block).

### Token Reference

| Token | Role in the UI | Design Rule |
| :--- | :--- | :--- |
| `bg` | Page canvas background | Keep low-saturation so status colors stand out |
| `surface` | Cards, panels, sidebar, drawer | Slightly brighter than `bg` in both light and dark modes |
| `surface_subtle` | Hover rows, segmented tabs, empty uptime bars | Subtle step away from `surface` |
| `border` | 1px hairlines between rows and sections | Low-contrast structural divider |
| `text` | Primary headings, monitor names, numbers | Maintain **>= 4.5:1** WCAG AA contrast against `surface` |
| `text_secondary` | Metadata, timestamps, secondary labels | Maintain **>= 4.5:1** contrast against `surface` |
| `accent` | Primary CTA button (`+ New monitor`, `Save`), logo pulse | Your brand's primary color |
| `teal` | Active nav item, input focus ring, latency sparkline, heartbeat pill | Your brand's secondary technical accent |
| `up` | Operational dot, uptime bars, resolved badge | Keep clearly green (never reuse your brand color if it's red/amber) |
| `down` | Outage dot, failed bars, error messages | Keep clearly red/crimson |
| `warn` | SSL expiring soon (`<= 14d`), paused monitor | Keep clearly amber/ochre |
| `radius` | Corner rounding (`0px` to `20px`) | `4px–6px` for sharp/brutalist, `8px–10px` for modern SaaS |

---

## 3. Two Ways to Add Your Custom Theme

### Option A: Drop a `.json` file into `themes/` (Git / Self-Deploy)
1. Copy `templates/custom-theme.template.json` to `themes/your-brand.json`.
2. Edit the `id`, `name`, and hex color tokens.
3. Run `pnpm run deploy` (which automatically runs `pnpm run build:themes`).
4. Your theme appears as a selectable preset in **Admin → Appearance**.

> **Fail-safe guarantee:** If a file in `themes/` has malformed JSON or an invalid color, `build-themes.mjs` logs a warning and skips only that file: it never breaks the build or the UI.

### Option B: Import `.json` directly in `/admin` (Zero Redeploy)
1. Open **`/admin` → Appearance**.
2. Click **`+ Import .json`** (upload a `.json` file) or **Paste JSON** → **Save to theme library**.
3. The server strictly validates every hex token (`#RGB` / `#RRGGBB`) and `radius` (`0px–20px`) before saving to D1 (`custom_themes`).
4. Select your imported theme and click **Apply theme**. If a stored theme is ever deleted or corrupted, Toudai automatically falls back to `Instrument` without crashing.

---

## 4. Dynamic Contrast & Telemetry Charts

- **Automatic button contrast (`--accent-fg`):** Toudai computes relative luminance for your `accent` color and chooses `#ffffff` or `#111111` automatically so primary CTAs always pass WCAG AA.
- **Theme-aware SVG charts:** Both the public sparklines and the `/admin` detailed latency charts (`P95` dashed line, failure markers, availability buckets) read `var(--teal)`, `var(--teal-soft)`, `var(--accent)`, `var(--border)`, `var(--up)`, and `var(--down)` directly — zero hardcoded colors.
- **Brand & Logo:** Under **Admin → Appearance**, customize the status page title, paste a logo URL, or upload a PNG/WebP/JPEG image (auto-compressed client-side to `128×128` WebP and served as both header mark and site favicon).

