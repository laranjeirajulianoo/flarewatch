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
      for (const s of ['monitors', 'incidents', 'alerts', 'appearance']) {
        document.getElementById('sec-' + s).classList.toggle('hidden', s !== name);
      }
      document.querySelectorAll('.side-item').forEach((b) => {
        b.classList.toggle('active', b.dataset.section === name);
      });
    };
    window.setFilter = (f) => {
      activeFilter = f;
      monitorsPage = 1;
      document.querySelectorAll('.seg-tab').forEach((b) => b.classList.toggle('active', b.dataset.filter === f));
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
      const m = monitorsCache.find((item) => item.id === id);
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
        tbody.innerHTML = '<tr><td colspan="5" style="color:var(--text-muted);padding:24px 16px">No monitors match this filter.</td></tr>';
      } else {
        tbody.innerHTML = list.map((m) => {
          const pingUrl = m.type === 'heartbeat' && m.ping_token ? location.origin + '/api/ping/' + m.ping_token : '';
          const curlCmd = pingUrl ? 'curl -fsS -m 10 ' + pingUrl : '';
          const badgeMd = m.is_public ? '![' + String(m.name || 'Status').replace(/[\\[\\]]/g, '') + '](' + location.origin + '/badge/' + m.id + '.svg)' : '';
          const pillCls = m.is_paused ? 'warn' : m.status;
          const pillTxt = m.is_paused ? 'Paused' : m.status;
          return '<tr>' +
            '<td><strong>' + esc(m.name) + '</strong><span class="target-sub mono">' + esc(m.url || pingUrl || '—') + '</span></td>' +
            '<td><span class="pill ' + (m.type === 'heartbeat' ? 'teal' : 'muted') + '">' + esc(m.type.toUpperCase()) + '</span></td>' +
            '<td><span class="pill ' + esc(pillCls) + '"><span class="dot ' + esc(pillCls) + '"></span>' + esc(pillTxt) + '</span></td>' +
            '<td class="num" style="color:var(--text-secondary)">' + m.interval_sec + 's' + (m.type === 'heartbeat' ? ' +' + m.grace_sec + 's' : '') + '</td>' +
            '<td style="text-align:right"><div class="actions">' +
              (curlCmd ? '<button class="btn-icon ghost" title="Copy curl command" aria-label="Copy curl" onclick="copyText(\\'' + esc(curlCmd) + '\\',\\'curl command\\')">' + IC_COPY + '</button>' : '') +
              (badgeMd ? '<button class="btn-icon ghost" title="Copy SVG badge Markdown" aria-label="Copy SVG badge" onclick="copyText(\\'' + esc(badgeMd) + '\\',\\'Badge markdown\\')">' + IC_SHIELD + '</button>' : '') +
              '<button class="btn-icon ghost" title="Edit monitor" aria-label="Edit monitor" onclick="openEditMonitor(\\'' + esc(m.id) + '\\')">' + IC_EDIT + '</button>' +
              '<button class="btn-icon ghost" title="' + (m.is_paused ? 'Resume' : 'Pause') + '" aria-label="' + (m.is_paused ? 'Resume' : 'Pause') + '" onclick="togglePause(\\'' + esc(m.id) + '\\',' + (m.is_paused ? 0 : 1) + ')">' + (m.is_paused ? IC_PLAY : IC_PAUSE) + '</button>' +
              '<button class="btn-icon danger" title="Delete" aria-label="Delete" onclick="delMonitor(\\'' + esc(m.id) + '\\')">' + IC_TRASH + '</button>' +
            '</div></td>' +
          '</tr>';
        }).join('');
      }
      renderPager('monitorsPager', data.page || 1, data.totalPages || 1, data.total || 0, 'loadMonitors');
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
      const { settings, maxLogoKb } = await sRes.json();
      const { themes: importedThemes } = await tRes.json();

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

    window.togglePause = async (id, paused) => {
      await fetch('/api/admin/monitors/' + encodeURIComponent(id), {
        method: 'PATCH', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ is_paused: paused })
      });
      toast(paused ? 'Monitor paused' : 'Monitor resumed');
      loadMonitors(monitorsPage);
    };
    window.delMonitor = async (id) => {
      if (!confirm('Delete this monitor and its history?')) return;
      await fetch('/api/admin/monitors/' + encodeURIComponent(id), { method: 'DELETE' });
      toast('Monitor deleted');
      loadMonitors(monitorsPage);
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
    loadAdmin();
`;
}
