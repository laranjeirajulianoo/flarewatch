import { escapeHtml } from "../security.js";
import { THEME_PRESETS } from "../theme.js";
import { renderAdminScript } from "./admin-script.js";
import { ICONS, renderBrandMark, renderFaviconLink, THEME_SCRIPT, type ThemeStylePayload } from "./shared.js";
import { DESIGN_CSS } from "./styles.js";

export function renderAdminPage(
  siteTitle: string,
  isAuthed: boolean,
  theme?: ThemeStylePayload,
  logoUrl?: string | null,
): string {
  const safeTitle = escapeHtml(siteTitle);
  const themeTag = theme?.css ? `<style id="theme-override">${theme.css}</style>` : "";
  if (!isAuthed) {
    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Sign in • ${safeTitle}</title>
  ${renderFaviconLink(logoUrl)}
  <script>${THEME_SCRIPT}</script>
  <style>${DESIGN_CSS}</style>
  ${themeTag}
</head>
<body>
  <main class="auth-wrap">
    <div class="auth-card">
      <div class="brand" style="margin-bottom:18px">${renderBrandMark(logoUrl, siteTitle)}<span>${safeTitle}</span></div>
      <h1 style="font-size:16px;margin:0 0 6px">Admin sign in</h1>
      <p style="font-size:13px;color:var(--text-secondary);margin:0 0 16px">Enter your <code class="mono">ADMIN_TOKEN</code> to manage monitors and alerts.</p>
      <form id="loginForm">
        <div class="field"><input id="tokenInput" type="password" placeholder="ADMIN_TOKEN" required autofocus /></div>
        <button class="btn btn-primary" style="width:100%" type="submit">Continue</button>
        <div id="loginErr" role="alert" style="color:var(--down);font-size:12.5px;margin-top:8px"></div>
      </form>
      <div style="margin-top:16px;text-align:center"><a href="/" style="font-size:12.5px;color:var(--text-muted);text-decoration:none">← Status page</a></div>
    </div>
  </main>
  <script>
    document.getElementById('loginForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = document.getElementById('loginErr');
      errEl.textContent = '';
      const res = await fetch('/api/admin/login', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ token: document.getElementById('tokenInput').value })
      });
      if (res.ok) { location.reload(); return; }
      const data = await res.json().catch(() => ({}));
      errEl.textContent = data.error || 'Invalid admin token.';
    });
  </script>
</body>
</html>`;
  }

  const copyIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>`;
  const editIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>`;
  const pauseIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`;
  const playIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 3 20 12 6 21 6 3"/></svg>`;
  const trashIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`;

  const builtInThemeMeta = Object.values(THEME_PRESETS).map((p) => ({
    id: p.id,
    name: p.name,
    mode: p.mode,
    swatches: p.swatches,
    imported: false,
  }));

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Admin • ${safeTitle}</title>
  ${renderFaviconLink(logoUrl)}
  <script>${THEME_SCRIPT}</script>
  <style>${DESIGN_CSS}</style>
  ${themeTag}
</head>
<body>
  <div class="admin-layout">
    <aside class="sidebar">
      <div>
        <div class="side-brand">${renderBrandMark(logoUrl, siteTitle)}<span>${safeTitle}</span></div>
        <nav class="side-nav">
          <button class="side-item active" data-section="monitors" onclick="switchSection('monitors')">
            <span class="side-item-l">${ICONS.activity}<span>Monitors</span></span>
            <span id="navMonitorCount" class="side-count num">0</span>
          </button>
          <button class="side-item" data-section="incidents" onclick="switchSection('incidents')">
            <span class="side-item-l">${ICONS.alert}<span>Incidents</span></span>
            <span id="navIncidentCount" class="side-count num">0</span>
          </button>
          <button class="side-item" data-section="alerts" onclick="switchSection('alerts')">
            <span class="side-item-l">${ICONS.bell}<span>Alerts</span></span>
          </button>
          <button class="side-item" data-section="appearance" onclick="switchSection('appearance')">
            <span class="side-item-l">${ICONS.palette}<span>Appearance</span></span>
          </button>
        </nav>
      </div>
      <div class="side-foot">
        <a class="btn-icon ghost" href="/" target="_blank" rel="noopener" title="Public status page" aria-label="Public status page">${ICONS.external}</a>
        ${
          !theme?.forcedMode
            ? `<button class="btn-icon ghost theme-btn" type="button" onclick="toggleTheme()" title="Toggle theme" aria-label="Toggle theme">
          <span class="ic-sun">${ICONS.sun}</span>
          <span class="ic-moon">${ICONS.moon}</span>
        </button>`
            : ""
        }
        <button class="btn-icon ghost" type="button" id="logoutBtn" title="Sign out" aria-label="Sign out">${ICONS.logout}</button>
      </div>
    </aside>

    <main class="admin-main">
      <section id="sec-monitors">
        <div class="page-head">
          <h1>Monitors</h1>
          <div style="display:flex;gap:8px">
            <button id="runNowBtn" class="btn-icon" type="button" title="Run check cycle now" aria-label="Run check cycle now">${ICONS.refresh}</button>
            <button class="btn btn-primary" type="button" onclick="openDrawer()">${ICONS.plus}<span>New monitor</span></button>
          </div>
        </div>
        <div class="toolbar">
          <div class="seg-tabs">
            <button class="seg-tab active" data-filter="all" onclick="setFilter('all')">All</button>
            <button class="seg-tab" data-filter="http" onclick="setFilter('http')">HTTP</button>
            <button class="seg-tab" data-filter="heartbeat" onclick="setFilter('heartbeat')">Heartbeat</button>
            <button class="seg-tab" data-filter="down" onclick="setFilter('down')">Down</button>
          </div>
          <input id="searchInput" type="search" placeholder="Filter monitors..." style="max-width:240px" oninput="onSearchInput()" />
        </div>
        <div class="panel">
          <table class="tbl monitors-tbl">
            <thead>
              <tr>
                <th>Monitor</th>
                <th>Type</th>
                <th>Status</th>
                <th style="text-align:right">Uptime 24h</th>
                <th style="text-align:right">Latency</th>
                <th>SSL</th>
                <th style="text-align:right">Actions</th>
              </tr>
            </thead>
            <tbody id="monitorsBody">
              <tr><td colspan="7" style="color:var(--text-secondary)">Loading...</td></tr>
            </tbody>
          </table>
        </div>
        <div id="monitorsPager" class="pager hidden"></div>
      </section>

      <section id="sec-monitor-detail" class="hidden" aria-live="polite">
        <nav class="crumb" aria-label="Breadcrumb">
          <button type="button" class="crumb-back" onclick="closeMonitorDetail()">${ICONS.arrowLeft}<span>Monitors</span></button>
          <span class="crumb-sep" aria-hidden="true">/</span>
          <span id="detailCrumbName">Monitor</span>
        </nav>

        <div class="detail-head">
          <div class="detail-id">
            <div class="detail-title-row">
              <span id="detailStatusDot" class="dot"></span>
              <h1 id="detailName">Monitor</h1>
              <span id="detailStatusPill"></span>
              <span id="detailVisibilityPill"></span>
              <span id="detailTypePill"></span>
            </div>
            <div id="detailSub" class="detail-sub"></div>
          </div>

          <div class="detail-controls">
            <div class="seg-tabs" role="group" aria-label="Time window">
              <button class="seg-tab active" type="button" aria-pressed="true" data-window="24h" onclick="setDetailWindow('24h')">24h</button>
              <button class="seg-tab" type="button" aria-pressed="false" data-window="7d" onclick="setDetailWindow('7d')">7d</button>
              <button class="seg-tab" type="button" aria-pressed="false" data-window="30d" onclick="setDetailWindow('30d')">30d</button>
            </div>
            <div id="detailActions" class="detail-actions"></div>
          </div>
        </div>

        <div id="detailDownBanner" class="down-banner hidden" role="alert"></div>

        <div id="detailKpiGrid" class="kpi-grid"></div>

        <div id="detailHeartbeatCurl" class="metric-panel hidden"></div>

        <div id="detailAvailabilityPanel" class="metric-panel"></div>

        <div id="detailLatencyPanel" class="metric-panel hidden"></div>

        <div class="panel" style="margin-bottom:16px">
          <div class="panel-head-bar">
            <div>
              <h2 id="detailLogsTitle">Recent Check Logs</h2>
              <div id="detailLogsSub" class="panel-head-sub">Raw unsanitized responses · 30d retention</div>
            </div>
            <div class="seg-tabs" role="group" aria-label="Log filter">
              <button class="seg-tab active" type="button" aria-pressed="true" id="logFilterAll" data-log-filter="all" onclick="setDetailLogFilter('all')">All</button>
              <button class="seg-tab" type="button" aria-pressed="false" id="logFilterErrors" data-log-filter="errors" onclick="setDetailLogFilter('errors')">Errors only</button>
            </div>
          </div>
          <table class="tbl logs-tbl">
            <thead id="detailLogsThead">
              <tr>
                <th>Time (UTC)</th>
                <th>Status</th>
                <th>HTTP</th>
                <th style="text-align:right">Latency</th>
                <th>Raw Error / Result</th>
              </tr>
            </thead>
            <tbody id="detailLogsBody">
              <tr><td colspan="5" style="color:var(--text-secondary)">Loading...</td></tr>
            </tbody>
          </table>
          <div id="detailLogsPager" class="panel-pager hidden"></div>
        </div>

        <div class="panel">
          <div class="panel-head-bar">
            <h2 id="detailIncidentsTitle">Monitor Incidents · 90d history</h2>
            <span id="detailIncidentsMeta" class="panel-head-sub num"></span>
          </div>
          <div id="detailIncidentsBody">
            <div style="padding:16px;color:var(--text-secondary)">Loading...</div>
          </div>
        </div>
      </section>

      <section id="sec-incidents" class="hidden">
        <div class="page-head"><h1>Incidents</h1></div>
        <div id="adminIncidents" class="panel">
          <div style="padding:18px;color:var(--text-muted)">Loading...</div>
        </div>
        <div id="incidentsPager" class="pager hidden"></div>
      </section>

      <section id="sec-alerts" class="hidden">
        <div class="page-head">
          <h1>Alerts</h1>
          <button class="btn btn-primary" type="button" onclick="toggleAddAlert()">${ICONS.plus}<span>Add channel</span></button>
        </div>

        <div id="addAlertCard" class="settings-card hidden" style="margin-bottom:16px;max-width:640px">
          <h2>New alert channel</h2>
          <p>Add as many webhooks as you need. Alerts fire on state transitions (UP ↔ DOWN), periodic STILL DOWN reminders and SSL expiry warnings. Failed deliveries are retried automatically.</p>
          <form id="addAlertForm">
            <div class="field-row">
              <div class="field">
                <label for="alertName">Label</label>
                <input id="alertName" name="name" placeholder="Ops Discord / Pager Slack" maxlength="60" required />
              </div>
              <div class="field">
                <label for="alertType">Provider</label>
                <select id="alertType" name="type" onchange="syncAlertPlaceholder()">
                  <option value="discord">Discord Webhook</option>
                  <option value="slack">Slack Incoming Webhook</option>
                  <option value="telegram">Telegram Bot API</option>
                  <option value="ntfy">ntfy.sh / Self-hosted ntfy</option>
                  <option value="generic">Generic JSON Webhook</option>
                </select>
              </div>
            </div>
            <div class="field">
              <label for="alertUrl">Webhook URL</label>
              <input id="alertUrl" name="url" placeholder="https://discord.com/api/webhooks/..." required />
            </div>
            <div style="display:flex;gap:8px;margin-top:14px">
              <button class="btn btn-primary" type="submit">Save channel</button>
              <button class="btn" type="button" onclick="toggleAddAlert(false)">Cancel</button>
            </div>
          </form>
        </div>

        <div class="panel">
          <table class="tbl">
            <thead>
              <tr>
                <th>Channel</th>
                <th>Provider</th>
                <th>Status</th>
                <th style="text-align:right">Actions</th>
              </tr>
            </thead>
            <tbody id="alertsBody">
              <tr><td colspan="4" style="color:var(--text-muted)">Loading...</td></tr>
            </tbody>
          </table>
        </div>

        <div class="page-head" style="margin-top:24px">
          <h2 style="margin:0;font-size:15px">Delivery log</h2>
          <span id="deliverySummary" class="target-sub" aria-live="polite"></span>
        </div>
        <p style="font-size:12.5px;color:var(--text-secondary);margin:0 0 10px">Every alert is stored per channel and retried with backoff (1m, 2m, 4m … up to 1h) until the provider accepts it.</p>
        <div class="panel">
          <table class="tbl">
            <thead>
              <tr>
                <th>Alert</th>
                <th>Channel</th>
                <th>Status</th>
                <th style="text-align:right">Actions</th>
              </tr>
            </thead>
            <tbody id="deliveriesBody">
              <tr><td colspan="4" style="color:var(--text-muted)">Loading...</td></tr>
            </tbody>
          </table>
        </div>
      </section>

      <section id="sec-appearance" class="hidden">
        <div class="page-head"><h1>Appearance</h1></div>

        <div class="settings-card" style="margin-bottom:18px;max-width:640px">
          <h2>Brand & Logo</h2>
          <p>Customize the status page name and company logo. Leave logo URL blank to use the default Toudai mark. A discreet <em>Powered by Toudai</em> credit remains in the footer.</p>
          <form id="brandForm">
            <div class="field">
              <label for="siteTitleInput">Status Page Name</label>
              <input id="siteTitleInput" placeholder="Acme Status" maxlength="60" />
            </div>
            <div class="field">
              <label for="brandLogoInput">Company Logo & Favicon URL (PNG, SVG, or WebP)</label>
              <input id="brandLogoInput" placeholder="https://example.com/logo.svg" />
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">
                <label class="btn" style="padding:5px 10px;font-size:12px;cursor:pointer">
                  ${ICONS.plus}<span>Upload image</span>
                  <input type="file" id="logoFileInput" accept="image/png,image/webp,image/jpeg" style="display:none" />
                </label>
                <button type="button" class="btn hidden" id="removeLogoBtn" style="padding:5px 10px;font-size:12px">Remove uploaded logo</button>
              </div>
              <div id="logoUploadHint" style="font-size:11.5px;color:var(--text-muted);margin-top:6px">Auto-compressed to 128x128 WebP. Also updates the site favicon.</div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:0 0 14px;cursor:pointer">
              <input id="hideAdminLinkInput" type="checkbox" style="width:auto" />
              <span>Hide <code class="mono">/admin</code> icon on the public status page</span>
            </label>
            <button class="btn btn-primary" type="submit">Save brand</button>
          </form>
        </div>

        <div class="settings-card" style="max-width:640px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <h2 style="margin:0">Theme</h2>
            <label class="btn" style="padding:5px 10px;font-size:12px;cursor:pointer">
              ${ICONS.plus}<span>Import .json</span>
              <input type="file" id="themeFileInput" accept=".json,application/json" style="display:none" />
            </label>
          </div>
          <p>Pick a bundled preset from <code class="mono">themes/*.json</code> or import your own validated JSON theme. Invalid themes are rejected safely without breaking the UI.</p>
          <div class="theme-select-row">
            <select id="themeSelect" aria-label="Select theme"></select>
            <div id="themeSwatches" class="swatches"></div>
            <button type="button" id="deleteThemeBtn" class="btn-icon danger hidden" title="Remove imported theme" aria-label="Remove imported theme">${trashIcon}</button>
          </div>
          <div id="customThemeWrap" class="hidden" style="margin-bottom:14px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
              <label for="customThemeJson" style="font-size:12.5px;color:var(--text-secondary)">Paste Theme JSON</label>
              <button type="button" class="btn" style="padding:3px 8px;font-size:11.5px" onclick="loadThemeTemplate()">Load template</button>
            </div>
            <textarea id="customThemeJson" class="code-area" spellcheck="false" placeholder='{"name":"My Brand","mode":"adaptive","light":{...},"dark":{...}}'></textarea>
            <div style="display:flex;gap:8px;margin-top:8px">
              <button type="button" class="btn btn-primary" id="importThemeBtn">Save to theme library</button>
              <button type="button" class="btn" onclick="document.getElementById('customThemeWrap').classList.add('hidden')">Cancel</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" id="saveThemeBtn">Apply theme</button>
            <button type="button" class="btn" onclick="document.getElementById('customThemeWrap').classList.toggle('hidden')">Paste JSON</button>
          </div>
        </div>

        <div class="settings-card" style="margin-top:18px;max-width:640px">
          <h2>Config Backup &amp; Portability</h2>
          <p>Export monitors, alert channels, themes, and settings as JSON for Git versioning or D1 ↔ SQLite migration. Secrets (custom headers &amp; heartbeat ping tokens) are omitted unless explicitly included. Import accepts <strong>Toudai JSON</strong>, <strong>Uptime Kuma backup JSON</strong>, or <strong>Upptime <code>.upptimerc.yml</code></strong>.</p>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn" onclick="exportConfig(false)">Export JSON (safe)</button>
            <button type="button" class="btn" onclick="exportConfig(true)">Export with secrets</button>
            <label class="btn" style="cursor:pointer">
              <span>Import config</span>
              <input type="file" id="configImportInput" accept=".json,.yml,.yaml,application/json,application/x-yaml,text/yaml,text/plain" style="display:none" />
            </label>
          </div>
        </div>
      </section>
    </main>
  </div>

  <!-- SLIDE-OVER DRAWER -->
  <div id="drawerBackdrop" class="drawer-backdrop" onclick="if(event.target===this)closeDrawer()">
    <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawerTitle">
      <div class="drawer-head">
        <h2 id="drawerTitle">New monitor</h2>
        <button class="btn-icon ghost" type="button" onclick="closeDrawer()" aria-label="Close">${ICONS.close}</button>
      </div>
      <form id="addForm">
        <div class="field"><label>Name</label><input name="name" placeholder="Blog / API / Kuma VPS" required /></div>
        <div class="field">
          <label>Monitor type</label>
          <select name="type" id="typeSelect" onchange="syncType()">
            <option value="http">HTTP / HTTPS (+ SSL expiry)</option>
            <option value="heartbeat">Heartbeat (Dead-Man's Switch)</option>
          </select>
        </div>
        <div class="field" id="urlWrap"><label>Target URL</label><input name="url" placeholder="https://example.com" /></div>
        <div class="field-row">
          <div class="field" id="statusWrap"><label>Expected status</label><input name="expected_status" type="number" value="200" /></div>
          <div class="field"><label for="intervalInput">Interval (sec)</label><input id="intervalInput" name="interval_sec" type="number" value="60" min="60" /><div id="intervalHint" style="font-size:11.5px;color:var(--text-muted);margin-top:4px">Min 60s on Cloudflare Workers (1-min cron).</div></div>
          <div class="field hidden" id="graceWrap"><label>Grace period (sec)</label><input name="grace_sec" type="number" value="60" min="0" /></div>
        </div>
        <label class="check-line"><input type="checkbox" name="is_public" checked /> Show on public status page</label>
        <label class="check-line" id="sslWrap"><input type="checkbox" name="check_ssl" checked /> Alert when SSL expires in ≤ 14 days</label>
        <details id="advancedHttpWrap" style="margin-top:12px;border:1px solid var(--border);border-radius:7px;padding:10px 12px;background:var(--bg)">
          <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--text-secondary)">Advanced HTTP options</summary>
          <div style="margin-top:10px">
            <div class="field">
              <label for="thresholdInput">Consecutive failures before alert</label>
              <input id="thresholdInput" name="failure_threshold" type="number" value="2" min="1" max="10" />
            </div>
            <div class="field">
              <label for="expectedBodyInput">Expected response keyword (optional)</label>
              <input id="expectedBodyInput" name="expected_body" class="mono" placeholder='"current_state":"running"' maxlength="256" />
            </div>
            <div class="field" style="margin-bottom:4px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
                <label for="requestHeadersInput" style="margin:0">Custom request headers (optional)</label>
                <button type="button" id="toggleRawHeadersBtn" class="btn" style="padding:2px 8px;font-size:11.5px" onclick="toggleRawHeadersMode()">Edit raw</button>
              </div>
              <div id="headerKvWrap">
                <div id="headerRows" style="display:flex;flex-direction:column;gap:6px"></div>
                <button type="button" class="btn" style="padding:4px 9px;font-size:12px;margin-top:6px" onclick="addHeaderRow()">${ICONS.plus}<span>Add header</span></button>
              </div>
              <textarea id="requestHeadersInput" name="request_headers" class="code-area hidden" style="min-height:76px" spellcheck="false" placeholder="Authorization: Bearer ...&#10;Accept: application/json"></textarea>
              <div id="savedHeadersHint" style="font-size:11px;color:var(--text-muted);margin-top:6px">Encrypted with AES-256-GCM in the database and never shown publicly.</div>
              <label id="clearHeadersWrap" class="check-line hidden" style="margin-top:6px"><input type="checkbox" id="clearHeadersInput" name="clear_request_headers" /> Clear saved custom headers</label>
            </div>
          </div>
        </details>
        <div style="display:flex;gap:8px;margin-top:18px">
          <button id="drawerSubmitBtn" class="btn btn-primary" type="submit" style="flex:1">Create monitor</button>
          <button class="btn" type="button" onclick="closeDrawer()">Cancel</button>
        </div>
      </form>
    </div>
  </div>

  <div id="toast" class="toast"></div>

  <script>${renderAdminScript({ copyIcon, editIcon, pauseIcon, playIcon, trashIcon }, builtInThemeMeta)}</script>
</body>
</html>`;
}
