export function renderAdminActionsScript(): string {
  return `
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
        recovery_threshold: Number(fd.get('recovery_threshold') || 1),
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
