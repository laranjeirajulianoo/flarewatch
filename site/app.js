(() => {
  // Loaded from site-data.js (auto-generated from themes/*.json by scripts/build-site.mjs)
  const THEMES = Array.isArray(window.__TOUDAI_THEMES__) && window.__TOUDAI_THEMES__.length > 0
    ? window.__TOUDAI_THEMES__
    : [];

  const SERVICES = [
    {
      id: "api",
      name: "Core API Gateway",
      type: "HTTP",
      isPublic: true,
      checkSsl: true,
      target: "https://api.example.com/health",
      status: "up",
      statusLabel: "Up",
      uptime: "99.94%",
      latency: "94 ms",
      p95: "142 ms",
      ssl: "64d",
      sslStatus: "up",
      sslExp: "2027-02-28",
      interval: "60s",
      bars: Array.from({ length: 45 }, (_, i) => (i === 33 ? "down" : i === 32 ? "warn" : "up")),
      spark: [88, 92, 95, 86, 91, 98, 94, 89, 240, 142, 92, 94],
      windows: {
        "24h": { uptime: "99.94%", downtime: "51s downtime · 1,440 checks", p95: "142 ms", latMeta: "Avg 98 · P50 86 · P99 248 ms", incs: "1 incident", mttr: "MTTR 4m 12s · 0 open", failIdx: 8 },
        "7d":  { uptime: "99.91%", downtime: "9m 04s downtime · 10,080 checks", p95: "158 ms", latMeta: "Avg 104 · P50 90 · P99 290 ms", incs: "2 incidents", mttr: "MTTR 4m 32s · 0 open", failIdx: 6 },
        "30d": { uptime: "99.96%", downtime: "17m 18s downtime · 43,200 checks", p95: "149 ms", latMeta: "Avg 99 · P50 88 · P99 275 ms", incs: "3 incidents", mttr: "MTTR 5m 46s · 0 open", failIdx: 4 },
      },
      logs: [
        { t: "22:44:02 UTC", status: "up",   code: "200", lat: "94 ms",    err: "OK — keyword matched" },
        { t: "22:43:02 UTC", status: "up",   code: "200", lat: "88 ms",    err: "OK — keyword matched" },
        { t: "18:15:02 UTC", status: "down", code: "ERR", lat: "8,000 ms", err: "Timed out after 8000ms" },
        { t: "18:14:02 UTC", status: "down", code: "502", lat: "1,412 ms", err: "Expected HTTP 200, got 502" },
      ],
    },
    {
      id: "billing",
      name: "Billing Worker",
      type: "HTTP",
      isPublic: false,
      checkSsl: true,
      target: "https://billing.internal/healthz",
      status: "up",
      statusLabel: "Up",
      uptime: "100.0%",
      latency: "41 ms",
      p95: "58 ms",
      ssl: "9d",
      sslStatus: "warn",
      sslExp: "2027-01-04",
      interval: "60s",
      bars: Array.from({ length: 45 }, () => "up"),
      spark: [42, 39, 44, 41, 40, 45, 43, 38, 41, 42, 40, 41],
      windows: {
        "24h": { uptime: "100.0%", downtime: "0s downtime · 1,440 checks", p95: "58 ms", latMeta: "Avg 41 · P50 40 · P99 74 ms", incs: "0 incidents", mttr: "MTTR n/a · 0 open", failIdx: -1 },
        "7d":  { uptime: "99.99%", downtime: "48s downtime · 10,080 checks", p95: "62 ms", latMeta: "Avg 43 · P50 41 · P99 88 ms", incs: "1 incident", mttr: "MTTR 48s · 0 open", failIdx: -1 },
        "30d": { uptime: "99.98%", downtime: "8m 12s downtime · 43,200 checks", p95: "64 ms", latMeta: "Avg 44 · P50 42 · P99 95 ms", incs: "1 incident", mttr: "MTTR 8m 12s · 0 open", failIdx: -1 },
      },
      logs: [
        { t: "22:44:02 UTC", status: "up", code: "200", lat: "41 ms", err: "OK" },
        { t: "22:43:02 UTC", status: "up", code: "200", lat: "39 ms", err: "OK" },
      ],
    },
    {
      id: "edge",
      name: "Staging Edge Proxy",
      type: "HTTP",
      isPublic: false,
      checkSsl: false,
      target: "http://edge-stg.internal:8080/ping",
      status: "up",
      statusLabel: "Up",
      uptime: "99.80%",
      latency: "28 ms",
      p95: "39 ms",
      ssl: null,
      sslStatus: null,
      sslExp: null,
      interval: "60s",
      bars: Array.from({ length: 45 }, (_, i) => (i === 19 ? "down" : "up")),
      spark: [27, 29, 26, 28, 31, 27, 68, 29, 27, 28, 26, 28],
      windows: {
        "24h": { uptime: "99.80%", downtime: "2m 50s downtime · 1,440 checks", p95: "39 ms", latMeta: "Avg 28 · P50 26 · P99 61 ms", incs: "1 incident", mttr: "MTTR 2m 50s · 0 open", failIdx: 6 },
        "7d":  { uptime: "99.85%", downtime: "15m 02s downtime · 10,080 checks", p95: "44 ms", latMeta: "Avg 29 · P50 27 · P99 72 ms", incs: "1 incident", mttr: "MTTR 15m 02s · 0 open", failIdx: 6 },
        "30d": { uptime: "99.92%", downtime: "34m 10s downtime · 43,200 checks", p95: "41 ms", latMeta: "Avg 28 · P50 27 · P99 68 ms", incs: "2 incidents", mttr: "MTTR 17m 05s · 0 open", failIdx: 6 },
      },
      logs: [
        { t: "22:44:02 UTC", status: "up",   code: "200", lat: "28 ms",  err: "OK" },
        { t: "14:12:02 UTC", status: "down", code: "503", lat: "614 ms", err: "Expected HTTP 200, got 503" },
      ],
    },
    {
      id: "backup",
      name: "Nightly Postgres Backup",
      type: "Heartbeat",
      isPublic: false,
      checkSsl: false,
      target: "https://status.example.com/api/ping/hb_9f3a...",
      status: "up",
      statusLabel: "Up",
      uptime: "96.67%",
      latency: "ping 4m ago",
      p95: "Grace 15m",
      ssl: null,
      sslStatus: null,
      sslExp: null,
      interval: "24h + 15m",
      bars: Array.from({ length: 30 }, (_, i) => (i === 21 ? "down" : i === 13 ? "warn" : "teal")),
      spark: [],
      windows: {
        "24h": { uptime: "100.0%", downtime: "0 missed · 1 / 1 on time", p95: "24h + 15m", latMeta: "Interval 86,400s · Grace 900s", incs: "4m ago", mttr: "Next due in 23h 56m", failIdx: -1 },
        "7d":  { uptime: "100.0%", downtime: "0 missed · 7 / 7 on time", p95: "24h + 15m", latMeta: "Interval 86,400s · Grace 900s", incs: "4m ago", mttr: "Next due in 23h 56m", failIdx: -1 },
        "30d": { uptime: "96.67%", downtime: "1 missed · 29 / 30 on time", p95: "24h + 15m", latMeta: "Interval 86,400s · Grace 900s", incs: "4m ago", mttr: "Next due in 23h 56m", failIdx: -1 },
      },
      logs: [
        { t: "22:40:10 UTC", status: "up",   code: "PING", lat: "", err: "Heartbeat received on schedule" },
        { t: "Dec 19 22:58", status: "down", code: "PING", lat: "", err: "Missed expected heartbeat (86400s + 900s grace)" },
      ],
    },
  ];

  const DEPLOY_SNIPPETS = {
    cloudflare: {
      note: "Recommended ($0/month). Runs at the Cloudflare edge with D1 SQLite and built-in Cron Triggers.",
      code: `git clone https://github.com/laranjeirajulianoo/toudai.git
cd toudai
pnpm install
npx wrangler d1 create toudai-db
# Paste the returned database_id into wrangler.toml
pnpm run db:migrate:remote
pnpm run deploy
openssl rand -base64 36 | npx wrangler secret put ADMIN_TOKEN`,
    },
    docker: {
      note: "Runs on Node.js Alpine LTS as non-root USER node with read_only rootfs and a built-in HEALTHCHECK.",
      code: `git clone https://github.com/laranjeirajulianoo/toudai.git
cd toudai
ADMIN_TOKEN="$(openssl rand -base64 36)" docker compose up -d --build
# Open http://localhost:8787/ and http://localhost:8787/admin`,
    },
    node: {
      note: "Zero external database required. Uses Node.js 22.13+ built-in node:sqlite and a ~200 KB bundle.",
      code: `git clone https://github.com/laranjeirajulianoo/toudai.git
cd toudai
pnpm install
pnpm run build:node
ADMIN_TOKEN="$(openssl rand -base64 36)" pnpm run start:node`,
    },
    local: {
      note: "Local Cloudflare Workers + D1 simulator with hot reload via Wrangler.",
      code: `git clone https://github.com/laranjeirajulianoo/toudai.git
cd toudai
pnpm install
cp .env.example .dev.vars
pnpm run db:migrate:local
pnpm run dev`,
    },
  };

  let activeThemeId = "instrument";
  let activeMode = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  let activeView = "status";
  let openServiceId = "api";
  let adminMonitorId = null;
  let adminWindow = "24h";
  let adminLogFilter = "all";
  let activeDeploy = "cloudflare";

  const presetStrip = document.getElementById("preset-strip");
  const previewCanvas = document.getElementById("preview-canvas");
  const windowUrl = document.getElementById("window-url");
  const windowThemeNote = document.getElementById("window-theme-note");
  const modeLightBtn = document.getElementById("mode-light");
  const modeDarkBtn = document.getElementById("mode-dark");
  const viewTabs = document.querySelectorAll("[data-view]");
  const deployTabs = document.querySelectorAll("[data-deploy]");
  const deployNote = document.getElementById("deploy-note");
  const deployCode = document.getElementById("deploy-code");
  const copyDeployBtn = document.getElementById("copy-deploy-btn");
  const pageThemeToggle = document.getElementById("page-theme-toggle");

  // Page light/dark toggle (also syncs adaptive preview mode)
  pageThemeToggle.addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    localStorage.setItem("toudai_site_theme", next);
    activeMode = next;
    applyPreviewTokens();
  });

  // Mobile sidebar drawer
  const sidebar = document.getElementById("site-sidebar");
  const openBtn = document.getElementById("sidebar-toggle");
  const closeBtn = document.getElementById("sidebar-close");
  const backdrop = document.getElementById("sidebar-backdrop");

  function setDrawerOpen(open) {
    if (!sidebar || !openBtn) return;
    sidebar.classList.toggle("open", open);
    openBtn.setAttribute("aria-expanded", String(open));
    if (backdrop) backdrop.hidden = !open;
    document.body.classList.toggle("drawer-open", open);
  }

  if (openBtn && sidebar) {
    openBtn.addEventListener("click", () => setDrawerOpen(!sidebar.classList.contains("open")));
    if (closeBtn) closeBtn.addEventListener("click", () => setDrawerOpen(false));
    if (backdrop) backdrop.addEventListener("click", () => setDrawerOpen(false));
    sidebar.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => setDrawerOpen(false));
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && sidebar.classList.contains("open")) {
        setDrawerOpen(false);
        openBtn.focus();
      }
    });
  }

  function buildSparkline(points) {
    if (!points || points.length < 2) return "";
    const min = Math.min(...points);
    const max = Math.max(...points);
    const span = max - min || 1;
    const coords = points
      .map((val, idx) => {
        const x = (idx / (points.length - 1)) * 212 + 4;
        const y = 27 - ((val - min) / span) * 20;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(" ");

    return `<svg class="pv-spark" viewBox="0 0 220 32" fill="none" aria-hidden="true">
      <polyline points="${coords}" stroke="var(--pv-teal)" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
    </svg>`;
  }

  function buildDetailLatencyChart(points, failIdx) {
    const W = 640;
    const H = 92;
    const maxVal = Math.max(...points, 80) * 1.15;
    const pts = points.map((v, i) => {
      const x = 8 + (i / (points.length - 1)) * (W - 16);
      const y = H - 10 - (v / maxVal) * (H - 22);
      return { x, y };
    });
    const line = "M " + pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" L ");
    const area = `${line} L ${(W - 8).toFixed(1)},${H - 10} L 8,${H - 10} Z`;
    const p95Y = (H - 10 - 0.62 * (H - 22)).toFixed(1);
    const dot =
      failIdx >= 0 && pts[failIdx]
        ? `<circle cx="${pts[failIdx].x.toFixed(1)}" cy="${pts[failIdx].y.toFixed(1)}" r="4" fill="var(--pv-down)" />`
        : "";
    return `<svg class="pv-lat-svg" viewBox="0 0 ${W} ${H}" fill="none" aria-hidden="true">
      <line x1="8" y1="16" x2="${W - 8}" y2="16" stroke="var(--pv-border)" stroke-width="1" />
      <line x1="8" y1="49" x2="${W - 8}" y2="49" stroke="var(--pv-border)" stroke-width="1" />
      <line x1="8" y1="${H - 10}" x2="${W - 8}" y2="${H - 10}" stroke="var(--pv-border)" stroke-width="1" />
      <line x1="8" y1="${p95Y}" x2="${W - 8}" y2="${p95Y}" stroke="var(--pv-accent)" stroke-width="1.2" stroke-dasharray="4 4" />
      <path d="${area}" fill="color-mix(in srgb, var(--pv-teal) 14%, transparent)" />
      <path d="${line}" stroke="var(--pv-teal)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" />
      ${dot}
    </svg>`;
  }

  function applyPreviewTokens() {
    const theme = THEMES.find((t) => t.id === activeThemeId) || THEMES[0];
    const effectiveMode = theme.mode === "dark" ? "dark" : activeMode;
    const tokens = theme[effectiveMode] || theme.dark;

    previewCanvas.style.setProperty("--pv-bg", tokens.bg);
    previewCanvas.style.setProperty("--pv-surface", tokens.surface);
    previewCanvas.style.setProperty("--pv-surface-subtle", tokens.surface_subtle);
    previewCanvas.style.setProperty("--pv-border", tokens.border);
    previewCanvas.style.setProperty("--pv-text", tokens.text);
    previewCanvas.style.setProperty("--pv-text-secondary", tokens.text_secondary);
    previewCanvas.style.setProperty("--pv-accent", tokens.accent);
    previewCanvas.style.setProperty("--pv-accent-fg", tokens.accent_fg);
    previewCanvas.style.setProperty("--pv-teal", tokens.teal);
    previewCanvas.style.setProperty("--pv-up", tokens.up);
    previewCanvas.style.setProperty("--pv-down", tokens.down);
    previewCanvas.style.setProperty("--pv-warn", tokens.warn);
    previewCanvas.style.setProperty("--pv-radius", tokens.radius);

    const isDarkOnly = theme.mode === "dark";
    modeLightBtn.disabled = isDarkOnly;
    modeLightBtn.classList.toggle("active", !isDarkOnly && effectiveMode === "light");
    modeDarkBtn.classList.toggle("active", effectiveMode === "dark");

    const modeLabel = isDarkOnly ? "Dark-only" : effectiveMode === "dark" ? "Dark" : "Light";
    windowThemeNote.textContent = `${theme.name} · ${modeLabel}`;
    if (activeView === "admin") {
      windowUrl.textContent = adminMonitorId
        ? `https://status.example.com/admin#monitor/${adminMonitorId}`
        : "https://status.example.com/admin";
    } else {
      windowUrl.textContent = "https://status.example.com/";
    }
  }

  function renderPresetButtons() {
    const shortNames = {
      instrument: "Instrument",
      corporate: "Corporate",
      catppuccin: "Catppuccin",
      dracula: "Dracula",
      "tokyo-night": "Tokyo Night",
    };

    presetStrip.innerHTML = THEMES.map((theme) => {
      const swatches = theme.swatches
        .map((hex) => `<span class="swatch" style="background:${hex}"></span>`)
        .join("");
      const active = theme.id === activeThemeId ? " active" : "";
      return `<button class="preset-btn${active}" type="button" data-preset="${theme.id}" aria-pressed="${theme.id === activeThemeId}" title="${theme.name}">
        <span class="swatches" aria-hidden="true">${swatches}</span>
        <span>${shortNames[theme.id] || theme.name}</span>
      </button>`;
    }).join("");

    presetStrip.querySelectorAll("[data-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeThemeId = btn.dataset.preset;
        renderPresetButtons();
        applyPreviewTokens();
      });
    });
  }

  function renderStatusPreview() {
    const publicServices = SERVICES.filter((s) => s.isPublic || s.id === "backup");
    const rowsHtml = publicServices.map((svc) => {
      const isOpen = svc.id === openServiceId;
      const barsHtml = svc.bars
        .map((state) => `<span class="pv-bar ${state === "teal" ? "up" : state}"></span>`)
        .join("");
      return `<div class="pv-svc${isOpen ? " open" : ""}" data-svc="${svc.id}">
        <button class="pv-svc-head" type="button" aria-expanded="${isOpen}">
          <div class="pv-svc-top">
            <span class="pv-svc-name">
              <span class="pv-dot ${svc.status}" aria-hidden="true"></span>
              <span>${svc.name}</span>
              <span class="pv-svc-type mono">${svc.type}</span>
            </span>
            <span class="pv-svc-right num">
              <span>${svc.uptime}</span>
              <span>${svc.latency}</span>
              <span class="pv-chevron" aria-hidden="true">▸</span>
            </span>
          </div>
          <div class="pv-bars" aria-hidden="true">${barsHtml}</div>
        </button>
        <div class="pv-svc-detail">
          <div class="pv-stats num">
            <div>
              <span class="pv-stat-k">Target</span>
              <span class="pv-stat-v mono">${svc.target}</span>
            </div>
            <div>
              <span class="pv-stat-k">p95 / Window</span>
              <span class="pv-stat-v">${svc.p95}</span>
            </div>
            ${svc.ssl ? `<div><span class="pv-stat-k">SSL Cert</span><span class="pv-stat-v">${svc.ssl} left</span></div>` : ""}
          </div>
          ${buildSparkline(svc.spark)}
        </div>
      </div>`;
    }).join("");

    previewCanvas.innerHTML = `<div class="pv-shell">
      <div class="pv-topbar">
        <span class="pv-brand">
          <svg width="28" height="28" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="0.75" y="0.75" width="22.5" height="22.5" rx="5.5" fill="var(--pv-surface-subtle, #171A18)" stroke="#2F3733" stroke-width="1"/>
            <path d="M10.4 6.9L20.6 4.1V12.3L10.4 9.5Z" fill="var(--pv-accent, #F26430)" fill-opacity="0.22"/>
            <path d="M10.4 7.5L20.6 5.6V10.8L10.4 8.9Z" fill="var(--pv-accent, #F26430)" fill-opacity="0.45"/>
            <path d="M8.5 4.2L11.2 6.2H5.8L8.5 4.2Z" fill="var(--pv-text, #F2EFE9)"/>
            <rect x="6.5" y="6.8" width="4" height="2.8" rx="0.6" fill="var(--pv-accent, #F26430)"/>
            <rect x="5.4" y="10.2" width="6.2" height="1.2" rx="0.6" fill="var(--pv-text, #F2EFE9)"/>
            <path d="M6.4 12H10.6L11.1 14.6H5.9L6.4 12Z" fill="var(--pv-text, #F2EFE9)"/>
            <path d="M5.7 15.7H11.3L11.8 18.4H5.2L5.7 15.7Z" fill="var(--pv-text, #F2EFE9)"/>
            <rect x="4" y="19.3" width="16" height="1.5" rx="0.75" fill="var(--pv-teal, #34A89A)"/>
          </svg>
          <span>Acme Systems</span>
          <span class="pv-badge">Status</span>
        </span>
        <span class="pv-pill up"><span class="pv-dot up"></span>99.79% · 90d</span>
      </div>

      <div class="pv-verdict">
        <div class="pv-verdict-top">
          <h3 class="pv-verdict-title">
            <span class="pv-dot up" aria-hidden="true"></span>
            All Systems Operational
          </h3>
          <span class="pv-pill up">2 / 2 public healthy</span>
        </div>
        <div class="pv-verdict-meta num">
          <span>Public monitors: <strong>2 active</strong></span>
          <span>Avg latency: <strong>94 ms</strong></span>
          <span>Last check: <strong>12s ago</strong></span>
        </div>
      </div>

      <div class="pv-group-label">
        <span>Production Services</span>
        <span>90-day uptime strip</span>
      </div>
      <div class="pv-panel">${rowsHtml}</div>
    </div>`;

    previewCanvas.querySelectorAll(".pv-svc-head").forEach((btn) => {
      btn.addEventListener("click", () => {
        const svcId = btn.closest(".pv-svc").dataset.svc;
        openServiceId = openServiceId === svcId ? null : svcId;
        renderPreview();
      });
    });
  }

  function renderAdminDetailPreview(svc) {
    const isHb = svc.type === "Heartbeat";
    const w = svc.windows[adminWindow] || svc.windows["24h"];
    const filteredLogs = adminLogFilter === "errors" ? svc.logs.filter((l) => l.status === "down") : svc.logs;
    const errCount = svc.logs.filter((l) => l.status === "down").length;

    const kpis = isHb
      ? `
        <div class="pv-kpi">
          <div class="pv-kpi-top"><span class="pv-kpi-k">On-Time · ${adminWindow}</span></div>
          <div class="pv-kpi-v num">${w.uptime}</div>
          <div class="pv-kpi-m num">${w.downtime}</div>
        </div>
        <div class="pv-kpi">
          <div class="pv-kpi-top"><span class="pv-kpi-k">Cadence + Grace</span></div>
          <div class="pv-kpi-v num">${w.p95}</div>
          <div class="pv-kpi-m num">${w.latMeta}</div>
        </div>
        <div class="pv-kpi">
          <div class="pv-kpi-top"><span class="pv-kpi-k">Last Check-in</span></div>
          <div class="pv-kpi-v num">${w.incs}</div>
          <div class="pv-kpi-m num">${w.mttr}</div>
        </div>`
      : `
        <div class="pv-kpi">
          <div class="pv-kpi-top"><span class="pv-kpi-k">Uptime · ${adminWindow}</span></div>
          <div class="pv-kpi-v num">${w.uptime}</div>
          <div class="pv-kpi-m num">${w.downtime}</div>
        </div>
        <div class="pv-kpi">
          <div class="pv-kpi-top"><span class="pv-kpi-k">Latency · P95</span></div>
          <div class="pv-kpi-v num">${w.p95}</div>
          <div class="pv-kpi-m num">${w.latMeta}</div>
        </div>
        <div class="pv-kpi">
          <div class="pv-kpi-top"><span class="pv-kpi-k">Incidents &amp; MTTR</span></div>
          <div class="pv-kpi-v num">${w.incs}</div>
          <div class="pv-kpi-m num">${w.mttr}</div>
        </div>
        ${
          svc.checkSsl && svc.ssl
            ? `<div class="pv-kpi">
                <div class="pv-kpi-top"><span class="pv-kpi-k">SSL Certificate</span></div>
                <div class="pv-kpi-v num">${svc.ssl}</div>
                <div class="pv-kpi-m num">Exp. ${svc.sslExp}</div>
              </div>`
            : ""
        }`;

    const barsHtml = svc.bars.map((st) => `<span class="pv-avail-bar ${st}"></span>`).join("");
    const hbCurlHtml = isHb
      ? `<div class="pv-card">
          <div class="pv-card-head"><span>Heartbeat Ping Command</span><span class="pv-card-sub">GET or POST resets deadline</span></div>
          <div class="pv-curl-box mono"><span>curl -fsS -m 10 ${svc.target}</span></div>
        </div>`
      : "";
    const latChartHtml = !isHb
      ? `<div class="pv-card">
          <div class="pv-card-head">
            <span>Response Latency (ms)</span>
            <span class="pv-card-sub mono">— Latency &nbsp; ⋯ P95 ${w.p95}</span>
          </div>
          ${buildDetailLatencyChart(svc.spark, w.failIdx)}
        </div>`
      : "";

    const logRows = filteredLogs.length
      ? filteredLogs
          .map(
            (l) => `<tr>
              <td class="mono num" style="color:var(--pv-text-secondary)">${l.t}</td>
              <td><span class="pv-code-pill ${l.status} mono">${l.code}</span></td>
              <td class="mono num" style="text-align:right">${l.lat}</td>
              <td class="${l.status === "down" ? "pv-err-txt mono" : ""}">${l.err}</td>
            </tr>`,
          )
          .join("")
      : `<tr><td colspan="4" style="color:var(--pv-text-secondary)">No errors in this sample window.</td></tr>`;

    return `
      <div class="pv-crumb">
        <button type="button" class="pv-crumb-back" id="pv-back-btn">← Monitors</button>
        <span>/</span>
        <span>${svc.name}</span>
      </div>
      <div class="pv-detail-head">
        <div>
          <div class="pv-detail-title">
            <span class="pv-dot ${svc.status}" aria-hidden="true"></span>
            <h3>${svc.name}</h3>
            ${svc.isPublic ? '<span class="pv-badge">Public</span>' : '<span class="pv-private-badge">Private</span>'}
            <span class="pv-svc-type mono">${svc.type.toUpperCase()}</span>
          </div>
          <div class="pv-detail-sub mono">${svc.target}</div>
        </div>
        <div class="pv-seg" role="group" aria-label="Preview time window">
          ${["24h", "7d", "30d"]
            .map((wk) => `<button type="button" class="pv-seg-btn${adminWindow === wk ? " active" : ""}" data-pv-win="${wk}">${wk}</button>`)
            .join("")}
        </div>
      </div>
      <div class="pv-kpi-grid">${kpis}</div>
      ${hbCurlHtml}
      <div class="pv-card">
        <div class="pv-card-head">
          <span>${isHb ? "Check-in Regularity" : "Availability Strip"} · ${adminWindow}</span>
          <span class="pv-card-sub mono num">${w.uptime}</span>
        </div>
        <div class="pv-avail-bars">${barsHtml}</div>
      </div>
      ${latChartHtml}
      <div class="pv-card" style="padding:0;overflow:hidden;margin-bottom:0">
        <div class="pv-card-head" style="padding:10px 12px;margin:0;border-bottom:1px solid var(--pv-border)">
          <span>Recent Check Logs (raw)</span>
          <div class="pv-seg" role="group" aria-label="Preview log filter">
            <button type="button" class="pv-seg-btn${adminLogFilter === "all" ? " active" : ""}" data-pv-log="all">All (${svc.logs.length})</button>
            <button type="button" class="pv-seg-btn${adminLogFilter === "errors" ? " active" : ""}" data-pv-log="errors">Errors (${errCount})</button>
          </div>
        </div>
        <table class="pv-table" style="border:none;border-radius:0">
          <tbody>${logRows}</tbody>
        </table>
      </div>`;
  }

  function renderAdminPreview() {
    const activeSvc = adminMonitorId ? SERVICES.find((s) => s.id === adminMonitorId) : null;
    const mainHtml = activeSvc
      ? renderAdminDetailPreview(activeSvc)
      : (() => {
          const tableRows = SERVICES.map(
            (svc) => `<tr class="pv-row-click" data-open-mon="${svc.id}">
              <td>
                <div class="pv-mon-name-row">
                  <button type="button" class="pv-mon-open" data-open-mon="${svc.id}">${svc.name}</button>
                  ${svc.isPublic ? "" : '<span class="pv-private-badge">Private</span>'}
                </div>
                <span class="pv-url-sub mono">${svc.target}</span>
              </td>
              <td><span class="pv-svc-type mono">${svc.type.toUpperCase()}</span></td>
              <td><span class="pv-pill ${svc.status}"><span class="pv-dot ${svc.status}"></span>${svc.statusLabel}</span></td>
              <td class="num mono" style="text-align:right">${svc.uptime}</td>
              <td class="num mono" style="text-align:right;color:var(--pv-text-secondary)">${svc.latency}</td>
              <td>${svc.ssl ? `<span class="pv-ssl-badge ${svc.sslStatus} mono num">${svc.ssl}</span>` : ""}</td>
            </tr>`,
          ).join("");

          return `
            <div class="pv-admin-head">
              <div>
                <h3>Monitors</h3>
                <span class="pv-url-sub">Click any row to inspect 24h/7d/30d metrics &amp; raw check logs</span>
              </div>
              <span class="pv-btn-accent">+ New Monitor</span>
            </div>
            <table class="pv-table">
              <thead>
                <tr>
                  <th>Monitor</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th style="text-align:right">Uptime 24h</th>
                  <th style="text-align:right">Latency</th>
                  <th>SSL</th>
                </tr>
              </thead>
              <tbody>${tableRows}</tbody>
            </table>`;
        })();

    previewCanvas.innerHTML = `<div class="pv-admin">
      <aside class="pv-sidebar" aria-label="Admin navigation preview">
        <div class="pv-side-item active"><span>Monitors</span><span class="pv-side-count num">${SERVICES.length}</span></div>
        <div class="pv-side-item"><span>Incidents</span><span class="pv-side-count num">1</span></div>
        <div class="pv-side-item"><span>Alert Channels</span><span class="pv-side-count num">2</span></div>
        <div class="pv-side-item"><span>Appearance</span></div>
      </aside>
      <div class="pv-admin-main">${mainHtml}</div>
    </div>`;

    previewCanvas.querySelectorAll("[data-open-mon]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.stopPropagation();
        adminMonitorId = el.dataset.openMon;
        adminLogFilter = "all";
        renderPreview();
      });
    });
    const backBtn = previewCanvas.querySelector("#pv-back-btn");
    if (backBtn) {
      backBtn.addEventListener("click", () => {
        adminMonitorId = null;
        renderPreview();
      });
    }
    previewCanvas.querySelectorAll("[data-pv-win]").forEach((btn) => {
      btn.addEventListener("click", () => {
        adminWindow = btn.dataset.pvWin;
        renderPreview();
      });
    });
    previewCanvas.querySelectorAll("[data-pv-log]").forEach((btn) => {
      btn.addEventListener("click", () => {
        adminLogFilter = btn.dataset.pvLog;
        renderPreview();
      });
    });
  }

  function renderPreview() {
    applyPreviewTokens();
    if (activeView === "admin") {
      renderAdminPreview();
    } else {
      renderStatusPreview();
    }
  }

  viewTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      activeView = tab.dataset.view;
      viewTabs.forEach((el) => {
        const selected = el.dataset.view === activeView;
        el.classList.toggle("active", selected);
        el.setAttribute("aria-selected", String(selected));
      });
      renderPreview();
    });
  });

  modeLightBtn.addEventListener("click", () => {
    activeMode = "light";
    applyPreviewTokens();
  });

  modeDarkBtn.addEventListener("click", () => {
    activeMode = "dark";
    applyPreviewTokens();
  });

  // Deploy tabs
  function renderDeploy() {
    const snippet = DEPLOY_SNIPPETS[activeDeploy] || DEPLOY_SNIPPETS.cloudflare;
    deployNote.textContent = snippet.note;
    deployCode.textContent = snippet.code;
  }

  deployTabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      activeDeploy = tab.dataset.deploy;
      deployTabs.forEach((el) => {
        const selected = el.dataset.deploy === activeDeploy;
        el.classList.toggle("active", selected);
        el.setAttribute("aria-selected", String(selected));
      });
      renderDeploy();
    });
  });

  copyDeployBtn.addEventListener("click", async () => {
    const text = deployCode.textContent || "";
    try {
      await navigator.clipboard.writeText(text);
      copyDeployBtn.textContent = "Copied";
      setTimeout(() => {
        copyDeployBtn.textContent = "Copy commands";
      }, 1600);
    } catch {
      copyDeployBtn.textContent = "Select & copy";
      setTimeout(() => {
        copyDeployBtn.textContent = "Copy commands";
      }, 1600);
    }
  });

  renderPresetButtons();
  renderPreview();
  renderDeploy();
})();
