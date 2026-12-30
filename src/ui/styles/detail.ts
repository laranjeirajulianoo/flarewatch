export const DETAIL_CSS = `/* --- MONITOR DETAIL SUB-VIEW --- */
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
.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; align-items: end; }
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
