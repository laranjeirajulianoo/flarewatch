import { type Locale, stringsFor } from "../i18n/index.js";
import { escapeHtml } from "../security.js";
import { ICONS, LOGO_SVG_SM, renderBrandMark, renderFaviconLink, THEME_SCRIPT, type ThemeStylePayload } from "./shared.js";
import { DESIGN_CSS } from "./styles.js";

export function renderStatusPage(
  siteTitle: string,
  theme?: ThemeStylePayload,
  logoUrl?: string | null,
  hideAdminLink = false,
  locale: Locale = "en",
): string {
  const t = stringsFor(locale);
  const safeTitle = escapeHtml(siteTitle);
  return `<!doctype html>
<html lang="${locale}">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle}</title>
  ${renderFaviconLink(logoUrl)}
  <meta name="description" content="${t.metaDescription}" />
  <script>${THEME_SCRIPT}</script>
  <style>${DESIGN_CSS}</style>
  ${theme?.css ? `<style id="theme-override">${theme.css}</style>` : ""}
</head>
<body>
  <main class="status-shell">
    <header class="topbar">
      <div class="brand">${renderBrandMark(logoUrl, siteTitle)}<span>${safeTitle}</span></div>
      <div style="display:flex;gap:6px">
        ${
          !theme?.forcedMode
            ? `<button class="btn-icon theme-btn" type="button" onclick="toggleTheme()" title="${t.toggleTheme}" aria-label="${t.toggleTheme}">
          <span class="ic-sun">${ICONS.sun}</span>
          <span class="ic-moon">${ICONS.moon}</span>
        </button>`
            : ""
        }
        ${!hideAdminLink ? `<a class="btn-icon" href="/admin" title="${t.adminDashboard}" aria-label="${t.adminDashboard}">${ICONS.sliders}</a>` : ""}
      </div>
    </header>

    <section id="verdict" class="verdict">
      <div class="verdict-top">
        <h1 class="verdict-title"><span class="dot"></span><span>${t.loadingStatus}</span></h1>
      </div>
    </section>

    <div class="group-label"><span>${t.services}</span></div>
    <section id="services" class="panel">
      <div style="padding:20px;color:var(--text-muted)">${t.loadingMonitors}</div>
    </section>

    <div class="group-label"><span>${t.recentIncidents}</span></div>
    <section id="incidents" class="panel">
      <div style="padding:16px 20px;color:var(--text-muted)">${t.loading}</div>
    </section>

    <footer class="credit-footer">
      <a href="https://laranjeirajulianoo.github.io/toudai/" target="_blank" rel="noopener">
        ${LOGO_SVG_SM}<span>${t.poweredBy}</span>
      </a>
    </footer>
  </main>

  <script>
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const IC_GLOBE = ${JSON.stringify(ICONS.globe)};
    const IC_HB = ${JSON.stringify(ICONS.heartPulse)};
    const IC_SHIELD = ${JSON.stringify(ICONS.shield)};
    const L = ${JSON.stringify(t).replace(/<\//g, "<\\/")};
    const fmt = (tpl, vars) => tpl.replace(/\\{(\\w+)\\}/g, (_, k) => vars[k] ?? '');

    const fmtAgo = (ts) => {
      if (!ts) return L.never;
      const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      if (sec < 60) return fmt(L.agoTemplate, { v: sec + 's' });
      if (sec < 3600) return fmt(L.agoTemplate, { v: Math.floor(sec / 60) + 'm' });
      if (sec < 86400) return fmt(L.agoTemplate, { v: Math.floor(sec / 3600) + 'h' });
      return fmt(L.agoTemplate, { v: Math.floor(sec / 86400) + 'd' });
    };
    const fmtDuration = (ms) => {
      const s = Math.max(1, Math.floor(ms / 1000));
      const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), rem = s % 60;
      if (d > 0) return d + 'd ' + h + 'h';
      if (h > 0) return h + 'h ' + m + 'm';
      if (m > 0) return m + 'm ' + rem + 's';
      return rem + 's';
    };

    function renderSparkline(history) {
      const pts = (history || [])
        .filter((h) => h.status === 'up')
        .map((h) => h.latency_ms)
        .filter((v) => typeof v === 'number' && Number.isFinite(v));
      if (pts.length < 2) return '';
      const w = 360, h = 40, pad = 4;
      const min = Math.min(...pts), max = Math.max(...pts), span = Math.max(1, max - min);
      const coords = pts.map((v, i) => [
        (pad + (i / (pts.length - 1)) * (w - pad * 2)).toFixed(1),
        (h - pad - ((v - min) / span) * (h - pad * 2)).toFixed(1)
      ]);
      const line = coords.map((p) => p.join(',')).join(' ');
      const area = line + ' ' + (w - pad) + ',' + (h - pad) + ' ' + pad + ',' + (h - pad);
      return '<svg class="spark-svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' +
        '<polygon points="' + area + '" fill="var(--teal)" fill-opacity="0.14" />' +
        '<polyline points="' + line + '" fill="none" stroke="var(--teal)" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" />' +
      '</svg>';
    }

    const openIds = new Set();
    window.toggleRow = (id) => {
      if (openIds.has(id)) openIds.delete(id);
      else openIds.add(id);
      const el = document.getElementById('svc-' + id);
      if (el) el.classList.toggle('open', openIds.has(id));
    };

    const fmtDateTimeTz = (ts) => new Date(ts).toLocaleString(undefined, {
      year: '2-digit',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short'
    });

    let hasLoaded = false;
    let isLoading = false;

    function renderLoadError() {
      document.getElementById('verdict').innerHTML =
        '<div class="verdict-top">' +
          '<h1 class="verdict-title"><span class="dot down"></span><span>' + esc(L.statusLoadFailed) + '</span></h1>' +
          '<button class="btn" type="button" onclick="load()">' + esc(L.retry) + '</button>' +
        '</div>';
      document.getElementById('services').innerHTML =
        '<div style="padding:20px;color:var(--text-muted)">' + esc(L.statusLoadFailed) + '</div>';
      document.getElementById('incidents').innerHTML =
        '<div style="padding:16px 20px;color:var(--text-muted)">' + esc(L.statusLoadFailed) + '</div>';
    }

    async function load() {
      if (isLoading) return;
      isLoading = true;
      try {
        const res = await fetch('/api/status');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const data = await res.json();
        if (!data || !Array.isArray(data.monitors) || !Array.isArray(data.incidents)) {
          throw new Error('Invalid status payload');
        }
        const s = data.summary || { total: 0, up: 0, down: 0, avg_uptime_pct: null, avg_latency_ms: null, nearest_ssl_days: null, ssl_warnings: 0 };
        const overall = data.overall || 'pending';
        const hasSslWarn = overall === 'up' && (s.ssl_warnings || 0) > 0;
        const dotCls = hasSslWarn ? 'warn' : overall;
        const labels = {
          up: hasSslWarn ? L.verdictUpSsl : L.verdictUp,
          down: s.down === 1 ? L.verdictDownOne : fmt(L.verdictDownMany, { n: s.down }),
          pending: L.verdictPending
        };

        document.getElementById('verdict').innerHTML =
          '<div class="verdict-top">' +
            '<h1 class="verdict-title"><span class="dot ' + esc(dotCls) + '"></span><span>' + esc(labels[overall] || L.verdictPending) + '</span></h1>' +
            '<span class="num" style="font-size:12px;color:var(--text-muted)">' + esc(L.updated) + ' ' + esc(fmtDateTimeTz(data.generatedAt)) + '</span>' +
          '</div>' +
          '<div class="verdict-meta num">' +
            '<span>' + esc(L.online) + ' <strong>' + s.up + '/' + s.total + '</strong></span>' +
            '<span>' + esc(L.uptime24hLabel) + ' <strong>' + (s.avg_uptime_pct != null ? s.avg_uptime_pct + '%' : '—') + '</strong></span>' +
            '<span>' + esc(L.avgLatency) + ' <strong>' + (s.avg_latency_ms != null ? s.avg_latency_ms + 'ms' : '—') + '</strong></span>' +
            (s.nearest_ssl_days != null ? '<span>SSL <strong style="color:' + (s.nearest_ssl_days <= 14 ? 'var(--warn)' : 'var(--text)') + '">' + s.nearest_ssl_days + 'd</strong></span>' : '') +
          '</div>';

        const svcEl = document.getElementById('services');
        if (!data.monitors.length) {
          svcEl.innerHTML = '<div style="padding:20px;color:var(--text-muted)">' + esc(L.noPublicMonitors) + '</div>';
        } else {
          svcEl.innerHTML = data.monitors.map((m) => {
            const hist = m.history || [];
            const bars = [];
            const pad = Math.max(0, 45 - hist.length);
            for (let i = 0; i < pad; i++) bars.push('<div class="bar"></div>');
            for (const h of hist.slice(-45)) {
              const tip = h.status.toUpperCase() + (h.latency_ms != null ? ' • ' + h.latency_ms + 'ms' : '') + ' • ' + fmtDateTimeTz(h.checked_at);
              bars.push('<div class="bar ' + esc(h.status) + '" title="' + esc(tip) + '"></div>');
            }
            const sslWarn = m.ssl_days_left != null && m.ssl_days_left <= 14
              ? '<span class="pill warn" title="' + esc(L.sslExpiringSoon) + '">' + IC_SHIELD + ' ' + m.ssl_days_left + 'd</span>'
              : '';
            const typeIc = '<span class="svc-type-ic" title="' + (m.type === 'http' ? 'HTTP/HTTPS' : 'Heartbeat') + '">' + (m.type === 'http' ? IC_GLOBE : IC_HB) + '</span>';
            const isOpen = openIds.has(m.id);
            const detailContent = m.type === 'http'
              ? '<div class="detail-grid">' +
                  renderSparkline(hist) +
                  '<div class="stat-row num">' +
                    '<div class="stat-item"><span class="stat-k">' + esc(L.statNow) + '</span><span class="stat-v">' + (m.last_latency_ms != null ? m.last_latency_ms + '<span class="unit">ms</span>' : '—') + '</span></div>' +
                    '<div class="stat-item"><span class="stat-k">' + esc(L.statAvg) + '</span><span class="stat-v">' + (m.avg_latency_ms != null ? m.avg_latency_ms + '<span class="unit">ms</span>' : '—') + '</span></div>' +
                    '<div class="stat-item"><span class="stat-k">P95</span><span class="stat-v">' + (m.p95_latency_ms != null ? m.p95_latency_ms + '<span class="unit">ms</span>' : '—') + '</span></div>' +
                    '<div class="stat-item"><span class="stat-k">SSL</span><span class="stat-v">' + (m.ssl_days_left != null ? m.ssl_days_left + '<span class="unit">d</span>' : '—') + '</span></div>' +
                    '<div class="stat-item"><span class="stat-k">' + esc(L.statChecked) + '</span><span class="stat-v">' + fmtAgo(m.last_checked_at) + '</span></div>' +
                  '</div>' +
                '</div>'
              : '<div class="stat-row num">' +
                  '<div class="stat-item"><span class="stat-k">' + esc(L.statType) + '</span><span class="stat-v">' + esc(L.heartbeat) + '</span></div>' +
                  '<div class="stat-item"><span class="stat-k">' + esc(L.statCadence) + '</span><span class="stat-v">' + m.interval_sec + '<span class="unit">s</span> (+' + m.grace_sec + '<span class="unit">s</span>)</span></div>' +
                  '<div class="stat-item"><span class="stat-k">' + esc(L.statLastPing) + '</span><span class="stat-v">' + fmtAgo(m.last_checked_at) + '</span></div>' +
                '</div>';

            return '<div id="svc-' + esc(m.id) + '" class="svc-row' + (isOpen ? ' open' : '') + '">' +
              '<button class="svc-head" type="button" onclick="toggleRow(\\'' + esc(m.id) + '\\')">' +
                '<div class="svc-top">' +
                  '<span class="svc-name"><span class="dot ' + esc(m.status) + '"></span><span>' + esc(m.name) + '</span>' + typeIc + sslWarn + '</span>' +
                  '<span class="svc-right num">' +
                    '<span title="' + esc(L.uptimeTitle) + '">' + (m.uptime_pct != null ? m.uptime_pct + '%' : '—') + '</span>' +
                    '<span class="svc-chevron">▸</span>' +
                  '</span>' +
                '</div>' +
                '<div class="bars">' + bars.join('') + '</div>' +
                '<div class="bars-axis" style="display:flex;justify-content:space-between;font-size:11px;color:var(--text-muted);margin-top:4px">' +
                  '<span>' + esc(L.oldest) + '</span><span>' + esc(fmt(L.lastChecks, { n: Math.min(45, hist.length || 45) })) + '</span><span>' + esc(L.statNow) + '</span>' +
                '</div>' +
              '</button>' +
              '<div class="svc-detail">' +
                detailContent +
                (m.last_error ? '<div class="err-line">' + esc(m.last_error) + '</div>' : '') +
              '</div>' +
            '</div>';
          }).join('');
        }

        const incEl = document.getElementById('incidents');
        if (!data.incidents.length) {
          incEl.innerHTML = '<div style="padding:16px 20px;color:var(--text-muted)">' + esc(L.noIncidents) + '</div>';
        } else {
          incEl.innerHTML = data.incidents.map((inc) => {
            const dur = inc.resolved_at
              ? fmtDuration(inc.resolved_at - inc.started_at)
              : L.ongoing + ' · ' + fmtDuration(data.generatedAt - inc.started_at);
            return '<div class="inc-row">' +
              '<div class="inc-top">' +
                '<div style="display:flex;align-items:center;gap:8px"><strong>' + esc(inc.monitor_name) + '</strong><span class="pill ' + (inc.resolved_at ? 'up' : 'down') + '">' + (inc.resolved_at ? L.resolved : L.ongoing) + '</span></div>' +
                '<span class="num" style="font-size:12px;color:var(--text-muted)">' + esc(dur) + '</span>' +
              '</div>' +
              '<div class="inc-sub">' + esc(inc.reason || inc.kind) + ' · ' + esc(fmtDateTimeTz(inc.started_at)) + '</div>' +
            '</div>';
          }).join('');
        }
        hasLoaded = true;
      } catch (err) {
        console.error('Failed to load status:', err);
        if (!hasLoaded) renderLoadError();
      } finally {
        isLoading = false;
      }
    }
    load();
    setInterval(load, 30000);
  </script>
</body>
</html>`;
}
