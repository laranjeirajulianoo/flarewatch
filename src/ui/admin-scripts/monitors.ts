export function renderAdminMonitorsScript(): string {
  return `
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
        tbody.innerHTML = '<tr><td colspan="7" style="color:var(--text-secondary);padding:24px 16px">' + L.noMonitorsMatch + '</td></tr>';
      } else {
        const nowMs = Date.now();
        tbody.innerHTML = list.map((m) => {
          const pingUrl = m.type === 'heartbeat' && m.ping_token ? location.origin + '/api/ping/' + m.ping_token : '';
          const curlCmd = pingUrl ? 'curl -fsS -m 10 ' + pingUrl : '';
          const badgeMd = m.is_public ? '![' + String(m.name || 'Status').replace(/[\\[\\]]/g, '') + '](' + location.origin + '/badge/' + m.id + '.svg)' : '';
          const pillCls = m.is_paused ? 'warn' : (m.status === 'pending' ? 'muted' : m.status);
          const pillTxt = m.is_paused ? L.paused : (m.status === 'up' ? L.up : m.status === 'down' ? L.down : L.pending);
          const uptimeHtml = m.uptime_24h != null
            ? html\`<span class="num mono" style="font-weight:500;\${m.status === 'down' || m.uptime_24h < 99 ? 'color:var(--down)' : ''}">\${Number(m.uptime_24h).toFixed(2)}%</span>\`
            : '';
          let latencyHtml = '';
          if (m.type === 'http' && m.last_latency_ms != null) {
            latencyHtml = html\`<span class="num mono" style="font-weight:500;\${m.status === 'down' ? 'color:var(--down)' : ''}">\${m.last_latency_ms} ms</span>\`;
          } else if (m.type === 'heartbeat' && m.last_ping_at) {
            latencyHtml = html\`<span class="num" style="font-size:12px;color:var(--text-secondary)">ping \${fmtRelTime(m.last_ping_at)}</span>\`;
          }
          // SSL badge ONLY when active & available — never renders "—"
          let sslHtml = '';
          if (m.type === 'http' && m.check_ssl === 1 && m.ssl_expires_at != null) {
            const days = Math.floor((m.ssl_expires_at - nowMs) / 86400000);
            const sslCls = days < 0 ? 'down' : (days <= 14 ? 'warn' : 'up');
            const sslTxt = days < 0 ? L.expired : days + 'd';
            sslHtml = html\`<span class="pill \${sslCls} mono num">\${sslTxt}</span>\`;
          }
          const privBadge = m.is_public === 0 ? '<span class="pill private">' + L.private + '</span>' : '';
          const cfBadge = m.cf_proxied ? html\`<span class="pill muted mono" title="\${L.cfProxiedTitle}">CF</span>\` : '';
          const isSilenced = m.silenced_until != null && m.silenced_until > nowMs;
          const silenceBadge = isSilenced
            ? html\`<span class="pill warn" title="\${fmt(L.silencedUntilTitle, { t: fmtUtcShort(m.silenced_until) })}">\${L.silenced} · \${fmtDurationMs(m.silenced_until - nowMs)}</span>\`
            : '';
          return html\`<tr class="mon-row" onclick="onMonitorRowClick(event,'\${m.id}')">
            <td><div class="mon-name-row"><button type="button" class="mon-open-btn" onclick="openMonitorDetail('\${m.id}')">\${m.name}</button>\${raw(privBadge)}\${raw(cfBadge)}\${raw(silenceBadge)}</div><span class="target-sub mono">\${m.url || pingUrl || ''}</span></td>
            <td><span class="pill \${m.type === 'heartbeat' ? 'teal' : 'muted'} mono">\${String(m.type).toUpperCase()}</span></td>
            <td><span class="pill \${pillCls}"><span class="dot \${pillCls}"></span>\${pillTxt}</span></td>
            <td style="text-align:right">\${raw(uptimeHtml)}</td>
            <td style="text-align:right">\${raw(latencyHtml)}</td>
            <td>\${raw(sslHtml)}</td>
            <td style="text-align:right"><div class="actions">
              <button class="btn-icon ghost" title="\${L.viewMetrics}" aria-label="\${L.viewMetrics}" onclick="openMonitorDetail('\${m.id}')">\${raw(IC_CHART)}</button>
              \${curlCmd ? raw(html\`<button class="btn-icon ghost" title="\${L.copyCurl}" aria-label="\${L.copyCurl}" onclick="copyText('\${curlCmd}','\${L.curlCommand}')">\${raw(IC_COPY)}</button>\`) : ''}
              \${badgeMd ? raw(html\`<button class="btn-icon ghost" title="\${L.copyBadge}" aria-label="\${L.copyBadge}" onclick="copyText('\${badgeMd}','\${L.badgeMarkdown}')">\${raw(IC_SHIELD)}</button>\`) : ''}
              <button class="btn-icon ghost" title="\${isSilenced ? L.endSilence : L.silenceAlerts}" aria-label="\${isSilenced ? L.endSilence : L.silenceAlerts}" onclick="silenceMonitor('\${m.id}',\${isSilenced ? 'true' : 'false'})">\${raw(IC_BELL)}</button>
              <button class="btn-icon ghost" title="\${L.editMonitor}" aria-label="\${L.editMonitor}" onclick="openEditMonitor('\${m.id}')">\${raw(IC_EDIT)}</button>
              <button class="btn-icon ghost" title="\${m.is_paused ? L.resume : L.pause}" aria-label="\${m.is_paused ? L.resume : L.pause}" onclick="togglePause('\${m.id}',\${m.is_paused ? 0 : 1})">\${raw(m.is_paused ? IC_PLAY : IC_PAUSE)}</button>
              <button class="btn-icon danger" title="\${L.delete}" aria-label="\${L.delete}" onclick="delMonitor('\${m.id}')">\${raw(IC_TRASH)}</button>
            </div></td>
          </tr>\`;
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
        return '<div style="padding:26px 0;text-align:center;color:var(--text-secondary);font-size:12.5px">' + L.noLatencySamples + '</div>';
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
        return html\`<line x1="\${padL}" y1="\${y}" x2="\${W - padR}" y2="\${y}" stroke="var(--border)" stroke-width="1"/><text x="\${padL - 6}" y="\${(Number(y) + 3.5).toFixed(1)}" text-anchor="end" font-size="10.5" fill="var(--text-secondary)" font-family="ui-monospace,SFMono-Regular,Menlo,monospace">\${val}</text>\`;
      }).join('');

      const p95Line = p95Ms != null
        ? html\`<line x1="\${padL}" y1="\${yOf(p95Ms).toFixed(1)}" x2="\${W - padR}" y2="\${yOf(p95Ms).toFixed(1)}" stroke="var(--accent)" stroke-width="1.25" stroke-dasharray="5 4"/>\`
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
          return html\`<circle cx="\${cx}" cy="\${cy}" r="4.5" fill="var(--down)"><title>\${tip}</title></circle>\`;
        })
        .join('');

      const singleDot = pts.length === 1
        ? html\`<circle cx="\${firstX}" cy="\${yOf(pts[0].val).toFixed(1)}" r="4" fill="var(--teal)"/>\`
        : '';

      const ticks = [0, Math.floor((buckets.length - 1) * 0.25), Math.floor((buckets.length - 1) * 0.5), Math.floor((buckets.length - 1) * 0.75), buckets.length - 1]
        .filter((v, i, arr) => v >= 0 && arr.indexOf(v) === i);
      const xLabels = ticks.map((idx, pos) => {
        const lbl = pos === ticks.length - 1 ? L.statNow : fmtAxisTime(buckets[idx].start_at, winKey);
        return html\`<span>\${lbl}</span>\`;
      }).join('');

      return html\`<svg class="latency-svg" viewBox="0 0 \${W} \${H}" role="img" aria-label="Response latency chart">\${raw(gridLines)}\${raw(p95Line)}\${areaPath ? raw(html\`<path d="\${areaPath}" fill="var(--teal-soft)"/>\`) : ''}\${pts.length > 1 ? raw(html\`<path d="\${linePath}" fill="none" stroke="var(--teal)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>\`) : raw(singleDot)}\${raw(failDots)}</svg><div class="metric-axis mono" style="padding-left:44px">\${raw(xLabels)}</div>\`;
    }

    async function loadDetailMetrics() {
      if (!activeMonitorId) return;
      const res = await fetch('/api/admin/monitors/' + encodeURIComponent(activeMonitorId) + '/metrics?window=' + encodeURIComponent(detailWindow));
      if (!res.ok) {
        toast(L.couldNotLoadMetrics);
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
      document.getElementById('logFilterAll').textContent = fmt(L.allCount, { n: Number(data.total_all || 0).toLocaleString() });
      document.getElementById('logFilterErrors').textContent = fmt(L.errorsCount, { n: Number(data.total_errors || 0).toLocaleString() });
      document.querySelectorAll('#sec-monitor-detail [data-log-filter]').forEach((b) => {
        const isAct = b.dataset.logFilter === detailLogFilter;
        b.classList.toggle('active', isAct);
        b.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      });

      const tbody = document.getElementById('detailLogsBody');
      const logs = data.logs || [];
      const isHb = activeMonitorData && activeMonitorData.type === 'heartbeat';
      if (!logs.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="color:var(--text-secondary);padding:20px 16px">' + (detailLogFilter === 'errors' ? L.noErrorsRecorded : L.noCheckLogs) + '</td></tr>';
      } else {
        tbody.innerHTML = logs.map((l) => {
          const isUp = l.status === 'up';
          const statusLbl = isHb ? (isUp ? L.pingOk : L.missed) : (isUp ? L.up : L.down);
          const codeTxt = isHb ? 'PING' : (l.status_code != null ? String(l.status_code) : (isUp ? '200' : 'ERR'));
          const codeCls = isHb ? 'muted' : (isUp ? 'up' : 'down');
          const latTxt = l.latency_ms != null ? l.latency_ms.toLocaleString() + ' ms' : '';
          const msgTxt = l.error ? l.error : (isHb ? L.heartbeatReceived : 'OK');
          return html\`<tr>
            <td class="mono num" style="color:var(--text-secondary);white-space:nowrap">\${fmtUtcShort(l.checked_at)}</td>
            <td><span class="pill \${isUp ? 'up' : 'down'}"><span class="dot \${isUp ? 'up' : 'down'}"></span>\${statusLbl}</span></td>
            <td><span class="code-badge \${codeCls} mono">\${codeTxt}</span></td>
            <td class="mono num" style="text-align:right;font-weight:500;\${!isUp ? 'color:var(--down)' : ''}">\${latTxt}</td>
            <td class="\${!isUp ? 'mono' : ''}" style="font-size:12px;color:\${!isUp ? 'var(--down)' : 'var(--text-secondary)'}">\${msgTxt}</td>
          </tr>\`;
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
          toast(fmt(L.checkFailed, { e: d.error || 'error' }));
          return;
        }
        toast(d.rawStatus === 'up' ? fmt(L.checkOk, { ms: d.latencyMs ?? 0 }) : fmt(L.checkFailed, { e: d.error || 'down' }));
        await Promise.all([loadDetailMetrics(), loadDetailLogs(1), loadMonitors(monitorsPage), loadIncidents(incidentsPage)]);
      } finally {
        if (btn) btn.disabled = false;
      }
    };

`;
}
