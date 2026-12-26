export const DESIGN_CSS = `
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

/* --- MONITOR DETAIL SUB-VIEW --- */
.crumb {
  display: inline-flex; align-items: center; gap: 6px; margin-bottom: 14px;
  font-size: 12.5px; color: var(--text-secondary);
}
.crumb-back {
  display: inline-flex; align-items: center; gap: 5px; padding: 3px 6px 3px 0;
  border: none; background: transparent; color: var(--teal); font-weight: 500;
  cursor: pointer; border-radius: 5px;
}
.crumb-back:hover { text-decoration: underline; text-underline-offset: 3px; }
.crumb-sep { color: var(--text-muted); }

.detail-head {
  display: flex; align-items: flex-start; justify-content: space-between;
  gap: 14px; flex-wrap: wrap; margin-bottom: 16px;
}
.detail-id { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.detail-title-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.detail-title-row h1 { font-size: 20px; font-weight: 600; letter-spacing: -0.02em; margin: 0; }
.detail-title-row .dot { width: 10px; height: 10px; }
.detail-sub {
  display: flex; align-items: center; gap: 8px; flex-wrap: wrap;
  font-size: 12.5px; color: var(--text-secondary); word-break: break-all;
}
.detail-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.detail-actions { display: inline-flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.down-banner {
  display: flex; align-items: center; justify-content: space-between; gap: 14px; flex-wrap: wrap;
  padding: 13px 16px; margin-bottom: 16px; border-radius: var(--radius);
  background: var(--down-bg); border: 1px solid var(--down);
}
.down-banner-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.down-banner-title {
  display: inline-flex; align-items: center; gap: 7px;
  font-size: 13px; font-weight: 600; color: var(--down);
}
.down-banner-err { font-size: 12px; color: var(--text); word-break: break-word; }
.down-banner-since { font-size: 11.5px; font-weight: 500; color: var(--down); white-space: nowrap; }

.kpi-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 12px; margin-bottom: 16px;
}
.kpi-card {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
  padding: 14px 16px; display: flex; flex-direction: column; gap: 6px; min-width: 0;
}
.kpi-card.down { border-color: var(--down); }
.kpi-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.kpi-label {
  font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em;
  color: var(--text-secondary);
}
.kpi-val { font-size: 22px; font-weight: 600; letter-spacing: -0.02em; line-height: 1.2; color: var(--text); }
.kpi-val.down { color: var(--down); }
.kpi-val.warn { color: var(--warn); }
.kpi-meta { font-size: 12px; color: var(--text-secondary); }

.metric-panel {
  background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius);
  padding: 14px 18px; margin-bottom: 16px;
}
.metric-panel-head {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  flex-wrap: wrap; margin-bottom: 10px;
}
.metric-panel-head h2 { margin: 0; font-size: 13.5px; font-weight: 600; letter-spacing: -0.01em; }
.metric-legend {
  display: inline-flex; align-items: center; gap: 14px; flex-wrap: wrap;
  font-size: 11.5px; color: var(--text-secondary);
}
.avail-bars {
  display: flex; align-items: stretch; gap: 3px; height: 26px; width: 100%;
}
.avail-bar {
  flex: 1; min-width: 2px; border-radius: 2px; background: var(--surface-subtle);
  transition: opacity 120ms ease;
}
.avail-bar.up { background: var(--up); opacity: 0.88; }
.avail-bar.teal { background: var(--teal); opacity: 0.88; }
.avail-bar.degraded { background: var(--warn); }
.avail-bar.down { background: var(--down); }
.avail-bar:hover { opacity: 1; }
.metric-axis {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 8px; font-size: 11px; color: var(--text-secondary);
}
.latency-svg { width: 100%; height: 152px; display: block; overflow: visible; }

.curl-box {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 8px 10px 8px 14px; background: var(--bg);
  border: 1px solid var(--border-strong); border-radius: 7px;
}
.curl-code { overflow-x: auto; white-space: nowrap; color: var(--text); font-size: 12px; }

.panel-head-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
  padding: 12px 16px; border-bottom: 1px solid var(--border);
}
.panel-head-bar h2 { margin: 0; font-size: 13.5px; font-weight: 600; }
.panel-head-sub { font-size: 12px; color: var(--text-secondary); }
.panel-pager {
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 10px 16px; border-top: 1px solid var(--border); background: var(--bg);
  font-size: 12px; color: var(--text-secondary);
}

.target-sub { display: block; font-size: 12px; color: var(--text-secondary); margin-top: 2px; max-width: 300px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.actions { display: inline-flex; align-items: center; gap: 4px; justify-content: flex-end; }
.pager {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  margin-top: 12px; font-size: 12.5px; color: var(--text-secondary);
}
.pager-btns { display: inline-flex; gap: 6px; }
.pager .btn:disabled, .panel-pager .btn:disabled { opacity: 0.45; cursor: not-allowed; }

/* Slide-over Drawer */
.drawer-backdrop { position: fixed; inset: 0; background: rgba(10,12,11,0.52); display: none; justify-content: flex-end; z-index: 60; }
.drawer-backdrop.open { display: flex; }
.drawer {
  width: 100%; max-width: 420px; height: 100%; background: var(--surface);
  border-left: 1px solid var(--border); padding: 22px 24px; display: flex; flex-direction: column; overflow-y: auto;
}
.drawer-head { display: flex; align-items: center; justify-content: space-between; padding-bottom: 16px; border-bottom: 1px solid var(--border); margin-bottom: 18px; }
.drawer-head h2 { margin: 0; font-size: 15px; font-weight: 600; }
.field { display: flex; flex-direction: column; gap: 5px; margin-bottom: 14px; }
.field label { font-size: 12.5px; font-weight: 500; color: var(--text-secondary); }
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.check-line { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text-secondary); margin-bottom: 10px; cursor: pointer; }
.check-line input { width: auto; accent-color: var(--accent); }

.settings-card { background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 20px 22px; max-width: 600px; }
.settings-card h2 { margin: 0 0 4px; font-size: 15px; font-weight: 600; }
.settings-card p { margin: 0 0 18px; font-size: 13px; color: var(--text-secondary); }

.auth-wrap { min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
.auth-card { width: 100%; max-width: 360px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius); padding: 24px; }

.toast {
  position: fixed; bottom: 20px; right: 20px; background: var(--brand-bg); color: #f2efe9;
  border: 1px solid var(--brand-ring);
  padding: 9px 14px; border-radius: 7px; font-size: 13px; font-weight: 500;
  display: none; z-index: 80; box-shadow: 0 8px 24px rgba(0,0,0,0.24);
}
.hidden { display: none !important; }

@media (max-width: 780px) {
  .admin-layout { grid-template-columns: 1fr; min-height: auto; }
  .sidebar {
    border-right: none; border-bottom: 1px solid var(--border);
    padding: 10px 16px 0; display: grid;
    grid-template-columns: 1fr auto; grid-template-areas: "brand foot" "nav nav";
    align-items: center; gap: 10px 8px;
  }
  .sidebar > div:first-child { display: contents; }
  .side-brand { grid-area: brand; padding: 2px 0; }
  .side-foot { grid-area: foot; border-top: none; padding-top: 0; gap: 4px; }
  .side-nav {
    grid-area: nav; flex-direction: row; gap: 4px; overflow-x: auto;
    padding-bottom: 10px; scrollbar-width: none;
  }
  .side-nav::-webkit-scrollbar { display: none; }
  .side-item { width: auto; flex-shrink: 0; gap: 6px; padding: 6px 10px; font-size: 13px; }
  .admin-main { padding: 18px 16px 48px; min-width: 0; }
  .page-head { margin-bottom: 14px; }
  .toolbar { flex-direction: column; align-items: stretch; gap: 8px; }
  .toolbar .seg-tabs { width: 100%; justify-content: space-between; }
  .toolbar .seg-tab { flex: 1; text-align: center; }
  #searchInput { max-width: none !important; width: 100%; }
  .tbl, .tbl tbody { display: block; width: 100%; }
  .tbl thead { display: none; }
  .tbl tr {
    display: grid; grid-template-columns: 1fr auto; gap: 8px 10px;
    padding: 14px 16px; border-bottom: 1px solid var(--border); align-items: center;
  }
  .tbl tr:last-child { border-bottom: none; }
  .tbl td { display: block; padding: 0; border: none; min-width: 0; }
  .tbl.monitors-tbl td:nth-child(1) { grid-column: 1 / -1; }
  .tbl.monitors-tbl td:nth-child(2), .tbl.monitors-tbl td:nth-child(5), .tbl.monitors-tbl td:nth-child(6) { display: none; }
  .tbl.monitors-tbl td:nth-child(3) { grid-column: 1; }
  .tbl.monitors-tbl td:nth-child(4) { grid-column: 1; font-size: 12px; color: var(--text-secondary); text-align: left !important; }
  .tbl.monitors-tbl td:nth-child(7) { grid-column: 2; grid-row: 2 / span 2; text-align: right; }
  .tbl.logs-tbl tr { grid-template-columns: 1fr auto; gap: 6px 10px; padding: 12px 14px; }
  .tbl.logs-tbl td:nth-child(1) { grid-column: 1 / -1; order: 4; font-size: 11px; }
  .tbl.logs-tbl td:nth-child(2) { grid-column: 1; order: 1; }
  .tbl.logs-tbl td:nth-child(3) { grid-column: 1; order: 2; }
  .tbl.logs-tbl td:nth-child(4) { grid-column: 2; order: 1; text-align: right !important; }
  .tbl.logs-tbl td:nth-child(5) { grid-column: 1 / -1; order: 3; word-break: break-word; }
  .tbl:not(.monitors-tbl):not(.logs-tbl) td:nth-child(1) { grid-column: 1 / -1; }
  .tbl:not(.monitors-tbl):not(.logs-tbl) td:nth-child(2) { display: none; }
  .tbl:not(.monitors-tbl):not(.logs-tbl) td:nth-child(3) { grid-column: 1; }
  .tbl:not(.monitors-tbl):not(.logs-tbl) td:nth-child(4) { grid-column: 2; text-align: right; }
  .detail-controls { width: 100%; flex-direction: column; align-items: stretch; }
  .detail-controls .seg-tabs { width: 100%; display: flex; }
  .detail-controls .seg-tab { flex: 1; text-align: center; padding: 7px 10px; }
  .detail-actions { width: 100%; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .detail-actions .btn { width: 100%; padding: 9px 8px; font-size: 12.5px; }
  .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .kpi-card { padding: 12px; }
  .kpi-val { font-size: 18px; }
  .metric-panel { padding: 12px 14px; }
  .curl-box { flex-direction: column; align-items: stretch; gap: 8px; padding: 10px 12px; }
  .target-sub { max-width: 100%; }
  .drawer { max-width: 100%; }
  .field-row { grid-template-columns: 1fr; }
}
.brand-logo { display: block; flex-shrink: 0; }
.custom-logo { height: 28px; max-width: 160px; object-fit: contain; display: block; }
.credit-footer {
  margin-top: 44px; padding-top: 16px; border-top: 1px solid var(--border);
  display: flex; align-items: center; justify-content: center;
}
.credit-footer a {
  display: inline-flex; align-items: center; gap: 7px;
  font-size: 12px; color: var(--text-muted); text-decoration: none;
  transition: color 120ms ease;
}
.credit-footer a:hover { color: var(--text); }
.theme-select-row {
  display: flex; align-items: center; gap: 10px; flex-wrap: wrap; margin-bottom: 14px;
}
.theme-select-row select { flex: 1; min-width: 200px; }
.swatches { display: inline-flex; gap: 5px; align-items: center; }
.swatch { width: 18px; height: 18px; border-radius: 5px; border: 1px solid rgba(128,128,128,0.28); }
textarea.code-area {
  width: 100%; min-height: 180px; padding: 10px 12px; border-radius: 7px;
  border: 1px solid var(--border-strong); background: var(--bg); color: var(--text);
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 12px; line-height: 1.5; resize: vertical;
}
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; }
}
@media (pointer: coarse) {
  .btn, .btn-icon, .btn-icon.ghost, .btn-icon.danger { min-width: 44px; min-height: 44px; }
  .foot a { display: inline-block; padding: 13px 0; }
}
`;

