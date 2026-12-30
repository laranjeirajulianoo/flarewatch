import { type Messages, stringsFor } from "../../i18n/index.js";
import { ICONS } from "../shared.js";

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

export function renderAdminCoreScript(icons: AdminScriptIcons, messages: Messages = stringsFor("en")): string {
  const { copyIcon, editIcon, pauseIcon, playIcon, trashIcon } = icons;
  return `
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    // Client mirror of src/ui/html.ts: interpolations are escaped by default;
    // raw() is only for trusted fragments (icons, already-built markup).
    const RAW_HTML = Symbol('RawHtml');
    const raw = (trusted) => ({ [RAW_HTML]: true, value: String(trusted ?? '') });
    const serializeHtml = (v) => {
      if (v == null || v === false || v === true) return '';
      if (Array.isArray(v)) return v.map(serializeHtml).join('');
      if (typeof v === 'object' && RAW_HTML in v) return v.value;
      return esc(v);
    };
    const html = (strings, ...values) => strings.reduce((out, part, i) => out + part + (i < values.length ? serializeHtml(values[i]) : ''), '');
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
    const L = ${JSON.stringify(messages).replace(/<\//g, "<\\/")};
    const fmt = (tpl, vars) => tpl.replace(/\\{(\\w+)\\}/g, (_, k) => vars[k] ?? '');

    const toast = (msg) => {
      const el = document.getElementById('toast');
      el.textContent = msg; el.style.display = 'block';
      setTimeout(() => el.style.display = 'none', 2500);
    };
    window.copyText = async (text, label) => {
      try { await navigator.clipboard.writeText(text); toast(fmt(L.copied, { label })); }
      catch { toast(L.copyFailed); }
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
      document.getElementById('toggleRawHeadersBtn').textContent = L.editRaw;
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
      keyInp.setAttribute('aria-label', L.headerName);
      const valInp = document.createElement('input');
      valInp.type = isSensitiveHeader(k) ? 'password' : 'text';
      valInp.className = 'mono hdr-v';
      valInp.placeholder = 'Bearer ...';
      valInp.value = v;
      valInp.autocomplete = 'off';
      valInp.setAttribute('aria-label', L.headerValue);
      keyInp.addEventListener('input', () => {
        valInp.type = isSensitiveHeader(keyInp.value) ? 'password' : 'text';
      });
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn-icon danger';
      rmBtn.title = L.removeHeader;
      rmBtn.setAttribute('aria-label', L.removeHeader);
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
        btn.textContent = L.keyValue;
      } else {
        const raw = rawEl.value.trim();
        document.getElementById('headerRows').innerHTML = '';
        if (raw) {
          if (raw.startsWith('{')) {
            try {
              const obj = JSON.parse(raw);
              for (const [k, v] of Object.entries(obj)) addHeaderRow(k, String(v ?? ''));
            } catch {
              toast(L.invalidJsonHeaders);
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
        btn.textContent = L.editRaw;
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
      document.getElementById('drawerTitle').textContent = L.newMonitor;
      document.getElementById('drawerSubmitBtn').textContent = L.createMonitor;
      document.getElementById('savedHeadersHint').textContent = L.headersEncryptedHint;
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
      form.elements.recovery_threshold.value = String(m.recovery_threshold ?? 1);
      form.elements.expected_body.value = m.expected_body || '';
      form.elements.is_public.checked = m.is_public !== 0;
      form.elements.check_ssl.checked = m.check_ssl !== 0;
      document.getElementById('drawerTitle').textContent = L.editMonitor;
      document.getElementById('drawerSubmitBtn').textContent = L.saveChanges;
      const hasHeaders = Boolean(m.has_custom_headers);
      const headerNames = Array.isArray(m.custom_header_names) ? m.custom_header_names.join(', ') : '';
      document.getElementById('savedHeadersHint').textContent = hasHeaders
        ? fmt(L.encryptedSaved, { names: headerNames || L.present })
        : L.headersEncryptedHint;
      document.getElementById('clearHeadersWrap').classList.toggle('hidden', !hasHeaders);
      document.getElementById('clearHeadersInput').checked = false;
      document.getElementById('advancedHttpWrap').open = Boolean(
        m.expected_body || hasHeaders || (m.failure_threshold && m.failure_threshold !== 2) || (m.recovery_threshold && m.recovery_threshold !== 1)
      );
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
      if (!ts) return L.never;
      const diff = Date.now() - ts;
      if (diff < 0) return fmt(L.futureTemplate, { v: fmtDurationMs(-diff) });
      if (diff < 15000) return L.justNow;
      return fmt(L.agoTemplate, { v: fmtDurationMs(diff) });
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
        '<span class="num">' + fmt(L.pageOf, { page, pages: totalPages, total }) + '</span>' +
        '<div class="pager-btns">' +
          '<button class="btn" type="button" ' + (page <= 1 ? 'disabled' : 'onclick="' + fnName + '(' + (page - 1) + ')"') + '>' + L.prev + '</button>' +
          '<button class="btn" type="button" ' + (page >= totalPages ? 'disabled' : 'onclick="' + fnName + '(' + (page + 1) + ')"') + '>' + L.next + '</button>' +
        '</div>';
    }

`;
}
