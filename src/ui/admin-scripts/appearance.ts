import type { BuiltInThemeMeta } from "./core.js";

export function renderAdminAppearanceScript(builtInThemeMeta: BuiltInThemeMeta[]): string {
  return `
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
          const isYaml = /\\.ya?ml$/i.test(file.name || '');
          const res = await fetch('/api/admin/config/import' + (isYaml ? '?format=upptime' : ''), {
            method: 'POST',
            headers: { 'Content-Type': isYaml ? 'text/plain; charset=utf-8' : 'application/json' },
            body: text
          });
          const data = await res.json();
          if (!res.ok) { toast('Import failed: ' + (data.error || 'invalid config')); return; }
          const imp = data.imported || {};
          const skipCount = Array.isArray(data.skipped) ? data.skipped.length : 0;
          const skipNote = skipCount ? ' (' + skipCount + ' skipped)' : '';
          toast('Imported ' + (imp.monitors || 0) + ' monitors, ' + (imp.alert_channels || 0) + ' alerts from ' + (data.source_format || 'config') + skipNote);
          loadAdmin();
        } catch {
          toast('Import failed — check file format');
        } finally {
          e.target.value = '';
        }
      });
    }

`;
}
