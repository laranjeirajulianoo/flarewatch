export function renderAdminMonitorDetailScript(): string {
  return `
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
        const isBelowSla = sum.uptime_pct != null && sum.uptime_pct < 99;
        const upBadgeCls = sum.uptime_pct == null ? 'muted' : (isDown || isBelowSla ? 'down' : 'up');
        const upBadgeTxt = sum.uptime_pct == null ? 'NEW' : (isDown ? 'DOWN' : (isBelowSla ? 'BELOW SLA' : 'SLA OK'));
        const downMeta = sum.downtime_ms > 0
          ? fmtDurationMs(sum.downtime_ms) + ' downtime · ' + sum.total_checks.toLocaleString() + ' logged checks'
          : (sum.down_checks > 0 ? sum.down_checks + ' failed · ' : '0s downtime · ') + sum.total_checks.toLocaleString() + ' logged checks';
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

`;
}
