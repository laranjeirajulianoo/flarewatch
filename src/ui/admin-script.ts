import { type Messages, stringsFor } from "../i18n/index.js";
import { renderAdminActionsScript } from "./admin-scripts/actions.js";
import { renderAdminAlertsScript } from "./admin-scripts/alerts.js";
import { renderAdminAppearanceScript } from "./admin-scripts/appearance.js";
import { type AdminScriptIcons, type BuiltInThemeMeta, renderAdminCoreScript } from "./admin-scripts/core.js";
import { renderAdminMonitorDetailScript } from "./admin-scripts/monitor-detail.js";
import { renderAdminMonitorsScript } from "./admin-scripts/monitors.js";

export function renderAdminScript(
  icons: AdminScriptIcons,
  builtInThemeMeta: BuiltInThemeMeta[],
  messages: Messages = stringsFor("en"),
): string {
  return [
    renderAdminCoreScript(icons, messages),
    renderAdminMonitorsScript(),
    renderAdminMonitorDetailScript(),
    renderAdminAlertsScript(),
    renderAdminAppearanceScript(builtInThemeMeta),
    renderAdminActionsScript(),
  ].join("\n");
}
