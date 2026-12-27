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

`;
}
