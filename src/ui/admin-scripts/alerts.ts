export function renderAdminAlertsScript(): string {
  return `
    window.loadIncidents = async (page = incidentsPage) => {
      incidentsPage = page;
      const res = await fetch('/api/admin/incidents?page=' + page + '&limit=15');
      const data = await res.json();
      const incs = data.incidents || [];
      document.getElementById('navIncidentCount').textContent = String(data.ongoing || data.total || 0);
      const incEl = document.getElementById('adminIncidents');
      incEl.innerHTML = !incs.length
        ? '<div style="padding:20px;color:var(--text-muted)">' + L.noIncidents + '</div>'
        : incs.map((i) => html\`
            <div class="inc-row">
              <div class="inc-top">
                <div style="display:flex;align-items:center;gap:8px"><strong>\${i.monitor_name}</strong><span class="pill \${i.resolved_at ? 'up' : 'down'}">\${i.resolved_at ? L.resolved : L.ongoing}</span></div>
                <span class="num" style="font-size:12px;color:var(--text-muted)">\${new Date(i.started_at).toLocaleString()}</span>
              </div>
              <div class="inc-sub">\${i.reason || i.kind}</div>
            </div>\`).join('');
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
        tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted);padding:24px 16px">' + L.noAlertChannels + '</td></tr>';
        return;
      }
      tbody.innerHTML = list.map((ch) => {
        const active = ch.is_enabled === 1;
        return html\`<tr>
          <td><strong>\${ch.name}</strong><span class="target-sub mono">\${ch.url}</span></td>
          <td><span class="pill \${ch.type === 'discord' ? 'teal' : 'muted'}">\${String(ch.type).toUpperCase()}</span></td>
          <td><span class="pill \${active ? 'up' : 'warn'}"><span class="dot \${active ? 'up' : 'warn'}"></span>\${active ? L.active : L.paused}</span></td>
          <td style="text-align:right"><div class="actions">
            <button class="btn-icon ghost" title="\${L.sendTestAlert}" aria-label="\${L.sendTestAlert}" onclick="testChannel('\${ch.id}')">\${raw(IC_BELL)}</button>
            <button class="btn-icon ghost" title="\${active ? L.pauseChannel : L.resumeChannel}" aria-label="\${active ? L.pauseChannel : L.resumeChannel}" onclick="toggleChannel('\${ch.id}',\${active ? 0 : 1})">\${raw(active ? IC_PAUSE : IC_PLAY)}</button>
            <button class="btn-icon danger" title="\${L.deleteChannel}" aria-label="\${L.deleteChannel}" onclick="deleteChannel('\${ch.id}')">\${raw(IC_TRASH)}</button>
          </div></td>
        </tr>\`;
      }).join('');
    };

    window.loadDeliveries = async () => {
      const tbody = document.getElementById('deliveriesBody');
      const res = await fetch('/api/admin/alert-deliveries');
      if (!res.ok) { tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted)">' + L.deliveryUnavailable + '</td></tr>'; return; }
      const { deliveries, summary, max_attempts } = await res.json();
      const s = summary || {};
      document.getElementById('deliverySummary').textContent =
        fmt(L.deliverySummary, { sent: s.sent || 0, pending: s.pending || 0, failed: s.failed || 0 });
      const list = deliveries || [];
      if (!list.length) {
        tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted);padding:20px 16px">' + L.noDeliveries + '</td></tr>';
        return;
      }
      const pillFor = { sent: 'up', pending: 'warn', failed: 'down', superseded: 'muted' };
      tbody.innerHTML = list.map((d) => {
        const label = d.status === 'pending'
          ? fmt(L.retryingAttempt, { a: d.attempts, max: max_attempts, t: fmtRelTime(d.next_attempt_at) })
          : d.status === 'sent' ? fmt(L.deliveredAt, { t: fmtRelTime(d.delivered_at || d.updated_at) })
          : d.status === 'failed' ? fmt(L.failedAfter, { n: d.attempts })
          : L.superseded;
        return html\`<tr>
          <td><strong>\${String(d.event).replace('_', ' ').toUpperCase()}</strong><span class="target-sub">\${d.monitor_name || L.deletedMonitor} · \${fmtRelTime(d.created_at)}</span></td>
          <td>\${d.channel_name}</td>
          <td><span class="pill \${pillFor[d.status] || 'muted'}">\${label}</span>\${d.last_error && d.status !== 'sent' ? raw(html\`<span class="target-sub mono">\${d.last_error}</span>\`) : ''}</td>
          <td style="text-align:right">\${d.status === 'failed' ? raw(html\`<button class="btn" type="button" onclick="retryDelivery(\${Number(d.id)})">\${L.retry}</button>\`) : ''}</td>
        </tr>\`;
      }).join('');
    };
    window.retryDelivery = async (id) => {
      const res = await fetch('/api/admin/alert-deliveries/' + id + '/retry', { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      toast(res.ok ? (d.sent ? L.alertDelivered : L.retryQueued) : (d.error || L.retryFailed));
      loadDeliveries();
    };

    window.testChannel = async (id) => {
      const res = await fetch('/api/admin/alerts/' + encodeURIComponent(id) + '/test', { method: 'POST' });
      const d = await res.json();
      toast(d.sent ? L.testDelivered : L.testFailed);
    };
    window.toggleChannel = async (id, enabled) => {
      await fetch('/api/admin/alerts/' + encodeURIComponent(id), {
        method: 'PATCH', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ is_enabled: enabled })
      });
      toast(enabled ? L.channelResumed : L.channelPaused);
      loadAlerts();
    };
    window.deleteChannel = async (id) => {
      if (!confirm(L.removeChannelConfirm)) return;
      await fetch('/api/admin/alerts/' + encodeURIComponent(id), { method: 'DELETE' });
      toast(L.channelRemoved);
      loadAlerts();
    };

`;
}
