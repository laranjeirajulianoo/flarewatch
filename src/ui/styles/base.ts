export const BASE_CSS = `
:root {
  /* Warm Instrument Paper (Light) */
  --bg: #f5f3ee;
  --surface: #fdfcfa;
  --surface-subtle: #ece8df;
  --border: #ddd7ca;
  --border-strong: #c4bba9;
  --text: #171614;
  --text-secondary: #57534b;
  --text-muted: #7e786c;

  /* Signature Palette: Signal Copper + Deep Petrol Teal */
  --accent: #c2410c;
  --accent-fg: #ffffff;
  --accent-soft: rgba(217, 78, 31, 0.11);
  --teal: #14534b;
  --teal-soft: rgba(20, 83, 75, 0.11);
  --brand-bg: #171a18;
  --brand-ring: #2d3330;

  /* Semantic States */
  --up: #116932;
  --up-bg: rgba(17, 105, 50, 0.11);
  --down: #b42324;
  --down-bg: rgba(180, 35, 36, 0.11);
  --warn: #9a4207;
  --warn-bg: rgba(154, 66, 7, 0.12);
  --pending: #7e786c;
  --radius: 9px;
}
[data-theme="dark"] {
  /* Obsidian Instrument (Dark) */
  --bg: #101211;
  --surface: #171a18;
  --surface-subtle: #1f2421;
  --border: #2a302c;
  --border-strong: #3b443e;
  --text: #f2efe9;
  --text-secondary: #a6a298;
  --text-muted: #76736a;

  /* Signature Palette (Dark) */
  --accent: #f26430;
  --accent-fg: #111111;
  --accent-soft: rgba(242, 100, 48, 0.15);
  --teal: #38a898;
  --teal-soft: rgba(56, 168, 152, 0.16);
  --brand-bg: #1f2421;
  --brand-ring: #38413b;

  /* Semantic States (Dark) */
  --up: #34d399;
  --up-bg: rgba(52, 211, 153, 0.13);
  --down: #f87171;
  --down-bg: rgba(248, 113, 113, 0.15);
  --warn: #fbbf24;
  --warn-bg: rgba(251, 191, 36, 0.14);
  --pending: #9a968c;
}
* { box-sizing: border-box; }
html, body { height: 100%; }
body {
  margin: 0;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  background: var(--bg);
  color: var(--text);
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}
.num { font-variant-numeric: tabular-nums; }
.mono { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 12px; }

button, input, select { font: inherit; color: var(--text); border-radius: 7px; }
input, select {
  width: 100%; padding: 8px 10px; background: var(--bg);
  border: 1px solid var(--border-strong); transition: border-color 120ms ease;
}
input:focus-visible, select:focus-visible, textarea:focus-visible { border-color: var(--teal); outline: 2px solid var(--teal); outline-offset: 1px; }
button:focus-visible, a:focus-visible, [role="button"]:focus-visible { outline: 2px solid var(--teal); outline-offset: 2px; }

.btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 7px 12px; font-size: 13px; font-weight: 500;
  border: 1px solid var(--border); background: var(--surface); color: var(--text);
  cursor: pointer; text-decoration: none; white-space: nowrap;
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}
.btn:hover { background: var(--surface-subtle); border-color: var(--border-strong); }
.btn-primary { background: var(--accent); color: var(--accent-fg, #fff); border-color: transparent; }
.btn-primary:hover { filter: brightness(0.94); background: var(--accent); border-color: transparent; }
.btn-icon {
  width: 32px; height: 32px; padding: 0; border-radius: 7px;
  display: inline-flex; align-items: center; justify-content: center;
  border: 1px solid var(--border); background: var(--surface); color: var(--text-secondary);
  cursor: pointer; text-decoration: none;
  transition: background 120ms ease, color 120ms ease, border-color 120ms ease;
}
.btn-icon:hover { background: var(--surface-subtle); color: var(--text); border-color: var(--border-strong); }
.btn-icon.ghost { border-color: transparent; background: transparent; width: 28px; height: 28px; }
.btn-icon.ghost:hover { background: var(--surface-subtle); border-color: transparent; }
.btn-icon.danger { border-color: transparent; background: transparent; color: var(--text-muted); width: 28px; height: 28px; }
.btn-icon.danger:hover { background: var(--down-bg); color: var(--down); }

/* Theme icon visibility */
.theme-btn .ic-sun { display: none; }
.theme-btn .ic-moon { display: inline-flex; }
[data-theme="dark"] .theme-btn .ic-sun { display: inline-flex; }
[data-theme="dark"] .theme-btn .ic-moon { display: none; }

.dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; flex-shrink: 0; background: var(--pending); }
.dot.up { background: var(--up); }
.dot.down { background: var(--down); }
.dot.warn { background: var(--warn); }
.pill {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: 999px; font-size: 11.5px; font-weight: 500;
}
.pill.up { background: var(--up-bg); color: var(--up); }
.pill.down { background: var(--down-bg); color: var(--down); }
.pill.warn { background: var(--warn-bg); color: var(--warn); }
.pill.teal { background: var(--teal-soft); color: var(--teal); }
.pill.muted { background: var(--surface-subtle); color: var(--text-secondary); }

/* --- PUBLIC STATUS PAGE --- */
.status-shell { max-width: 780px; margin: 0 auto; padding: 32px 20px 80px; }
.topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 32px; }
.brand { display: inline-flex; align-items: center; gap: 10px; font-weight: 600; font-size: 15px; letter-spacing: -0.02em; }
.brand-sub { font-size: 11px; font-weight: 500; color: var(--teal); background: var(--teal-soft); padding: 1px 7px; border-radius: 999px; }

.verdict {
  padding: 22px 24px; background: var(--surface);
  border: 1px solid var(--border); border-radius: var(--radius); margin-bottom: 28px;
}
.verdict-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.verdict-title { display: flex; align-items: center; gap: 10px; font-size: 18px; font-weight: 600; letter-spacing: -0.02em; margin: 0; }
.verdict-title .dot { width: 10px; height: 10px; }
.verdict-meta {
  display: flex; align-items: center; gap: 20px; flex-wrap: wrap;
  margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--border);
  font-size: 12.5px; color: var(--text-secondary);
}
.verdict-meta span strong { color: var(--text); font-weight: 600; }

.group-label {
  font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em;
  color: var(--text-muted); margin: 28px 0 10px;
  display: flex; align-items: center; justify-content: space-between;
}
.panel { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); overflow: hidden; }
.svc-row { border-bottom: 1px solid var(--border); }
.svc-row:last-child { border-bottom: none; }
.svc-head {
  width: 100%; background: transparent; border: none; text-align: left;
  padding: 16px 20px; cursor: pointer; display: block; transition: background 120ms ease;
}
.svc-head:hover { background: var(--surface-subtle); }
.svc-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.svc-name { display: inline-flex; align-items: center; gap: 9px; font-weight: 500; font-size: 14px; }
.svc-type-ic { color: var(--text-muted); display: inline-flex; }
.svc-right { display: inline-flex; align-items: center; gap: 12px; font-size: 13px; color: var(--text-secondary); }
.svc-chevron { color: var(--text-muted); font-size: 11px; transition: transform 140ms ease; }
.svc-row.open .svc-chevron { transform: rotate(90deg); }

.bars { display: grid; grid-template-columns: repeat(45, 1fr); gap: 3px; height: 22px; margin-top: 10px; }
.bar { border-radius: 2px; background: var(--surface-subtle); }
.bar.up { background: var(--up); opacity: 0.85; }
.bar.down { background: var(--down); }

.svc-detail { display: none; padding: 14px 20px 18px; background: var(--bg); border-top: 1px solid var(--border); }
.svc-row.open .svc-detail { display: block; }
.detail-grid { display: flex; align-items: center; justify-content: space-between; gap: 18px; flex-wrap: wrap; }
.spark-svg { width: 100%; max-width: 360px; height: 40px; display: block; }
.stat-row { display: flex; gap: 20px; flex-wrap: wrap; }
.stat-item { display: flex; flex-direction: column; }
.stat-k { font-size: 11px; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.04em; }
.stat-v { font-size: 13.5px; font-weight: 600; color: var(--text); }
.stat-v .unit { font-weight: 400; color: var(--text-muted); font-size: 12px; }
.err-line { margin-top: 10px; font-size: 12.5px; color: var(--down); }

.inc-row { padding: 14px 20px; border-bottom: 1px solid var(--border); display: flex; flex-direction: column; gap: 4px; }
.inc-row:last-child { border-bottom: none; }
.inc-top { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.inc-sub { font-size: 12.5px; color: var(--text-secondary); }

/* --- ADMIN APP SHELL --- */
.admin-layout { display: grid; grid-template-columns: 224px 1fr; min-height: 100vh; }
.sidebar {
  background: var(--surface); border-right: 1px solid var(--border);
  padding: 16px 12px; display: flex; flex-direction: column; justify-content: space-between;
}
.side-brand { padding: 4px 8px 18px; display: flex; align-items: center; gap: 10px; font-weight: 600; font-size: 14.5px; letter-spacing: -0.02em; }
.side-nav { display: flex; flex-direction: column; gap: 2px; }
.side-item {
  width: 100%; display: flex; align-items: center; justify-content: space-between;
  padding: 8px 10px; border-radius: 7px; border: none; background: transparent;
  color: var(--text-secondary); font-size: 13.5px; font-weight: 500; cursor: pointer; text-align: left;
}
.side-item-l { display: inline-flex; align-items: center; gap: 9px; }
.side-item:hover { background: var(--surface-subtle); color: var(--text); }
.side-item.active { background: var(--teal-soft); color: var(--teal); font-weight: 600; }
.side-count {
  font-size: 11px; padding: 1px 6px; border-radius: 999px;
  background: var(--bg); color: var(--text-secondary); border: 1px solid var(--border);
}
.side-item.active .side-count { background: var(--surface); color: var(--teal); border-color: transparent; }
.side-foot {
  padding-top: 12px; border-top: 1px solid var(--border);
  display: flex; align-items: center; justify-content: space-between; gap: 6px;
}

.admin-main { padding: 28px 32px 64px; max-width: 1040px; width: 100%; }
.page-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 20px; }
.page-head h1 { font-size: 18px; font-weight: 600; letter-spacing: -0.02em; margin: 0; }
.toolbar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 14px; }
.seg-tabs {
  display: inline-flex; background: var(--surface-subtle); padding: 3px;
  border-radius: 7px; border: 1px solid var(--border); gap: 2px;
}
.seg-tab {
  padding: 4px 10px; font-size: 12.5px; font-weight: 500; border: none;
  background: transparent; color: var(--text-secondary); border-radius: 5px; cursor: pointer;
}
.seg-tab.active { background: var(--surface); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,0.06); }

.tbl { width: 100%; border-collapse: collapse; }
.tbl th {
  text-align: left; font-size: 11px; font-weight: 600; color: var(--text-secondary);
  text-transform: uppercase; letter-spacing: 0.05em;
  padding: 10px 16px; border-bottom: 1px solid var(--border); background: var(--bg);
}
.tbl td { padding: 12px 16px; border-bottom: 1px solid var(--border); vertical-align: middle; }
.tbl tr:last-child td { border-bottom: none; }
.tbl tr:hover td { background: var(--surface-subtle); }
.tbl tr.mon-row { cursor: pointer; }
.mon-name-row { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mon-open-btn {
  background: transparent; border: none; padding: 0; font: inherit; font-weight: 600;
  color: var(--text); cursor: pointer; text-align: left; border-radius: 4px;
}
.mon-open-btn:hover { color: var(--teal); text-decoration: underline; text-underline-offset: 3px; }
.pill.private { background: var(--surface-subtle); color: var(--text-secondary); border: 1px solid var(--border); }
.code-badge {
  display: inline-flex; align-items: center; justify-content: center;
  padding: 2px 7px; border-radius: 5px; font-size: 11.5px; font-weight: 500;
}
.code-badge.up { background: var(--up-bg); color: var(--up); }
.code-badge.down { background: var(--down-bg); color: var(--down); }
.code-badge.muted { background: var(--surface-subtle); color: var(--text-secondary); }

`;
