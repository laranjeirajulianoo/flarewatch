(() => {
  // Official theme tokens mirrored directly from themes/*.json
  const THEMES = [
    {
      id: "instrument",
      name: "Instrument",
      mode: "adaptive",
      swatches: ["#f5f3ee", "#101211", "#c2410c", "#14534b"],
      light: {
        bg: "#f5f3ee",
        surface: "#fdfcfa",
        surface_subtle: "#ece8df",
        border: "#ddd7ca",
        text: "#171614",
        text_secondary: "#57534b",
        accent: "#c2410c",
        accent_fg: "#ffffff",
        teal: "#14534b",
        up: "#15803d",
        down: "#c82829",
        warn: "#b45309",
        radius: "9px",
      },
      dark: {
        bg: "#101211",
        surface: "#171a18",
        surface_subtle: "#1f2421",
        border: "#2a302c",
        text: "#f2efe9",
        text_secondary: "#a6a298",
        accent: "#f26430",
        accent_fg: "#111111",
        teal: "#2a8c7e",
        up: "#34d399",
        down: "#f87171",
        warn: "#fbbf24",
        radius: "9px",
      },
    },
    {
      id: "corporate",
      name: "Corporate Slate",
      mode: "adaptive",
      swatches: ["#f8fafc", "#0f172a", "#2563eb", "#0284c7"],
      light: {
        bg: "#f8fafc",
        surface: "#ffffff",
        surface_subtle: "#f1f5f9",
        border: "#e2e8f0",
        text: "#0f172a",
        text_secondary: "#475569",
        accent: "#2563eb",
        accent_fg: "#ffffff",
        teal: "#0284c7",
        up: "#16a34a",
        down: "#dc2626",
        warn: "#d97706",
        radius: "8px",
      },
      dark: {
        bg: "#0b1120",
        surface: "#0f172a",
        surface_subtle: "#1e293b",
        border: "#263248",
        text: "#f8fafc",
        text_secondary: "#94a3b8",
        accent: "#3b82f6",
        accent_fg: "#ffffff",
        teal: "#38bdf8",
        up: "#22c55e",
        down: "#f87171",
        warn: "#fbbf24",
        radius: "8px",
      },
    },
    {
      id: "catppuccin",
      name: "Catppuccin Mocha",
      mode: "dark",
      swatches: ["#1e1e2e", "#313244", "#fab387", "#94e2d5"],
      dark: {
        bg: "#1e1e2e",
        surface: "#252538",
        surface_subtle: "#313244",
        border: "#45475a",
        text: "#cdd6f4",
        text_secondary: "#a6adc8",
        accent: "#fab387",
        accent_fg: "#11111b",
        teal: "#94e2d5",
        up: "#a6e3a1",
        down: "#f38ba8",
        warn: "#f9e2af",
        radius: "10px",
      },
    },
    {
      id: "dracula",
      name: "Dracula",
      mode: "dark",
      swatches: ["#282a36", "#343746", "#bd93f9", "#50fa7b"],
      dark: {
        bg: "#282a36",
        surface: "#2f3241",
        surface_subtle: "#3a3e52",
        border: "#44475a",
        text: "#f8f8f2",
        text_secondary: "#b6b8cc",
        accent: "#bd93f9",
        accent_fg: "#191a21",
        teal: "#8be9fd",
        up: "#50fa7b",
        down: "#ff5555",
        warn: "#ffb86c",
        radius: "8px",
      },
    },
    {
      id: "tokyo-night",
      name: "Tokyo Night",
      mode: "dark",
      swatches: ["#1a1b26", "#24283b", "#7aa2f7", "#73daca"],
      dark: {
        bg: "#1a1b26",
        surface: "#1f2335",
        surface_subtle: "#292e42",
        border: "#343b58",
        text: "#c0caf5",
        text_secondary: "#8c96be",
        accent: "#7aa2f7",
        accent_fg: "#15161e",
        teal: "#73daca",
        up: "#9ece6a",
        down: "#f7768e",
        warn: "#e0af68",
        radius: "8px",
      },
    },
  ];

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
      code: `git clone https://github.com/laranjeirajulianoo/flarewatch.git
cd flarewatch
pnpm install
npx wrangler d1 create flarewatch-db
# Paste the returned database_id into wrangler.toml
pnpm run db:migrate:remote
pnpm run deploy
openssl rand -base64 36 | npx wrangler secret put ADMIN_TOKEN`,
    },
    docker: {
      note: "Runs on Node.js Alpine LTS as non-root USER node with read_only rootfs and a built-in HEALTHCHECK.",
      code: `git clone https://github.com/laranjeirajulianoo/flarewatch.git
cd flarewatch
ADMIN_TOKEN="$(openssl rand -base64 36)" docker compose up -d --build
# Open http://localhost:8787/ and http://localhost:8787/admin`,
    },
    node: {
      note: "Zero external database required. Uses Node.js 22.13+ built-in node:sqlite and a ~128 KB bundle.",
      code: `git clone https://github.com/laranjeirajulianoo/flarewatch.git
cd flarewatch
pnpm install
pnpm run build:node
ADMIN_TOKEN="$(openssl rand -base64 36)" pnpm run start:node`,
    },
    local: {
      note: "Local Cloudflare Workers + D1 simulator with hot reload via Wrangler.",
      code: `git clone https://github.com/laranjeirajulianoo/flarewatch.git
cd flarewatch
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
    localStorage.setItem("fw_site_theme", next);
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
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="2" y="2" width="20" height="20" rx="5" fill="#171a18" stroke="#2d3330" stroke-width="1.2"/>
            <path d="M5.5 13h3.2l2-5 2.6 8 2-4.2 1.2 1.2h2" stroke="var(--pv-accent)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            <circle cx="18.2" cy="6.2" r="1.7" fill="var(--pv-teal)"/>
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
