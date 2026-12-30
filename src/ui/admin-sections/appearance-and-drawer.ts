import { type Messages, stringsFor } from "../../i18n/index.js";
import { ICONS } from "../shared.js";

export function renderAppearanceAndDrawer(trashIcon: string, t: Messages = stringsFor("en")): string {
  return `      <section id="sec-appearance" class="hidden">
        <div class="page-head"><h1>${t.navAppearance}</h1></div>

        <div class="settings-card" style="margin-bottom:18px;max-width:640px">
          <h2>${t.brandAndLogo}</h2>
          <p>${t.brandHintBefore}<em>${t.poweredBy}</em>${t.brandHintAfter}</p>
          <form id="brandForm">
            <div class="field">
              <label for="siteTitleInput">${t.statusPageName}</label>
              <input id="siteTitleInput" placeholder="Acme Status" maxlength="60" />
            </div>
            <div class="field">
              <label for="brandLogoInput">${t.companyLogoUrl}</label>
              <input id="brandLogoInput" placeholder="https://example.com/logo.svg" />
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:8px">
                <label class="btn" style="padding:5px 10px;font-size:12px;cursor:pointer">
                  ${ICONS.plus}<span>${t.uploadImage}</span>
                  <input type="file" id="logoFileInput" accept="image/png,image/webp,image/jpeg" style="display:none" />
                </label>
                <button type="button" class="btn hidden" id="removeLogoBtn" style="padding:5px 10px;font-size:12px">${t.removeUploadedLogo}</button>
              </div>
              <div id="logoUploadHint" style="font-size:11.5px;color:var(--text-muted);margin-top:6px">${t.logoUploadHint}</div>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:13px;margin:0 0 14px;cursor:pointer">
              <input id="hideAdminLinkInput" type="checkbox" style="width:auto" />
              <span>${t.hideAdminBefore}<code class="mono">/admin</code>${t.hideAdminAfter}</span>
            </label>
            <button class="btn btn-primary" type="submit">${t.saveBrand}</button>
          </form>
        </div>

        <div class="settings-card" style="max-width:640px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px">
            <h2 style="margin:0">${t.theme}</h2>
            <label class="btn" style="padding:5px 10px;font-size:12px;cursor:pointer">
              ${ICONS.plus}<span>${t.importJson}</span>
              <input type="file" id="themeFileInput" accept=".json,application/json" style="display:none" />
            </label>
          </div>
          <p>${t.themeHintBefore}<code class="mono">themes/*.json</code>${t.themeHintAfter}</p>
          <div class="theme-select-row">
            <select id="themeSelect" aria-label="${t.selectTheme}"></select>
            <div id="themeSwatches" class="swatches"></div>
            <button type="button" id="deleteThemeBtn" class="btn-icon danger hidden" title="${t.removeImportedTheme}" aria-label="${t.removeImportedTheme}">${trashIcon}</button>
          </div>
          <div id="customThemeWrap" class="hidden" style="margin-bottom:14px">
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
              <label for="customThemeJson" style="font-size:12.5px;color:var(--text-secondary)">${t.pasteThemeJson}</label>
              <button type="button" class="btn" style="padding:3px 8px;font-size:11.5px" onclick="loadThemeTemplate()">${t.loadTemplate}</button>
            </div>
            <textarea id="customThemeJson" class="code-area" spellcheck="false" placeholder='{"name":"My Brand","mode":"adaptive","light":{...},"dark":{...}}'></textarea>
            <div style="display:flex;gap:8px;margin-top:8px">
              <button type="button" class="btn btn-primary" id="importThemeBtn">${t.saveThemeLibrary}</button>
              <button type="button" class="btn" onclick="document.getElementById('customThemeWrap').classList.add('hidden')">${t.cancel}</button>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn btn-primary" id="saveThemeBtn">${t.applyTheme}</button>
            <button type="button" class="btn" onclick="document.getElementById('customThemeWrap').classList.toggle('hidden')">${t.pasteJson}</button>
          </div>
        </div>

        <div class="settings-card" style="margin-top:18px;max-width:640px">
          <h2>${t.configBackup}</h2>
          <p>${t.configHint}</p>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
            <button type="button" class="btn" onclick="exportConfig(false)">${t.exportJsonSafe}</button>
            <button type="button" class="btn" onclick="exportConfig(true)">${t.exportWithSecrets}</button>
            <label class="btn" style="cursor:pointer">
              <span>${t.importConfig}</span>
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
        <h2 id="drawerTitle">${t.newMonitor}</h2>
        <button class="btn-icon ghost" type="button" onclick="closeDrawer()" aria-label="${t.close}">${ICONS.close}</button>
      </div>
      <form id="addForm">
        <div class="field"><label>${t.nameField}</label><input name="name" placeholder="Blog / API / Kuma VPS" required /></div>
        <div class="field">
          <label>${t.monitorType}</label>
          <select name="type" id="typeSelect" onchange="syncType()">
            <option value="http">${t.optHttp}</option>
            <option value="heartbeat">${t.optHeartbeat}</option>
          </select>
        </div>
        <div class="field" id="urlWrap"><label>${t.targetUrl}</label><input name="url" placeholder="https://example.com" /></div>
        <div class="field-row">
          <div class="field" id="statusWrap"><label>${t.expectedStatus}</label><input name="expected_status" type="number" value="200" /></div>
          <div class="field"><label for="intervalInput">${t.intervalSec}</label><input id="intervalInput" name="interval_sec" type="number" value="60" min="60" /><div id="intervalHint" style="font-size:11.5px;color:var(--text-muted);margin-top:4px">${t.intervalHintCf}</div></div>
          <div class="field hidden" id="graceWrap"><label>${t.graceSec}</label><input name="grace_sec" type="number" value="60" min="0" /></div>
        </div>
        <label class="check-line"><input type="checkbox" name="is_public" checked /> ${t.showPublic}</label>
        <label class="check-line" id="sslWrap"><input type="checkbox" name="check_ssl" checked /> ${t.sslAlertCheck}</label>
        <details id="advancedHttpWrap" style="margin-top:12px;border:1px solid var(--border);border-radius:7px;padding:10px 12px;background:var(--bg)">
          <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--text-secondary)">${t.advancedHttp}</summary>
          <div style="margin-top:10px">
            <div class="field-row">
              <div class="field">
                <label for="thresholdInput">${t.failureThreshold}</label>
                <input id="thresholdInput" name="failure_threshold" type="number" value="2" min="1" max="10" />
              </div>
              <div class="field">
                <label for="recoveryThresholdInput">${t.recoveryThreshold}</label>
                <input id="recoveryThresholdInput" name="recovery_threshold" type="number" value="1" min="1" max="10" />
              </div>
            </div>
            <div class="field">
              <label for="expectedBodyInput">${t.expectedKeyword}</label>
              <input id="expectedBodyInput" name="expected_body" class="mono" placeholder='"current_state":"running"' maxlength="256" />
            </div>
            <div class="field" style="margin-bottom:4px">
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px">
                <label for="requestHeadersInput" style="margin:0">${t.customHeaders}</label>
                <button type="button" id="toggleRawHeadersBtn" class="btn" style="padding:2px 8px;font-size:11.5px" onclick="toggleRawHeadersMode()">${t.editRaw}</button>
              </div>
              <div id="headerKvWrap">
                <div id="headerRows" style="display:flex;flex-direction:column;gap:6px"></div>
                <button type="button" class="btn" style="padding:4px 9px;font-size:12px;margin-top:6px" onclick="addHeaderRow()">${ICONS.plus}<span>${t.addHeader}</span></button>
              </div>
              <textarea id="requestHeadersInput" name="request_headers" class="code-area hidden" style="min-height:76px" spellcheck="false" placeholder="Authorization: Bearer ...&#10;Accept: application/json"></textarea>
              <div id="savedHeadersHint" style="font-size:11px;color:var(--text-muted);margin-top:6px">${t.headersEncryptedHint}</div>
              <label id="clearHeadersWrap" class="check-line hidden" style="margin-top:6px"><input type="checkbox" id="clearHeadersInput" name="clear_request_headers" /> ${t.clearSavedHeaders}</label>
            </div>
          </div>
        </details>
        <div style="display:flex;gap:8px;margin-top:18px">
          <button id="drawerSubmitBtn" class="btn btn-primary" type="submit" style="flex:1">${t.createMonitor}</button>
          <button class="btn" type="button" onclick="closeDrawer()">${t.cancel}</button>
        </div>
      </form>
    </div>
  </div>
`;
}
