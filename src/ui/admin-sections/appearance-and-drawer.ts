import { ICONS } from "../shared.js";

export function renderAppearanceAndDrawer(trashIcon: string): string {
  return `      <section id="sec-appearance" class="hidden">
        <div class="page-head"><h1>Appearance</h1></div>

        <div class="settings-card" style="margin-bottom:18px;max-width:640px">
          <h2>Brand & Logo</h2>
          <p>Customize the status page name and company logo. Leave logo URL blank to use the default Toudai mark. A discreet <em>Powered by Toudai</em> credit remains in the footer.</p>
          <form id="brandForm">
            <div class="field">
              <label for="siteTitleInput">Status Page Name</label>
              <input id="siteTitleInput" placeholder="Acme Status" maxlength="60" />
            </div>
            <div class="field">
              <label for="brandLogoInput">Company Logo & Favicon URL (PNG, SVG, or WebP)</label>
              <input id="brandLogoInput" placeholder="https://example.com/logo.svg" />
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">
                <label class="btn" style="padding:5px 10px;font-size:12px;cursor:pointer">
                  ${ICONS.plus}<span>Upload image</span>
                  <input type="file" id="logoFileInput" accept="image/png,image/webp,image/jpeg" style="display:none" />
                </label>
                <button type="button" class="btn hidden" id="removeLogoBtn" style="padding:5px 10px;font-size:12px">Remove uploaded logo</button>
              </div>
              <div id="logoUploadHint" style="font-size:11.5px;color:var(--text-muted);margin-top:6px">Auto-compressed to 128x128 WebP. Also updates the site favicon.</div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:0 0 14px;cursor:pointer">
              <input id="hideAdminLinkInput" type="checkbox" style="width:auto" />
              <span>Hide <code class="mono">/admin</code> icon on the public status page</span>
            </label>
            <button class="btn btn-primary" type="submit">Save brand</button>
          </form>
        </div>

        <div class="settings-card" style="max-width:640px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <h2 style="margin:0">Theme</h2>
            <label class="btn" style="padding:5px 10px;font-size:12px;cursor:pointer">
              ${ICONS.plus}<span>Import .json</span>
              <input type="file" id="themeFileInput" accept=".json,application/json" style="display:none" />
            </label>
          </div>
          <p>Pick a bundled preset from <code class="mono">themes/*.json</code> or import your own validated JSON theme. Invalid themes are rejected safely without breaking the UI.</p>
          <div class="theme-select-row">
            <select id="themeSelect" aria-label="Select theme"></select>
            <div id="themeSwatches" class="swatches"></div>
            <button type="button" id="deleteThemeBtn" class="btn-icon danger hidden" title="Remove imported theme" aria-label="Remove imported theme">${trashIcon}</button>
          </div>
          <div id="customThemeWrap" class="hidden" style="margin-bottom:14px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
              <label for="customThemeJson" style="font-size:12.5px;color:var(--text-secondary)">Paste Theme JSON</label>
              <button type="button" class="btn" style="padding:3px 8px;font-size:11.5px" onclick="loadThemeTemplate()">Load template</button>
            </div>
            <textarea id="customThemeJson" class="code-area" spellcheck="false" placeholder='{"name":"My Brand","mode":"adaptive","light":{...},"dark":{...}}'></textarea>
            <div style="display:flex;gap:8px;margin-top:8px">
              <button type="button" class="btn btn-primary" id="importThemeBtn">Save to theme library</button>
              <button type="button" class="btn" onclick="document.getElementById('customThemeWrap').classList.add('hidden')">Cancel</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" id="saveThemeBtn">Apply theme</button>
            <button type="button" class="btn" onclick="document.getElementById('customThemeWrap').classList.toggle('hidden')">Paste JSON</button>
          </div>
        </div>

        <div class="settings-card" style="margin-top:18px;max-width:640px">
          <h2>Config Backup &amp; Portability</h2>
          <p>Export monitors, alert channels, themes, and settings as JSON for Git versioning or D1 ↔ SQLite migration. Secrets (custom headers &amp; heartbeat ping tokens) are omitted unless explicitly included. Import accepts <strong>Toudai JSON</strong>, <strong>Uptime Kuma backup JSON</strong>, or <strong>Upptime <code>.upptimerc.yml</code></strong>.</p>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn" onclick="exportConfig(false)">Export JSON (safe)</button>
            <button type="button" class="btn" onclick="exportConfig(true)">Export with secrets</button>
            <label class="btn" style="cursor:pointer">
              <span>Import config</span>
              <input type="file" id="configImportInput" accept=".json,.yml,.yaml,application/json,application/x-yaml,text/yaml,text/plain" style="display:none" />
            </label>
          </div>
        </div>
      </section>
    </main>
  </div>

  <!-- SLIDE-OVER DRAWER -->
  <div id="drawerBackdrop" class="drawer-backdrop" onclick="if(event.target===this)closeDrawer()">
    <div class="drawer" role="dialog" aria-modal="true" aria-labelledby="drawerTitle">
      <div class="drawer-head">
        <h2 id="drawerTitle">New monitor</h2>
        <button class="btn-icon ghost" type="button" onclick="closeDrawer()" aria-label="Close">${ICONS.close}</button>
      </div>
      <form id="addForm">
        <div class="field"><label>Name</label><input name="name" placeholder="Blog / API / Kuma VPS" required /></div>
        <div class="field">
          <label>Monitor type</label>
          <select name="type" id="typeSelect" onchange="syncType()">
            <option value="http">HTTP / HTTPS (+ SSL expiry)</option>
            <option value="heartbeat">Heartbeat (Dead-Man's Switch)</option>
          </select>
        </div>
        <div class="field" id="urlWrap"><label>Target URL</label><input name="url" placeholder="https://example.com" /></div>
        <div class="field-row">
          <div class="field" id="statusWrap"><label>Expected status</label><input name="expected_status" type="number" value="200" /></div>
          <div class="field"><label for="intervalInput">Interval (sec)</label><input id="intervalInput" name="interval_sec" type="number" value="60" min="60" /><div id="intervalHint" style="font-size:11.5px;color:var(--text-muted);margin-top:4px">Min 60s on Cloudflare Workers (1-min cron).</div></div>
          <div class="field hidden" id="graceWrap"><label>Grace period (sec)</label><input name="grace_sec" type="number" value="60" min="0" /></div>
        </div>
        <label class="check-line"><input type="checkbox" name="is_public" checked /> Show on public status page</label>
        <label class="check-line" id="sslWrap"><input type="checkbox" name="check_ssl" checked /> Alert when SSL expires in ≤ 14 days</label>
        <details id="advancedHttpWrap" style="margin-top:12px;border:1px solid var(--border);border-radius:7px;padding:10px 12px;background:var(--bg)">
          <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--text-secondary)">Advanced HTTP options</summary>
          <div style="margin-top:10px">
            <div class="field">
              <label for="thresholdInput">Consecutive failures before alert</label>
              <input id="thresholdInput" name="failure_threshold" type="number" value="2" min="1" max="10" />
            </div>
            <div class="field">
              <label for="expectedBodyInput">Expected response keyword (optional)</label>
              <input id="expectedBodyInput" name="expected_body" class="mono" placeholder='"current_state":"running"' maxlength="256" />
            </div>
            <div class="field" style="margin-bottom:4px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
                <label for="requestHeadersInput" style="margin:0">Custom request headers (optional)</label>
                <button type="button" id="toggleRawHeadersBtn" class="btn" style="padding:2px 8px;font-size:11.5px" onclick="toggleRawHeadersMode()">Edit raw</button>
              </div>
              <div id="headerKvWrap">
                <div id="headerRows" style="display:flex;flex-direction:column;gap:6px"></div>
                <button type="button" class="btn" style="padding:4px 9px;font-size:12px;margin-top:6px" onclick="addHeaderRow()">${ICONS.plus}<span>Add header</span></button>
              </div>
              <textarea id="requestHeadersInput" name="request_headers" class="code-area hidden" style="min-height:76px" spellcheck="false" placeholder="Authorization: Bearer ...&#10;Accept: application/json"></textarea>
              <div id="savedHeadersHint" style="font-size:11px;color:var(--text-muted);margin-top:6px">Encrypted with AES-256-GCM in the database and never shown publicly.</div>
              <label id="clearHeadersWrap" class="check-line hidden" style="margin-top:6px"><input type="checkbox" id="clearHeadersInput" name="clear_request_headers" /> Clear saved custom headers</label>
            </div>
          </div>
        </details>
        <div style="display:flex;gap:8px;margin-top:18px">
          <button id="drawerSubmitBtn" class="btn btn-primary" type="submit" style="flex:1">Create monitor</button>
          <button class="btn" type="button" onclick="closeDrawer()">Cancel</button>
        </div>
      </form>
    </div>
  </div>
`;
}
