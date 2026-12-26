(() => {
  // Loaded from site-data.js (auto-generated from themes/*.json by scripts/build-site.mjs)
  const THEMES = Array.isArray(window.__TOUDAI_THEMES__) && window.__TOUDAI_THEMES__.length > 0
    ? window.__TOUDAI_THEMES__
    : [];

  const SERVICES = [
    {
      id: "api",
      name: "Core API Gateway",
      type: "HTTPS",
      target: "https://api.example.com/health",
      status: "up",
      statusLabel: "Operational",
      uptime: "99.98%",
      latency: "42 ms",
      p95: "68 ms",
      ssl: "64 days left",
      interval: "60s",
      bars: Array.from({ length: 45 }, (_, i) => (i === 18 ? "warn" : "up")),
      spark: [44, 41, 46, 39, 43, 52, 48, 41, 40, 45, 42, 43],
    },
    {
      id: "web",
      name: "Public Web App",
      type: "HTTPS",
      target: "https://app.example.com",
      status: "up",
      statusLabel: "Operational",
      uptime: "100.0%",
      latency: "118 ms",
      p95: "154 ms",
      ssl: "19 days left",
      interval: "60s",
      bars: Array.from({ length: 45 }, () => "up"),
      spark: [115, 122, 119, 110, 116, 124, 121, 114, 117, 120, 116, 118],
    },
    {
      id: "backup",
      name: "Nightly Postgres Backup",
      type: "Heartbeat",
      target: "/api/ping/hb_9f3a...c21e",
      status: "up",
      statusLabel: "Healthy",
      uptime: "99.40%",
      latency: "Last ping 4h ago",
      p95: "Grace 25h",
      ssl: "N/A",
      interval: "24h",
      bars: Array.from({ length: 45 }, (_, i) => (i === 9 ? "down" : "up")),
      spark: [30, 31, 30, 32, 30, 29, 31, 30, 31, 30, 30, 31],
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
      note: "Zero external database required. Uses Node.js 22.13+ built-in node:sqlite and a ~128 KB bundle.",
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

  function buildSparkline(points) {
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
    windowUrl.textContent =
      activeView === "admin" ? "https://status.example.com/admin" : "https://status.example.com/";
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
    const rowsHtml = SERVICES.map((svc) => {
      const isOpen = svc.id === openServiceId;
      const barsHtml = svc.bars
        .map((state) => `<span class="pv-bar ${state}"></span>`)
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
            <div>
              <span class="pv-stat-k">SSL Cert</span>
              <span class="pv-stat-v">${svc.ssl}</span>
            </div>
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
          <span class="pv-pill up">3 / 3 healthy</span>
        </div>
        <div class="pv-verdict-meta num">
          <span>Monitors: <strong>3 active</strong></span>
          <span>Avg latency: <strong>80 ms</strong></span>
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

  function renderAdminPreview() {
    const tableRows = SERVICES.map(
      (svc) => `<tr>
        <td>
          <strong>${svc.name}</strong>
          <span class="pv-url-sub mono">${svc.target}</span>
        </td>
        <td><span class="pv-svc-type mono">${svc.type}</span></td>
        <td class="num">${svc.interval}</td>
        <td><span class="pv-pill ${svc.status}"><span class="pv-dot ${svc.status}"></span>${svc.statusLabel}</span></td>
      </tr>`
    ).join("");

    previewCanvas.innerHTML = `<div class="pv-admin">
      <aside class="pv-sidebar" aria-label="Admin navigation preview">
        <div class="pv-side-item active"><span>Monitors</span><span class="pv-side-count num">3</span></div>
        <div class="pv-side-item"><span>Incidents</span><span class="pv-side-count num">0</span></div>
        <div class="pv-side-item"><span>Alert Channels</span><span class="pv-side-count num">2</span></div>
        <div class="pv-side-item"><span>Themes &amp; Brand</span></div>
      </aside>
      <div class="pv-admin-main">
        <div class="pv-admin-head">
          <h3>Monitors</h3>
          <span class="pv-btn-accent">+ New Monitor</span>
        </div>
        <table class="pv-table">
          <thead>
            <tr>
              <th>Service</th>
              <th>Type</th>
              <th>Cadence</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </div>`;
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
