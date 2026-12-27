import { ICONS } from "./shared.js";

export interface AdminScriptIcons {
  copyIcon: string;
  editIcon: string;
  pauseIcon: string;
  playIcon: string;
  trashIcon: string;
}

export interface BuiltInThemeMeta {
  id: string;
  name: string;
  mode: string;
  swatches: string[];
  imported: boolean;
}

export function renderAdminScript(icons: AdminScriptIcons, builtInThemeMeta: BuiltInThemeMeta[]): string {
  const { copyIcon, editIcon, pauseIcon, playIcon, trashIcon } = icons;
  return `
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const IC_COPY = ${JSON.stringify(copyIcon)};
    const IC_EDIT = ${JSON.stringify(editIcon)};
    const IC_SHIELD = ${JSON.stringify(ICONS.shield)};
    const IC_PAUSE = ${JSON.stringify(pauseIcon)};
    const IC_PLAY = ${JSON.stringify(playIcon)};
    const IC_TRASH = ${JSON.stringify(trashIcon)};
    const IC_BELL = ${JSON.stringify(ICONS.bell)};
    const IC_CHART = ${JSON.stringify(ICONS.chart)};
    const IC_REFRESH = ${JSON.stringify(ICONS.refresh)};
    const IC_ALERT = ${JSON.stringify(ICONS.alert)};

    const toast = (msg) => {
      const el = document.getElementById('toast');
      el.textContent = msg; el.style.display = 'block';
      setTimeout(() => el.style.display = 'none', 2500);
    };
    window.copyText = async (text, label) => {
      try { await navigator.clipboard.writeText(text); toast(label + ' copied'); }
      catch { toast('Copy failed'); }
    };

    let activeFilter = 'all';
    let monitorsPage = 1;
    let incidentsPage = 1;
    let searchTimer = null;
    let editingMonitorId = null;
    let monitorsCache = [];
    let activeMonitorId = null;
    let activeMonitorData = null;
    let detailWindow = '24h';
    let detailLogFilter = 'all';
    let detailLogsPage = 1;
    let rawHeadersMode = false;

    const isSensitiveHeader = (name) => /(auth|token|key|secret|cookie|password)/i.test(String(name || ''));

    function resetHeaderBuilder() {
      rawHeadersMode = false;
      document.getElementById('headerRows').innerHTML = '';
      document.getElementById('requestHeadersInput').value = '';
      document.getElementById('headerKvWrap').classList.remove('hidden');
      document.getElementById('requestHeadersInput').classList.add('hidden');
      document.getElementById('toggleRawHeadersBtn').textContent = 'Edit raw';
    }

    window.addHeaderRow = (k = '', v = '') => {
      const container = document.getElementById('headerRows');
      const row = document.createElement('div');
      row.className = 'hdr-row';
      row.style.cssText = 'display:grid;grid-template-columns:1fr 1.2fr auto;gap:6px;align-items:center';
      const keyInp = document.createElement('input');
      keyInp.type = 'text';
      keyInp.className = 'mono hdr-k';
      keyInp.placeholder = 'Authorization';
      keyInp.value = k;
      keyInp.setAttribute('aria-label', 'Header name');
      const valInp = document.createElement('input');
      valInp.type = isSensitiveHeader(k) ? 'password' : 'text';
      valInp.className = 'mono hdr-v';
      valInp.placeholder = 'Bearer ...';
      valInp.value = v;
      valInp.autocomplete = 'off';
      valInp.setAttribute('aria-label', 'Header value');
      keyInp.addEventListener('input', () => {
        valInp.type = isSensitiveHeader(keyInp.value) ? 'password' : 'text';
      });
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn-icon danger';
      rmBtn.title = 'Remove header';
      rmBtn.setAttribute('aria-label', 'Remove header');
      rmBtn.innerHTML = '&times;';
      rmBtn.addEventListener('click', () => row.remove());
      row.append(keyInp, valInp, rmBtn);
      container.appendChild(row);
    };

    function readKvPairs() {
      const pairs = [];
      document.querySelectorAll('#headerRows .hdr-row').forEach((row) => {
        const k = row.querySelector('.hdr-k').value.trim();
        const v = row.querySelector('.hdr-v').value.trim();
        if (k || v) pairs.push([k, v]);
      });
      return pairs;
    }

    window.toggleRawHeadersMode = () => {
      const kvWrap = document.getElementById('headerKvWrap');
      const rawEl = document.getElementById('requestHeadersInput');
      const btn = document.getElementById('toggleRawHeadersBtn');
      if (!rawHeadersMode) {
        const pairs = readKvPairs();
        if (pairs.length) {
          rawEl.value = pairs.map(([k, v]) => k + ': ' + v).join('\\n');
        }
        rawHeadersMode = true;
        kvWrap.classList.add('hidden');
        rawEl.classList.remove('hidden');
        btn.textContent = 'Key-value';
      } else {
        const raw = rawEl.value.trim();
        document.getElementById('headerRows').innerHTML = '';
        if (raw) {
          if (raw.startsWith('{')) {
            try {
              const obj = JSON.parse(raw);
              for (const [k, v] of Object.entries(obj)) addHeaderRow(k, String(v ?? ''));
            } catch {
              toast('Invalid JSON — fix before switching to key-value mode');
              return;
            }
          } else {
            for (const line of raw.split(/\\r?\\n/)) {
              const clean = line.trim();
              if (!clean) continue;
              const idx = clean.indexOf(':');
              if (idx > 0) addHeaderRow(clean.slice(0, idx).trim(), clean.slice(idx + 1).trim());
            }
          }
        }
        rawHeadersMode = false;
        rawEl.classList.add('hidden');
        kvWrap.classList.remove('hidden');
        btn.textContent = 'Edit raw';
      }
    };

    function collectRequestHeaders() {
      if (rawHeadersMode) {
        const txt = document.getElementById('requestHeadersInput').value.trim();
        return txt || null;
      }
      const pairs = readKvPairs();
      if (!pairs.length) return null;
      const obj = {};
      for (const [k, v] of pairs) obj[k] = v;
      return obj;
    }

    window.switchSection = (name) => {
      activeMonitorId = null;
      activeMonitorData = null;
      document.getElementById('sec-monitor-detail').classList.add('hidden');
      for (const s of ['monitors', 'incidents', 'alerts', 'appearance']) {
        document.getElementById('sec-' + s).classList.toggle('hidden', s !== name);
      }
      document.querySelectorAll('.side-item').forEach((b) => {
        b.classList.toggle('active', b.dataset.section === name);
      });
      if (location.hash.startsWith('#monitor/')) {
        history.replaceState(null, '', location.pathname + location.search);
      }
    };
    window.setFilter = (f) => {
      activeFilter = f;
      monitorsPage = 1;
      document.querySelectorAll('#sec-monitors .seg-tab').forEach((b) => b.classList.toggle('active', b.dataset.filter === f));
      loadMonitors(1);
    };
    window.onSearchInput = () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => { monitorsPage = 1; loadMonitors(1); }, 220);
    };
    window.openDrawer = () => {
      editingMonitorId = null;
      const form = document.getElementById('addForm');
      form.reset();
      resetHeaderBuilder();
      document.getElementById('typeSelect').disabled = false;
      document.getElementById('drawerTitle').textContent = 'New monitor';
      document.getElementById('drawerSubmitBtn').textContent = 'Create monitor';
      document.getElementById('savedHeadersHint').textContent = 'Encrypted with AES-256-GCM in the database and never shown publicly.';
      document.getElementById('clearHeadersWrap').classList.add('hidden');
      document.getElementById('clearHeadersInput').checked = false;
      document.getElementById('advancedHttpWrap').open = false;
      syncType();
      document.getElementById('drawerBackdrop').classList.add('open');
    };
    window.openEditMonitor = (id) => {
      const m =
        monitorsCache.find((item) => item.id === id) ||
        (activeMonitorData && activeMonitorData.id === id ? activeMonitorData : null);
      if (!m) return;
      editingMonitorId = m.id;
      const form = document.getElementById('addForm');
      form.reset();
      resetHeaderBuilder();
      form.elements.name.value = m.name || '';
      form.elements.type.value = m.type || 'http';
      document.getElementById('typeSelect').disabled = true;
      form.elements.url.value = m.url || '';
      form.elements.expected_status.value = String(m.expected_status ?? 200);
      form.elements.interval_sec.value = String(m.interval_sec ?? 60);
      form.elements.grace_sec.value = String(m.grace_sec ?? 60);
      form.elements.failure_threshold.value = String(m.failure_threshold ?? 2);
      form.elements.expected_body.value = m.expected_body || '';
      form.elements.is_public.checked = m.is_public !== 0;
      form.elements.check_ssl.checked = m.check_ssl !== 0;
      document.getElementById('drawerTitle').textContent = 'Edit monitor';
      document.getElementById('drawerSubmitBtn').textContent = 'Save changes';
      const hasHeaders = Boolean(m.has_custom_headers);
      const headerNames = Array.isArray(m.custom_header_names) ? m.custom_header_names.join(', ') : '';
      document.getElementById('savedHeadersHint').textContent = hasHeaders
        ? 'Encrypted headers saved (' + (headerNames || 'present') + '). Leave empty to keep existing values, or add new rows to replace.'
        : 'Encrypted with AES-256-GCM in the database and never shown publicly.';
      document.getElementById('clearHeadersWrap').classList.toggle('hidden', !hasHeaders);
      document.getElementById('clearHeadersInput').checked = false;
      document.getElementById('advancedHttpWrap').open = Boolean(m.expected_body || hasHeaders || (m.failure_threshold && m.failure_threshold !== 2));
      syncType();
      document.getElementById('drawerBackdrop').classList.add('open');
    };
    window.closeDrawer = () => document.getElementById('drawerBackdrop').classList.remove('open');
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });

    window.syncAlertPlaceholder = () => {
      const type = document.getElementById('alertType').value;
      const input = document.getElementById('alertUrl');
      const map = {
        discord: 'https://discord.com/api/webhooks/...',
        slack: 'https://hooks.slack.com/services/...',
        telegram: 'https://api.telegram.org/bot<TOKEN>/sendMessage?chat_id=<CHAT_ID>',
        ntfy: 'https://ntfy.sh/your-secret-topic',
        generic: 'https://example.com/webhook',
      };
      input.placeholder = map[type] || map.generic;
    };

    window.syncType = () => {
      const isHb = document.getElementById('typeSelect').value === 'heartbeat';
      document.getElementById('urlWrap').classList.toggle('hidden', isHb);
      document.getElementById('statusWrap').classList.toggle('hidden', isHb);
      document.getElementById('sslWrap').classList.toggle('hidden', isHb);
      document.getElementById('advancedHttpWrap').classList.toggle('hidden', isHb);
      document.getElementById('graceWrap').classList.toggle('hidden', !isHb);
    };

    function fmtDurationMs(ms) {
      if (ms == null || !Number.isFinite(ms)) return '0s';
      const sec = Math.max(0, Math.round(ms / 1000));
      if (sec < 60) return sec + 's';
      const min = Math.floor(sec / 60);
      const remS = sec % 60;
      if (min < 60) return remS ? min + 'm ' + remS + 's' : min + 'm';
      const hr = Math.floor(min / 60);
      const remM = min % 60;
      if (hr < 24) return remM ? hr + 'h ' + remM + 'm' : hr + 'h';
      const d = Math.floor(hr / 24);
      const remH = hr % 24;
      return remH ? d + 'd ' + remH + 'h' : d + 'd';
    }
    function fmtRelTime(ts) {
      if (!ts) return 'never';
      const diff = Date.now() - ts;
      if (diff < 0) return 'in ' + fmtDurationMs(-diff);
      if (diff < 15000) return 'just now';
      return fmtDurationMs(diff) + ' ago';
    }
    function fmtUtcShort(ts) {
      if (!ts) return '';
      const d = new Date(ts);
      return d.toISOString().slice(0, 19).replace('T', ' ');
    }
    function fmtAxisTime(ts, winKey) {
      const d = new Date(ts);
      if (winKey === '24h') return d.toISOString().slice(11, 16);
      return d.toISOString().slice(5, 10);
    }
    function fmtSecShort(sec) {
      return fmtDurationMs(Number(sec || 0) * 1000);
    }

    function renderPager(elId, page, totalPages, total, fnName) {
      const el = document.getElementById(elId);
      if (totalPages <= 1) {
        el.classList.add('hidden');
        el.innerHTML = '';
        return;
      }
      el.classList.remove('hidden');
      el.innerHTML =
        '<span class="num">Page ' + page + ' of ' + totalPages + ' · ' + total + ' total</span>' +
        '<div class="pager-btns">' +
          '<button class="btn" type="button" ' + (page <= 1 ? 'disabled' : 'onclick="' + fnName + '(' + (page - 1) + ')"') + '>Prev</button>' +
          '<button class="btn" type="button" ' + (page >= totalPages ? 'disabled' : 'onclick="' + fnName + '(' + (page + 1) + ')"') + '>Next</button>' +
        '</div>';
    }

    window.onMonitorRowClick = (ev, id) => {
      if (ev.target && ev.target.closest('button, a, input')) return;
      openMonitorDetail(id);
    };

    window.loadMonitors = async (page = monitorsPage) => {
      monitorsPage = page;
      const q = (document.getElementById('searchInput').value || '').trim();
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
        filter: activeFilter,
      });
      if (q) params.set('q', q);
      const res = await fetch('/api/admin/monitors?' + params.toString());
      const data = await res.json();
      const list = data.monitors || [];
      monitorsCache = list;
      if (activeFilter === 'all' && !q) {
        document.getElementById('navMonitorCount').textContent = String(data.total ?? list.length);
      }
      const tbody = document.getElementById('monitorsBody');
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="7" style="color:var(--text-secondary);padding:24px 16px">No monitors match this filter.</td></tr>';
      } else {
        const nowMs = Date.now();
        tbody.innerHTML = list.map((m) => {
          const pingUrl = m.type === 'heartbeat' && m.ping_token ? location.origin + '/api/ping/' + m.ping_token : '';
          const curlCmd = pingUrl ? 'curl -fsS -m 10 ' + pingUrl : '';
          const badgeMd = m.is_public ? '![' + String(m.name || 'Status').replace(/[\\[\\]]/g, '') + '](' + location.origin + '/badge/' + m.id + '.svg)' : '';
          const pillCls = m.is_paused ? 'warn' : (m.status === 'pending' ? 'muted' : m.status);
          const pillTxt = m.is_paused ? 'Paused' : (m.status === 'up' ? 'Up' : m.status === 'down' ? 'Down' : 'Pending');
          const uptimeHtml = m.uptime_24h != null
            ? '<span class="num mono" style="font-weight:500;' + (m.status === 'down' || m.uptime_24h < 99 ? 'color:var(--down)' : '') + '">' + Number(m.uptime_24h).toFixed(2) + '%</span>'
            : '';
          let latencyHtml = '';
          if (m.type === 'http' && m.last_latency_ms != null) {
            latencyHtml = '<span class="num mono" style="font-weight:500;' + (m.status === 'down' ? 'color:var(--down)' : '') + '">' + m.last_latency_ms + ' ms</span>';
          } else if (m.type === 'heartbeat' && m.last_ping_at) {
            latencyHtml = '<span class="num" style="font-size:12px;color:var(--text-secondary)">ping ' + esc(fmtRelTime(m.last_ping_at)) + '</span>';
          }
          // SSL badge ONLY when active & available — never renders "—"
          let sslHtml = '';
          if (m.type === 'http' && m.check_ssl === 1 && m.ssl_expires_at != null) {
            const days = Math.floor((m.ssl_expires_at - nowMs) / 86400000);
            const sslCls = days < 0 ? 'down' : (days <= 14 ? 'warn' : 'up');
            const sslTxt = days < 0 ? 'Expired' : days + 'd';
            sslHtml = '<span class="pill ' + sslCls + ' mono num">' + esc(sslTxt) + '</span>';
          }
          const privBadge = m.is_public === 0 ? '<span class="pill private">Private</span>' : '';
          const isSilenced = m.silenced_until != null && m.silenced_until > nowMs;
          const silenceBadge = isSilenced
            ? '<span class="pill warn" title="Alerts silenced until ' + esc(fmtUtcShort(m.silenced_until)) + ' UTC">Silenced · ' + esc(fmtDurationMs(m.silenced_until - nowMs)) + '</span>'
            : '';
          return '<tr class="mon-row" onclick="onMonitorRowClick(event,\\'' + esc(m.id) + '\\')">' +
            '<td><div class="mon-name-row"><button type="button" class="mon-open-btn" onclick="openMonitorDetail(\\'' + esc(m.id) + '\\')">' + esc(m.name) + '</button>' + privBadge + silenceBadge + '</div><span class="target-sub mono">' + esc(m.url || pingUrl || '') + '</span></td>' +
            '<td><span class="pill ' + (m.type === 'heartbeat' ? 'teal' : 'muted') + ' mono">' + esc(m.type.toUpperCase()) + '</span></td>' +
            '<td><span class="pill ' + esc(pillCls) + '"><span class="dot ' + esc(pillCls) + '"></span>' + esc(pillTxt) + '</span></td>' +
            '<td style="text-align:right">' + uptimeHtml + '</td>' +
            '<td style="text-align:right">' + latencyHtml + '</td>' +
            '<td>' + sslHtml + '</td>' +
            '<td style="text-align:right"><div class="actions">' +
              '<button class="btn-icon ghost" title="View detailed metrics" aria-label="View detailed metrics" onclick="openMonitorDetail(\\'' + esc(m.id) + '\\')">' + IC_CHART + '</button>' +
              (curlCmd ? '<button class="btn-icon ghost" title="Copy curl command" aria-label="Copy curl" onclick="copyText(\\'' + esc(curlCmd) + '\\',\\'curl command\\')">' + IC_COPY + '</button>' : '') +
              (badgeMd ? '<button class="btn-icon ghost" title="Copy SVG badge Markdown" aria-label="Copy SVG badge" onclick="copyText(\\'' + esc(badgeMd) + '\\',\\'Badge markdown\\')">' + IC_SHIELD + '</button>' : '') +
              '<button class="btn-icon ghost" title="' + (isSilenced ? 'End maintenance silence' : 'Silence alerts (maintenance)') + '" aria-label="' + (isSilenced ? 'End maintenance silence' : 'Silence alerts') + '" onclick="silenceMonitor(\\'' + esc(m.id) + '\\',' + (isSilenced ? 'true' : 'false') + ')">' + IC_BELL + '</button>' +
              '<button class="btn-icon ghost" title="Edit monitor" aria-label="Edit monitor" onclick="openEditMonitor(\\'' + esc(m.id) + '\\')">' + IC_EDIT + '</button>' +
              '<button class="btn-icon ghost" title="' + (m.is_paused ? 'Resume' : 'Pause') + '" aria-label="' + (m.is_paused ? 'Resume' : 'Pause') + '" onclick="togglePause(\\'' + esc(m.id) + '\\',' + (m.is_paused ? 0 : 1) + ')">' + (m.is_paused ? IC_PLAY : IC_PAUSE) + '</button>' +
              '<button class="btn-icon danger" title="Delete" aria-label="Delete" onclick="delMonitor(\\'' + esc(m.id) + '\\')">' + IC_TRASH + '</button>' +
            '</div></td>' +
          '</tr>';
        }).join('');
      }
      renderPager('monitorsPager', data.page || 1, data.totalPages || 1, data.total || 0, 'loadMonitors');
    };

    function renderLatencySvg(buckets, p95Ms, winKey) {
      const pts = [];
      for (let i = 0; i < buckets.length; i++) {
        const b = buckets[i];
        if (b.avg_latency_ms != null) {
          pts.push({ idx: i, val: b.avg_latency_ms, max: b.max_latency_ms ?? b.avg_latency_ms, down: b.down > 0, b });
        }
      }
      if (!pts.length) {
        return '<div style="padding:26px 0;text-align:center;color:var(--text-secondary);font-size:12.5px">No HTTP latency samples recorded in this window yet.</div>';
      }
      const W = 920;
      const H = 148;
      const padL = 44;
      const padR = 8;
      const padT = 14;
      const padB = 22;
      const plotW = W - padL - padR;
      const plotH = H - padT - padB;
      const maxVal = Math.max(100, p95Ms || 0, ...pts.map((p) => p.val));
      const yMax = Math.ceil(maxVal * 1.15 / 10) * 10;
      const xOf = (idx) => padL + (buckets.length <= 1 ? plotW / 2 : (idx / (buckets.length - 1)) * plotW);
      const yOf = (v) => padT + plotH - Math.min(1, Math.max(0, v / yMax)) * plotH;

      const gridLines = [0, 0.33, 0.66, 1].map((f) => {
        const y = (padT + plotH * f).toFixed(1);
        const val = Math.round(yMax * (1 - f));
        return '<line x1="' + padL + '" y1="' + y + '" x2="' + (W - padR) + '" y2="' + y + '" stroke="var(--border)" stroke-width="1"/>' +
          '<text x="' + (padL - 6) + '" y="' + (Number(y) + 3.5).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="var(--text-secondary)" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">' + val + '</text>';
      }).join('');

      const p95Line = p95Ms != null
        ? '<line x1="' + padL + '" y1="' + yOf(p95Ms).toFixed(1) + '" x2="' + (W - padR) + '" y2="' + yOf(p95Ms).toFixed(1) + '" stroke="var(--accent)" stroke-width="1.25" stroke-dasharray="5 4"/>'
        : '';

      const lineCoords = pts.map((p) => xOf(p.idx).toFixed(1) + ',' + yOf(p.val).toFixed(1));
      const linePath = 'M ' + lineCoords.join(' L ');
      const firstX = xOf(pts[0].idx).toFixed(1);
      const lastX = xOf(pts[pts.length - 1].idx).toFixed(1);
      const baseY = (padT + plotH).toFixed(1);
      const areaPath = pts.length > 1
        ? linePath + ' L ' + lastX + ',' + baseY + ' L ' + firstX + ',' + baseY + ' Z'
        : '';

      const failDots = pts
        .filter((p) => p.down)
        .map((p) => {
          const cx = xOf(p.idx).toFixed(1);
          const cy = yOf(p.val).toFixed(1);
          const tip = fmtUtcShort(p.b.start_at) + ' UTC · ' + p.b.down + ' failed · avg ' + p.val + 'ms';
          return '<circle cx="' + cx + '" cy="' + cy + '" r="4.5" fill="var(--down)"><title>' + esc(tip) + '</title></circle>';
        })
        .join('');

      const singleDot = pts.length === 1
        ? '<circle cx="' + firstX + '" cy="' + yOf(pts[0].val).toFixed(1) + '" r="4" fill="var(--teal)"/>'
        : '';

      const ticks = [0, Math.floor((buckets.length - 1) * 0.25), Math.floor((buckets.length - 1) * 0.5), Math.floor((buckets.length - 1) * 0.75), buckets.length - 1]
        .filter((v, i, arr) => v >= 0 && arr.indexOf(v) === i);
      const xLabels = ticks.map((idx, pos) => {
        const lbl = pos === ticks.length - 1 ? 'Now' : fmtAxisTime(buckets[idx].start_at, winKey);
        return '<span>' + esc(lbl) + '</span>';
      }).join('');

      return '<svg class="latency-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Response latency chart">' +
        gridLines + p95Line +
        (areaPath ? '<path d="' + areaPath + '" fill="var(--teal-soft)"/>' : '') +
        (pts.length > 1 ? '<path d="' + linePath + '" fill="none" stroke="var(--teal)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' : singleDot) +
        failDots +
        '</svg><div class="metric-axis mono" style="padding-left:44px">' + xLabels + '</div>';
    }

    function renderDetailView(data) {
      const m = data.monitor;
      const sum = data.summary;
      const win = data.window;
      const isHb = m.type === 'heartbeat';
      activeMonitorData = m;

      document.getElementById('detailCrumbName').textContent = m.name;
      document.getElementById('detailName').textContent = m.name;
      const dotCls = m.is_paused ? 'warn' : (m.status === 'pending' ? '' : m.status);
      document.getElementById('detailStatusDot').className = 'dot' + (dotCls ? ' ' + dotCls : '');

      const pillCls = m.is_paused ? 'warn' : (m.status === 'pending' ? 'muted' : m.status);
      const pillTxt = m.is_paused ? 'Paused' : (m.status === 'up' ? 'Up' : m.status === 'down' ? 'Down' : 'Pending');
      document.getElementById('detailStatusPill').innerHTML = '<span class="pill ' + pillCls + '"><span class="dot ' + pillCls + '"></span>' + pillTxt + '</span>';
      document.getElementById('detailVisibilityPill').innerHTML = m.is_public === 0
        ? '<span class="pill private">Private</span>'
        : '<span class="pill teal">Public</span>';
      document.getElementById('detailTypePill').innerHTML = '<span class="pill ' + (isHb ? 'teal' : 'muted') + ' mono">' + m.type.toUpperCase() + '</span>';

      const subEl = document.getElementById('detailSub');
      if (isHb) {
        subEl.innerHTML = '<span>Dead-Man&#39;s Switch · Expects ping every ' + esc(fmtSecShort(m.interval_sec)) + ' + ' + esc(fmtSecShort(m.grace_sec)) + ' grace</span>';
      } else {
        subEl.innerHTML = '<span class="mono">' + esc(m.url || '') + '</span><span>· ' + esc(fmtSecShort(m.interval_sec)) + ' cadence · expect HTTP ' + esc(m.expected_status) + (m.check_ssl === 0 ? ' · SSL disabled' : '') + '</span>';
      }

      document.querySelectorAll('#sec-monitor-detail [data-window]').forEach((b) => {
        const isAct = b.dataset.window === win.key;
        b.classList.toggle('active', isAct);
        b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      });

      const isDown = !m.is_paused && m.status === 'down';
      const isSilenced = m.silenced_until != null && m.silenced_until > Date.now();
      const actionsEl = document.getElementById('detailActions');
      actionsEl.innerHTML =
        (!isHb ? '<button type="button" class="btn' + (isDown ? ' btn-primary' : '') + '" id="detailRunBtn" onclick="runSingleCheck(\\'' + esc(m.id) + '\\')">' + IC_REFRESH + '<span>Run check</span></button>' : '') +
        '<button type="button" class="btn" onclick="silenceMonitor(\\'' + esc(m.id) + '\\',' + (isSilenced ? 'true' : 'false') + ')">' + IC_BELL + '<span>' + (isSilenced ? 'Unsilence (' + esc(fmtDurationMs(m.silenced_until - Date.now())) + ')' : 'Silence') + '</span></button>' +
        '<button type="button" class="btn" onclick="openEditMonitor(\\'' + esc(m.id) + '\\')">' + IC_EDIT + '<span>Edit</span></button>' +
        '<button type="button" class="btn" onclick="togglePause(\\'' + esc(m.id) + '\\',' + (m.is_paused ? 0 : 1) + ')">' + (m.is_paused ? IC_PLAY + '<span>Resume</span>' : IC_PAUSE + '<span>Pause</span>') + '</button>';

      // Active DOWN Banner
      const downBanner = document.getElementById('detailDownBanner');
      if (isDown) {
        const ongoingInc = (data.incidents || []).find((i) => i.resolved_at === null && i.kind === 'downtime');
        const downFor = ongoingInc ? fmtDurationMs(ongoingInc.duration_ms) : (m.last_checked_at ? fmtRelTime(m.last_checked_at) : 'active');
        const failMeta = !isHb && m.consecutive_failures ? ' (' + m.consecutive_failures + ' consecutive failure' + (m.consecutive_failures === 1 ? '' : 's') + ')' : '';
        downBanner.classList.remove('hidden');
        downBanner.innerHTML =
          '<div class="down-banner-main">' +
            '<div class="down-banner-title">' + IC_ALERT + '<span>ONGOING OUTAGE · Down for ' + esc(downFor) + esc(failMeta) + '</span></div>' +
            '<div class="down-banner-err mono">Raw error: ' + esc(m.last_error || (ongoingInc && ongoingInc.reason) || 'Monitor is currently unreachable') + '</div>' +
          '</div>' +
          (ongoingInc ? '<div class="down-banner-since mono num">Started ' + esc(fmtUtcShort(ongoingInc.started_at)) + ' UTC</div>' : '');
      } else {
        downBanner.classList.add('hidden');
        downBanner.innerHTML = '';
      }

      // KPI Strip (auto-fit 4 cols when SSL enabled, 3 cols when SSL omitted or Heartbeat)
      const kpiCards = [];
      if (isHb) {
        const hb = data.heartbeat;
        const rateTxt = sum.uptime_pct != null ? sum.uptime_pct.toFixed(2) + '%' : 'No data';
        const rateBadgeCls = sum.down_checks > 0 ? 'warn' : (sum.total_checks > 0 ? 'up' : 'muted');
        const rateBadgeTxt = sum.total_checks > 0 ? (sum.up_checks + ' / ' + sum.total_checks) : 'NEW';
        kpiCards.push(
          '<div class="kpi-card' + (isDown ? ' down' : '') + '">' +
            '<div class="kpi-top"><span class="kpi-label">ON-TIME RATE · ' + esc(win.key.toUpperCase()) + '</span><span class="pill ' + rateBadgeCls + ' mono num">' + esc(rateBadgeTxt) + '</span></div>' +
            '<div class="kpi-val num' + (isDown ? ' down' : '') + '">' + esc(rateTxt) + '</div>' +
            '<div class="kpi-meta num">' + sum.down_checks + ' missed · ' + sum.ongoing_incidents + ' ongoing</div>' +
          '</div>'
        );
        kpiCards.push(
          '<div class="kpi-card">' +
            '<div class="kpi-top"><span class="kpi-label">CADENCE + GRACE</span><span class="pill teal mono">DEAD-MAN</span></div>' +
            '<div class="kpi-val num">' + esc(fmtSecShort(hb.interval_sec)) + ' + ' + esc(fmtSecShort(hb.grace_sec)) + '</div>' +
            '<div class="kpi-meta num">Interval ' + hb.interval_sec + 's · Grace ' + hb.grace_sec + 's</div>' +
          '</div>'
        );
        const lastPingVal = hb.last_ping_at ? fmtRelTime(hb.last_ping_at) : 'No ping yet';
        const lastPingBadge = isDown ? '<span class="pill down mono">EXPIRED</span>' : (hb.last_ping_at ? '<span class="pill up mono">ON TIME</span>' : '<span class="pill muted mono">WAITING</span>');
        const nextMeta = hb.last_ping_at
          ? fmtUtcShort(hb.last_ping_at) + ' UTC' + (hb.next_due_at ? ' · Due ' + fmtRelTime(hb.next_due_at) : '')
          : 'Send first ping using the curl command below';
        kpiCards.push(
          '<div class="kpi-card">' +
            '<div class="kpi-top"><span class="kpi-label">LAST CHECK-IN</span>' + lastPingBadge + '</div>' +
            '<div class="kpi-val num' + (isDown ? ' down' : '') + '">' + esc(lastPingVal) + '</div>' +
            '<div class="kpi-meta num">' + esc(nextMeta) + '</div>' +
          '</div>'
        );
      } else {
        const upTxt = sum.uptime_pct != null ? sum.uptime_pct.toFixed(2) + '%' : 'No data';
        const upBadgeCls = sum.uptime_pct == null ? 'muted' : (isDown || sum.uptime_pct < 99 ? 'down' : 'up');
        const upBadgeTxt = sum.uptime_pct == null ? 'NEW' : (isDown ? 'DEGRADED' : 'SLA OK');
        const downMeta = sum.downtime_ms > 0
          ? fmtDurationMs(sum.downtime_ms) + ' downtime · ' + sum.total_checks.toLocaleString() + ' checks'
          : (sum.down_checks > 0 ? sum.down_checks + ' failed · ' : '0s downtime · ') + sum.total_checks.toLocaleString() + ' checks';
        kpiCards.push(
          '<div class="kpi-card' + (isDown ? ' down' : '') + '">' +
            '<div class="kpi-top"><span class="kpi-label">UPTIME · ' + esc(win.key.toUpperCase()) + '</span><span class="pill ' + upBadgeCls + ' mono">' + upBadgeTxt + '</span></div>' +
            '<div class="kpi-val num' + (isDown ? ' down' : '') + '">' + esc(upTxt) + '</div>' +
            '<div class="kpi-meta num">' + esc(downMeta) + '</div>' +
          '</div>'
        );

        const lat = data.latency;
        kpiCards.push(
          '<div class="kpi-card">' +
            '<div class="kpi-top"><span class="kpi-label">LATENCY · P95</span><span class="pill teal mono">P95</span></div>' +
            '<div class="kpi-val num">' + (lat ? esc(lat.p95_ms + ' ms') : 'No data') + '</div>' +
            '<div class="kpi-meta num">' + (lat ? 'Avg ' + lat.avg_ms + ' · P50 ' + lat.p50_ms + ' · P99 ' + lat.p99_ms + ' ms' : 'Awaiting HTTP samples') + '</div>' +
          '</div>'
        );

        const incCount = sum.incidents_count;
        const incVal = incCount + ' incident' + (incCount === 1 ? '' : 's');
        const incBadge = sum.ongoing_incidents > 0
          ? '<span class="pill down mono">' + sum.ongoing_incidents + ' OPEN</span>'
          : '<span class="pill muted mono">' + esc(win.key.toUpperCase()) + '</span>';
        const mttrTxt = sum.mttr_ms != null ? 'MTTR ' + fmtDurationMs(sum.mttr_ms) : 'MTTR n/a';
        kpiCards.push(
          '<div class="kpi-card">' +
            '<div class="kpi-top"><span class="kpi-label">INCIDENTS &amp; MTTR</span>' + incBadge + '</div>' +
            '<div class="kpi-val num' + (sum.ongoing_incidents > 0 ? ' down' : '') + '">' + esc(incVal) + '</div>' +
            '<div class="kpi-meta num">' + esc(mttrTxt) + ' · ' + sum.ongoing_incidents + ' ongoing</div>' +
          '</div>'
        );

        // Conditional SSL KPI card — completely omitted when data.ssl is null (check_ssl=0 or non-HTTPS)
        if (data.ssl) {
          const s = data.ssl;
          const sCls = s.status === 'expired' ? 'down' : (s.status === 'warn' ? 'warn' : (s.status === 'ok' ? 'up' : 'muted'));
          const sBadge = s.status === 'expired' ? 'EXPIRED' : (s.status === 'warn' ? 'EXPIRING' : (s.status === 'ok' ? 'VALID' : 'PENDING'));
          const sVal = s.days_left != null ? (s.days_left < 0 ? 'Expired' : s.days_left + ' days') : 'Pending';
          const sMeta = s.expires_at
            ? 'Exp. ' + new Date(s.expires_at).toISOString().slice(0, 10) + (s.last_checked_at ? ' · ' + fmtRelTime(s.last_checked_at) : '')
            : (s.last_checked_at ? 'Checked ' + fmtRelTime(s.last_checked_at) + ' · awaiting CT log' : 'Will check on next cycle');
          kpiCards.push(
            '<div class="kpi-card">' +
              '<div class="kpi-top"><span class="kpi-label">SSL CERTIFICATE</span><span class="pill ' + sCls + ' mono">' + sBadge + '</span></div>' +
              '<div class="kpi-val num' + (s.status === 'expired' ? ' down' : s.status === 'warn' ? ' warn' : '') + '">' + esc(sVal) + '</div>' +
              '<div class="kpi-meta num">' + esc(sMeta) + '</div>' +
            '</div>'
          );
        }
      }
      document.getElementById('detailKpiGrid').innerHTML = kpiCards.join('');

      // Heartbeat Copyable curl Panel
      const curlEl = document.getElementById('detailHeartbeatCurl');
      if (isHb && m.ping_token) {
        const pingUrl = location.origin + '/api/ping/' + m.ping_token;
        const curlCmd = 'curl -fsS -m 10 ' + pingUrl;
        curlEl.classList.remove('hidden');
        curlEl.innerHTML =
          '<div class="metric-panel-head"><h2>Heartbeat Ping Endpoint (cron / systemd / hook)</h2><span class="panel-head-sub">GET or POST resets deadline</span></div>' +
          '<div class="curl-box">' +
            '<code class="curl-code mono">' + esc(curlCmd) + '</code>' +
            '<button type="button" class="btn" onclick="copyText(\\'' + esc(curlCmd) + '\\',\\'curl command\\')">' + IC_COPY + '<span>Copy curl</span></button>' +
          '</div>';
      } else {
        curlEl.classList.add('hidden');
        curlEl.innerHTML = '';
      }

      // Availability Strip / Heartbeat Regularity Panel
      const availEl = document.getElementById('detailAvailabilityPanel');
      const barsHtml = (data.buckets || []).map((b) => {
        const cls = b.status === 'empty' ? '' : (isHb && b.status === 'up' ? 'teal' : b.status);
        const range = fmtUtcShort(b.start_at).slice(5, 16) + ' – ' + fmtUtcShort(b.end_at).slice(11, 16) + ' UTC';
        const tip = b.total === 0
          ? range + ' · No checks'
          : range + ' · ' + b.up + ' up, ' + b.down + ' down' + (b.avg_latency_ms != null ? ' · avg ' + b.avg_latency_ms + 'ms' : '');
        return '<span class="avail-bar ' + cls + '" title="' + esc(tip) + '"></span>';
      }).join('');
      const availTitle = isHb
        ? 'Check-in Regularity · Last ' + win.key + ' (' + win.bucket_count + ' × ' + win.bucket_label + ')'
        : 'Availability · Last ' + win.key + ' (' + win.bucket_count + ' × ' + win.bucket_label + ' buckets)';
      const availRight = sum.total_checks > 0
        ? sum.up_checks.toLocaleString() + (isHb ? ' pings · ' : ' up · ') + sum.down_checks.toLocaleString() + (isHb ? ' missed' : ' down')
        : 'No checks in window';
      availEl.innerHTML =
        '<div class="metric-panel-head"><h2>' + esc(availTitle) + '</h2><span class="mono num" style="font-size:12px;color:' + (sum.down_checks > 0 ? 'var(--down)' : 'var(--text-secondary)') + '">' + esc(availRight) + '</span></div>' +
        '<div class="avail-bars">' + barsHtml + '</div>' +
        '<div class="metric-axis mono"><span>' + esc(win.key + ' ago') + '</span><span>' + (isHb ? 'Teal = ping received · Red = missed' : 'Green = 100% up · Amber = partial · Red = down') + '</span><span>Now</span></div>';

      // HTTP Latency Line/Area Chart (hidden for Heartbeat!)
      const latEl = document.getElementById('detailLatencyPanel');
      if (!isHb) {
        latEl.classList.remove('hidden');
        const p95 = data.latency ? data.latency.p95_ms : null;
        const failBuckets = (data.buckets || []).filter((b) => b.down > 0).length;
        latEl.innerHTML =
          '<div class="metric-panel-head">' +
            '<h2>Response Latency (ms)</h2>' +
            '<div class="metric-legend mono">' +
              '<span style="color:var(--teal)">— Latency</span>' +
              (p95 != null ? '<span style="color:var(--accent)">⋯ P95 ' + p95 + 'ms</span>' : '') +
              (failBuckets > 0 ? '<span style="color:var(--down)">● Failures (' + failBuckets + ')</span>' : '') +
            '</div>' +
          '</div>' +
          renderLatencySvg(data.buckets || [], p95, win.key);
      } else {
        latEl.classList.add('hidden');
        latEl.innerHTML = '';
      }

      // Check Logs header adjustments for Heartbeat vs HTTP
      document.getElementById('detailLogsTitle').textContent = isHb ? 'Recent Check-ins & Missed Deadlines' : 'Recent Check Logs';
      document.getElementById('detailLogsSub').textContent = isHb
        ? 'Recorded from /api/ping + cron expiry sweep · 30d retention'
        : 'Raw unsanitized responses · 30d retention';
      document.getElementById('detailLogsThead').innerHTML = isHb
        ? '<tr><th>Timestamp (UTC)</th><th>Event</th><th>Type</th><th style="text-align:right">Latency</th><th>Details</th></tr>'
        : '<tr><th>Time (UTC)</th><th>Status</th><th>HTTP</th><th style="text-align:right">Latency</th><th>Raw Error / Result</th></tr>';

      // Monitor Incidents (90d)
      const incs = data.incidents || [];
      document.getElementById('detailIncidentsTitle').textContent = 'Incidents for ' + m.name + ' · 90d history';
      const resolvedN = incs.filter((i) => i.resolved_at !== null).length;
      const ongoingN = incs.length - resolvedN;
      document.getElementById('detailIncidentsMeta').textContent = ongoingN + ' ongoing · ' + resolvedN + ' resolved';
      const incBody = document.getElementById('detailIncidentsBody');
      if (!incs.length) {
        incBody.innerHTML = '<div style="padding:16px;color:var(--text-secondary);font-size:13px">No incidents recorded for this monitor in the last 90 days.</div>';
      } else {
        incBody.innerHTML = incs.map((i) => {
          const isOpen = i.resolved_at === null;
          return '<div class="inc-row">' +
            '<div class="inc-top">' +
              '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">' +
                '<span class="pill ' + (isOpen ? 'down' : 'up') + '"><span class="dot ' + (isOpen ? 'down' : 'up') + '"></span>' + (isOpen ? 'Ongoing' : 'Resolved') + '</span>' +
                '<span class="mono num" style="font-size:12px;font-weight:500;' + (isOpen ? 'color:var(--down)' : '') + '">' + (isOpen ? 'Elapsed ' : 'Duration ') + esc(fmtDurationMs(i.duration_ms)) + '</span>' +
              '</div>' +
              '<span class="mono num" style="font-size:11.5px;color:var(--text-secondary)">' + esc(fmtUtcShort(i.started_at)) + ' UTC</span>' +
            '</div>' +
            '<div class="inc-sub mono" style="' + (isOpen ? 'color:var(--down)' : '') + '">' + esc(i.reason || i.kind) + '</div>' +
          '</div>';
        }).join('');
      }
    }

    async function loadDetailMetrics() {
      if (!activeMonitorId) return;
      const res = await fetch('/api/admin/monitors/' + encodeURIComponent(activeMonitorId) + '/metrics?window=' + encodeURIComponent(detailWindow));
      if (!res.ok) {
        toast('Could not load monitor metrics');
        closeMonitorDetail();
        return;
      }
      const data = await res.json();
      renderDetailView(data);
    }

    window.loadDetailLogs = async (page = detailLogsPage) => {
      if (!activeMonitorId) return;
      detailLogsPage = page;
      const params = new URLSearchParams({
        page: String(page),
        limit: '20',
        filter: detailLogFilter,
      });
      const res = await fetch('/api/admin/monitors/' + encodeURIComponent(activeMonitorId) + '/logs?' + params.toString());
      if (!res.ok) return;
      const data = await res.json();
      document.getElementById('logFilterAll').textContent = 'All (' + Number(data.total_all || 0).toLocaleString() + ')';
      document.getElementById('logFilterErrors').textContent = 'Errors only (' + Number(data.total_errors || 0).toLocaleString() + ')';
      document.querySelectorAll('#sec-monitor-detail [data-log-filter]').forEach((b) => {
        const isAct = b.dataset.logFilter === detailLogFilter;
        b.classList.toggle('active', isAct);
        b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      });

      const tbody = document.getElementById('detailLogsBody');
      const logs = data.logs || [];
      const isHb = activeMonitorData && activeMonitorData.type === 'heartbeat';
      if (!logs.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="color:var(--text-secondary);padding:20px 16px">' + (detailLogFilter === 'errors' ? 'No errors recorded in check history.' : 'No check logs recorded yet.') + '</td></tr>';
      } else {
        tbody.innerHTML = logs.map((l) => {
          const isUp = l.status === 'up';
          const statusLbl = isHb ? (isUp ? 'Ping OK' : 'Missed') : (isUp ? 'Up' : 'Down');
          const codeTxt = isHb ? 'PING' : (l.status_code != null ? String(l.status_code) : (isUp ? '200' : 'ERR'));
          const codeCls = isHb ? 'muted' : (isUp ? 'up' : 'down');
          const latTxt = l.latency_ms != null ? l.latency_ms.toLocaleString() + ' ms' : '';
          const msgTxt = l.error ? l.error : (isHb ? 'Heartbeat received on schedule' : 'OK');
          return '<tr>' +
            '<td class="mono num" style="color:var(--text-secondary);white-space:nowrap">' + esc(fmtUtcShort(l.checked_at)) + '</td>' +
            '<td><span class="pill ' + (isUp ? 'up' : 'down') + '"><span class="dot ' + (isUp ? 'up' : 'down') + '"></span>' + statusLbl + '</span></td>' +
            '<td><span class="code-badge ' + codeCls + ' mono">' + esc(codeTxt) + '</span></td>' +
            '<td class="mono num" style="text-align:right;font-weight:500;' + (!isUp ? 'color:var(--down)' : '') + '">' + esc(latTxt) + '</td>' +
            '<td class="' + (!isUp ? 'mono' : '') + '" style="font-size:12px;color:' + (!isUp ? 'var(--down)' : 'var(--text-secondary)') + '">' + esc(msgTxt) + '</td>' +
          '</tr>';
        }).join('');
      }
      renderPager('detailLogsPager', data.page || 1, data.totalPages || 1, data.total || 0, 'loadDetailLogs');
    };

    window.openMonitorDetail = async (id, win = '24h') => {
      activeMonitorId = id;
      detailWindow = win;
      detailLogFilter = 'all';
      detailLogsPage = 1;
      for (const s of ['monitors', 'incidents', 'alerts', 'appearance']) {
        document.getElementById('sec-' + s).classList.add('hidden');
      }
      document.getElementById('sec-monitor-detail').classList.remove('hidden');
      document.querySelectorAll('.side-item').forEach((b) => {
        b.classList.toggle('active', b.dataset.section === 'monitors');
      });
      const targetHash = '#monitor/' + encodeURIComponent(id);
      if (location.hash !== targetHash) {
        history.replaceState(null, '', location.pathname + location.search + targetHash);
      }
      await Promise.all([loadDetailMetrics(), loadDetailLogs(1)]);
    };

    window.closeMonitorDetail = () => {
      switchSection('monitors');
      loadMonitors(monitorsPage);
    };

    window.setDetailWindow = (win) => {
      detailWindow = win;
      loadDetailMetrics();
    };

    window.setDetailLogFilter = (f) => {
      detailLogFilter = f;
      detailLogsPage = 1;
      loadDetailLogs(1);
    };

    window.runSingleCheck = async (id) => {
      const btn = document.getElementById('detailRunBtn');
      if (btn) btn.disabled = true;
      try {
        const res = await fetch('/api/admin/monitors/' + encodeURIComponent(id) + '/check-now', { method: 'POST' });
        const d = await res.json().catch(() => ({}));
        if (!res.ok) {
          toast('Check failed: ' + (d.error || 'error'));
          return;
        }
        toast(d.rawStatus === 'up' ? 'Check OK (' + (d.latencyMs ?? 0) + 'ms)' : 'Check failed: ' + (d.error || 'down'));
        await Promise.all([loadDetailMetrics(), loadDetailLogs(1), loadMonitors(monitorsPage), loadIncidents(incidentsPage)]);
      } finally {
        if (btn) btn.disabled = false;
      }
    };

    window.loadIncidents = async (page = incidentsPage) => {
      incidentsPage = page;
      const res = await fetch('/api/admin/incidents?page=' + page + '&limit=15');
      const data = await res.json();
      const incs = data.incidents || [];
      document.getElementById('navIncidentCount').textContent = String(data.ongoing || data.total || 0);
      const incEl = document.getElementById('adminIncidents');
      incEl.innerHTML = !incs.length
        ? '<div style="padding:20px;color:var(--text-muted)">No incidents recorded.</div>'
        : incs.map((i) =>
            '<div class="inc-row">' +
              '<div class="inc-top">' +
                '<div style="display:flex;align-items:center;gap:8px"><strong>' + esc(i.monitor_name) + '</strong><span class="pill ' + (i.resolved_at ? 'up' : 'down') + '">' + (i.resolved_at ? 'Resolved' : 'Ongoing') + '</span></div>' +
                '<span class="num" style="font-size:12px;color:var(--text-muted)">' + new Date(i.started_at).toLocaleString() + '</span>' +
              '</div>' +
              '<div class="inc-sub">' + esc(i.reason || i.kind) + '</div>' +
            '</div>'
          ).join('');
      renderPager('incidentsPager', data.page || 1, data.totalPages || 1, data.total || 0, 'loadIncidents');
    };

    window.toggleAddAlert = (force) => {
      const card = document.getElementById('addAlertCard');
      if (typeof force === 'boolean') card.classList.toggle('hidden', !force);
      else card.classList.toggle('hidden');
    };

    window.loadAlerts = async () => {
      loadDeliveries();
      const res = await fetch('/api/admin/alerts');
      const { channels } = await res.json();
      const list = channels || [];
      const tbody = document.getElementById('alertsBody');
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted);padding:24px 16px">No alert channels configured yet. Click "+ Add channel" to add Discord, Slack, or a custom webhook.</td></tr>';
        return;
      }
      tbody.innerHTML = list.map((ch) => {
        const active = ch.is_enabled === 1;
        return '<tr>' +
          '<td><strong>' + esc(ch.name) + '</strong><span class="target-sub mono">' + esc(ch.url) + '</span></td>' +
          '<td><span class="pill ' + (ch.type === 'discord' ? 'teal' : 'muted') + '">' + esc(ch.type.toUpperCase()) + '</span></td>' +
          '<td><span class="pill ' + (active ? 'up' : 'warn') + '"><span class="dot ' + (active ? 'up' : 'warn') + '"></span>' + (active ? 'Active' : 'Paused') + '</span></td>' +
          '<td style="text-align:right"><div class="actions">' +
            '<button class="btn-icon ghost" title="Send test alert" aria-label="Send test alert" onclick="testChannel(\\'' + esc(ch.id) + '\\')">' + IC_BELL + '</button>' +
            '<button class="btn-icon ghost" title="' + (active ? 'Pause channel' : 'Resume channel') + '" aria-label="' + (active ? 'Pause channel' : 'Resume channel') + '" onclick="toggleChannel(\\'' + esc(ch.id) + '\\',' + (active ? 0 : 1) + ')">' + (active ? IC_PAUSE : IC_PLAY) + '</button>' +
            '<button class="btn-icon danger" title="Delete channel" aria-label="Delete channel" onclick="deleteChannel(\\'' + esc(ch.id) + '\\')">' + IC_TRASH + '</button>' +
          '</div></td>' +
        '</tr>';
      }).join('');
    };

    window.loadDeliveries = async () => {
      const tbody = document.getElementById('deliveriesBody');
      const res = await fetch('/api/admin/alert-deliveries');
      if (!res.ok) { tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted)">Delivery log unavailable.</td></tr>'; return; }
      const { deliveries, summary, max_attempts } = await res.json();
      const s = summary || {};
      document.getElementById('deliverySummary').textContent =
        (s.sent || 0) + ' sent · ' + (s.pending || 0) + ' retrying · ' + (s.failed || 0) + ' failed';
      const list = deliveries || [];
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted);padding:20px 16px">No alerts delivered yet.</td></tr>';
        return;
      }
      const pillFor = { sent: 'up', pending: 'warn', failed: 'down', superseded: 'muted' };
      tbody.innerHTML = list.map((d) => {
        const label = d.status === 'pending'
          ? 'Retrying · attempt ' + d.attempts + '/' + max_attempts + ' · next ' + fmtRelTime(d.next_attempt_at)
          : d.status === 'sent' ? 'Delivered ' + fmtRelTime(d.delivered_at || d.updated_at)
          : d.status === 'failed' ? 'Failed after ' + d.attempts + ' attempt(s)'
          : 'Superseded by recovery';
        return '<tr>' +
          '<td><strong>' + esc(String(d.event).replace('_', ' ').toUpperCase()) + '</strong><span class="target-sub">' + esc(d.monitor_name || 'Deleted monitor') + ' · ' + esc(fmtRelTime(d.created_at)) + '</span></td>' +
          '<td>' + esc(d.channel_name) + '</td>' +
          '<td><span class="pill ' + (pillFor[d.status] || 'muted') + '">' + esc(label) + '</span>' +
            (d.last_error && d.status !== 'sent' ? '<span class="target-sub mono">' + esc(d.last_error) + '</span>' : '') + '</td>' +
          '<td style="text-align:right">' + (d.status === 'failed'
            ? '<button class="btn" type="button" onclick="retryDelivery(' + Number(d.id) + ')">Retry</button>'
            : '') + '</td>' +
        '</tr>';
      }).join('');
    };
    window.retryDelivery = async (id) => {
      const res = await fetch('/api/admin/alert-deliveries/' + id + '/retry', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      toast(res.ok ? (d.sent ? 'Alert delivered' : 'Retry queued — provider still failing') : (d.error || 'Retry failed'));
      loadDeliveries();
    };

    window.testChannel = async (id) => {
      const res = await fetch('/api/admin/alerts/' + encodeURIComponent(id) + '/test', { method: 'POST' });
      const d = await res.json();
      toast(d.sent ? 'Test alert delivered' : 'Test alert failed — check webhook URL');
    };
    window.toggleChannel = async (id, enabled) => {
      await fetch('/api/admin/alerts/' + encodeURIComponent(id), {
        method: 'PATCH', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ is_enabled: enabled })
      });
      toast(enabled ? 'Channel resumed' : 'Channel paused');
      loadAlerts();
    };
    window.deleteChannel = async (id) => {
      if (!confirm('Remove this alert channel?')) return;
      await fetch('/api/admin/alerts/' + encodeURIComponent(id), { method: 'DELETE' });
      toast('Channel removed');
      loadAlerts();
    };

    async function loadAdmin() {
      const [sRes, tRes] = await Promise.all([
        fetch('/api/admin/settings'),
        fetch('/api/admin/themes'),
        loadMonitors(monitorsPage),
        loadIncidents(incidentsPage),
        loadAlerts()
      ]);
      const { settings, maxLogoKb, minIntervalSec } = await sRes.json();
      const { themes: importedThemes } = await tRes.json();

      const minInt = Number(minIntervalSec) || 60;
      const intInput = document.getElementById('intervalInput');
      const intHint = document.getElementById('intervalHint');
      if (intInput) intInput.min = String(minInt);
      if (intHint) {
        intHint.textContent = minInt >= 60
          ? 'Min 60s on Cloudflare Workers (1-min cron).'
          : 'Min ' + minInt + 's in this Node/Docker runtime.';
      }

      document.getElementById('siteTitleInput').value = settings.site_title || '';
      document.getElementById('brandLogoInput').value = settings.brand_logo_url || '';
      document.getElementById('hideAdminLinkInput').checked = settings.hide_admin_link === '1';
      const hasUploaded = settings.has_uploaded_logo === '1';
      document.getElementById('removeLogoBtn').classList.toggle('hidden', !hasUploaded);
      document.getElementById('logoUploadHint').textContent = hasUploaded
        ? 'Uploaded logo active (header + favicon). Uploading a new image or saving a URL replaces it.'
        : 'Auto-compressed to 128x128 WebP (max ' + (maxLogoKb || 64) + ' KB). Also updates the site favicon.';

      themeCatalog = [
        ...BUILT_IN_THEMES,
        ...(importedThemes || []).map((t) => ({
          id: t.id,
          rawId: t.rawId,
          name: t.name + ' (imported)',
          mode: t.mode,
          swatches: t.swatches,
          imported: true,
        })),
      ];
      const sel = document.getElementById('themeSelect');
      sel.innerHTML = themeCatalog
        .map((t) => '<option value="' + esc(t.id) + '">' + esc(t.name) + ' — ' + esc(t.mode) + '</option>')
        .join('');
      const currentTheme = settings.theme_preset || 'instrument';
      sel.value = themeCatalog.some((t) => t.id === currentTheme) ? currentTheme : 'instrument';
      syncThemePreviewMeta();
    }

    const BUILT_IN_THEMES = ${JSON.stringify(builtInThemeMeta)};
    let themeCatalog = [...BUILT_IN_THEMES];

    function syncThemePreviewMeta() {
      const id = document.getElementById('themeSelect').value;
      const found = themeCatalog.find((t) => t.id === id);
      const sw = document.getElementById('themeSwatches');
      sw.innerHTML = found ? found.swatches.map((hex) => '<span class="swatch" style="background:' + esc(hex) + '"></span>').join('') : '';
      document.getElementById('deleteThemeBtn').classList.toggle('hidden', !(found && found.imported));
    }
    document.getElementById('themeSelect').addEventListener('change', syncThemePreviewMeta);

    async function compressLogoFile(file) {
      const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(String(r.result || ''));
        r.onerror = () => rej(new Error('Failed to read image'));
        r.readAsDataURL(file);
      });
      const img = await new Promise((res, rej) => {
        const el = new Image();
        el.onload = () => res(el);
        el.onerror = () => rej(new Error('Unsupported or corrupt image'));
        el.src = dataUrl;
      });
      const scale = Math.min(1, 128 / Math.max(img.width || 1, img.height || 1));
      const c = Object.assign(document.createElement('canvas'), {
        width: Math.max(1, Math.round((img.width || 128) * scale)),
        height: Math.max(1, Math.round((img.height || 128) * scale)),
      });
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const webp = c.toDataURL('image/webp', 0.85);
      return webp.startsWith('data:image/webp;') ? webp : c.toDataURL('image/png');
    }

    async function saveLogoData(dataUri, okMsg) {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ brand_logo_data: dataUri })
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { toast('Logo error: ' + (d.error || 'failed')); return; }
      toast(okMsg);
      setTimeout(() => location.reload(), 400);
    }

    document.getElementById('logoFileInput').addEventListener('change', async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try { await saveLogoData(await compressLogoFile(file), 'Logo uploaded — reloading...'); }
      catch (err) { toast(err && err.message ? err.message : 'Failed to process image'); }
      finally { e.target.value = ''; }
    });
    document.getElementById('removeLogoBtn').addEventListener('click', () => saveLogoData('', 'Uploaded logo removed — reloading...'));

    document.getElementById('brandForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await fetch('/api/admin/settings', {
        method: 'PUT', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          site_title: document.getElementById('siteTitleInput').value,
          brand_logo_url: document.getElementById('brandLogoInput').value,
          hide_admin_link: document.getElementById('hideAdminLinkInput').checked
        })
      });
      const d = await res.json();
      if (!res.ok) { toast('Error: ' + (d.error || 'failed')); return; }
      toast('Brand saved — reloading...');
      setTimeout(() => location.reload(), 400);
    });

    window.loadThemeTemplate = () => {
      const tpl = {
        id: 'acme-brand',
        name: 'Company Brand Theme',
        mode: 'adaptive',
        light: {
          bg: '#f8fafc', surface: '#ffffff', surface_subtle: '#f1f5f9', border: '#e2e8f0',
          text: '#0f172a', text_secondary: '#475569', accent: '#2563eb', teal: '#0284c7',
          up: '#16a34a', down: '#dc2626', warn: '#d97706', radius: '8px'
        },
        dark: {
          bg: '#0b1120', surface: '#0f172a', surface_subtle: '#1e293b', border: '#263248',
          text: '#f8fafc', text_secondary: '#94a3b8', accent: '#3b82f6', teal: '#38bdf8',
          up: '#22c55e', down: '#f87171', warn: '#fbbf24', radius: '8px'
        }
      };
      document.getElementById('customThemeJson').value = JSON.stringify(tpl, null, 2);
      toast('Template loaded');
    };
    async function importThemeText(rawText) {
      const res = await fetch('/api/admin/themes', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ theme_json: rawText })
      });
      const d = await res.json();
      if (!res.ok) { toast('Invalid theme: ' + (d.error || 'validation failed')); return; }
      document.getElementById('customThemeWrap').classList.add('hidden');
      toast('Theme "' + d.name + '" imported');
      await loadAdmin();
      document.getElementById('themeSelect').value = d.id;
      syncThemePreviewMeta();
    }
    document.getElementById('themeFileInput').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      await importThemeText(text);
      e.target.value = '';
    });
    document.getElementById('importThemeBtn').addEventListener('click', async () => {
      await importThemeText(document.getElementById('customThemeJson').value);
    });
    document.getElementById('deleteThemeBtn').addEventListener('click', async () => {
      const id = document.getElementById('themeSelect').value;
      const found = themeCatalog.find((t) => t.id === id && t.imported);
      if (!found || !confirm('Remove this imported theme?')) return;
      await fetch('/api/admin/themes/' + encodeURIComponent(found.rawId), { method: 'DELETE' });
      toast('Theme removed');
      loadAdmin();
    });
    document.getElementById('saveThemeBtn').addEventListener('click', async () => {
      const preset = document.getElementById('themeSelect').value;
      const res = await fetch('/api/admin/settings', {
        method: 'PUT', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ theme_preset: preset })
      });
      const d = await res.json();
      if (!res.ok) { toast('Error: ' + (d.error || 'failed')); return; }
      toast('Theme applied — reloading...');
      setTimeout(() => location.reload(), 400);
    });

    window.exportConfig = (includeSecrets) => {
      const qs = includeSecrets ? '?download=1&include_secrets=1' : '?download=1';
      location.assign('/api/admin/config/export' + qs);
    };
    const cfgImportEl = document.getElementById('configImportInput');
    if (cfgImportEl) {
      cfgImportEl.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        try {
          const text = await file.text();
          const parsed = JSON.parse(text);
          const res = await fetch('/api/admin/config/import', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(parsed)
          });
          const data = await res.json();
          if (!res.ok) { toast('Import failed: ' + (data.error || 'invalid JSON')); return; }
          const imp = data.imported || {};
          toast('Imported ' + (imp.monitors || 0) + ' monitors, ' + (imp.alert_channels || 0) + ' alerts');
          loadAdmin();
        } catch {
          toast('Invalid JSON file');
        } finally {
          e.target.value = '';
        }
      });
    }

    window.togglePause = async (id, paused) => {
      await fetch('/api/admin/monitors/' + encodeURIComponent(id), {
        method: 'PATCH', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ is_paused: paused })
      });
      toast(paused ? 'Monitor paused' : 'Monitor resumed');
      loadMonitors(monitorsPage);
      if (activeMonitorId === id) loadDetailMetrics();
    };
    window.silenceMonitor = async (id, currentlySilenced) => {
      let mins = 0;
      if (!currentlySilenced) {
        const raw = prompt('Silence alerts for how many minutes? (e.g. 15, 30, 60, 240)', '30');
        if (raw === null) return;
        mins = Math.round(Number(raw));
        if (!Number.isFinite(mins) || mins <= 0) {
          toast('Enter a positive number of minutes');
          return;
        }
      }
      await fetch('/api/admin/monitors/' + encodeURIComponent(id), {
        method: 'PATCH', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ silence_minutes: mins })
      });
      toast(mins > 0 ? 'Alerts silenced for ' + mins + 'm' : 'Maintenance silence ended');
      loadMonitors(monitorsPage);
      if (activeMonitorId === id) loadDetailMetrics();
    };
    window.delMonitor = async (id) => {
      if (!confirm('Delete this monitor and its history?')) return;
      await fetch('/api/admin/monitors/' + encodeURIComponent(id), { method: 'DELETE' });
      toast('Monitor deleted');
      if (activeMonitorId === id) {
        closeMonitorDetail();
      } else {
        loadMonitors(monitorsPage);
      }
    };

    document.getElementById('logoutBtn').addEventListener('click', async () => {
      const res = await fetch('/api/admin/logout', { method: 'POST' });
      const data = await res.json().catch(() => ({}));
      if (data.redirect) location.assign(data.redirect);
      else location.reload();
    });
    document.getElementById('runNowBtn').addEventListener('click', async () => {
      const res = await fetch('/api/admin/check-now', { method: 'POST' });
      const d = await res.json();
      toast('Checked ' + d.httpChecked + ' HTTP, ' + d.heartbeatsChecked + ' heartbeats');
      loadMonitors(monitorsPage);
      loadIncidents(incidentsPage);
    });
    document.getElementById('addForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const isEdit = Boolean(editingMonitorId);
      const editedId = editingMonitorId;
      const payload = {
        name: fd.get('name'),
        type: document.getElementById('typeSelect').value,
        url: fd.get('url') || null,
        expected_status: Number(fd.get('expected_status') || 200),
        expected_body: fd.get('expected_body') || null,
        request_headers: collectRequestHeaders(),
        clear_request_headers: Boolean(fd.get('clear_request_headers')),
        failure_threshold: Number(fd.get('failure_threshold') || 2),
        interval_sec: Number(fd.get('interval_sec') || 60),
        grace_sec: Number(fd.get('grace_sec') || 60),
        is_public: fd.get('is_public') ? 1 : 0,
        check_ssl: fd.get('check_ssl') ? 1 : 0
      };
      const endpoint = isEdit ? '/api/admin/monitors/' + encodeURIComponent(editingMonitorId) : '/api/admin/monitors';
      const res = await fetch(endpoint, {
        method: isEdit ? 'PATCH' : 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) { toast('Error: ' + (data.error || 'failed')); return; }
      editingMonitorId = null;
      document.getElementById('typeSelect').disabled = false;
      e.target.reset(); syncType(); closeDrawer();
      toast(isEdit ? 'Monitor updated' : 'Monitor created');
      loadMonitors(isEdit ? monitorsPage : 1);
      if (isEdit && activeMonitorId && activeMonitorId === editedId) {
        loadDetailMetrics();
      }
    });
    document.getElementById('addAlertForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const res = await fetch('/api/admin/alerts', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({
          name: fd.get('name'),
          type: fd.get('type'),
          url: fd.get('url')
        })
      });
      const data = await res.json();
      if (!res.ok) { toast('Error: ' + (data.error || 'failed')); return; }
      e.target.reset();
      toggleAddAlert(false);
      toast('Alert channel added');
      loadAlerts();
    });

    syncType();
    loadAdmin().then(() => {
      if (location.hash.startsWith('#monitor/')) {
        const deepId = decodeURIComponent(location.hash.slice('#monitor/'.length));
        if (deepId) openMonitorDetail(deepId);
      }
    });
`;
}
