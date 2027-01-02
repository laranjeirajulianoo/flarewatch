/**
 * Compatibility facade re-exporting check cycle, domain policies, and infrastructure probes.
 * Implementation lives in src/domain/, src/infrastructure/, and src/application/.
 */
export { checkSingleMonitor, runCronCycle } from "./application/check-cycle.js";
export { recordHeartbeatPing } from "./application/heartbeat-service.js";
export {
  getMinIntervalSec,
  isHeartbeatExpired,
  isMonitorSilenced,
  parseAlertRepeatMinutes,
  parseCompactLogIntervalSec,
} from "./domain/monitor-policy.js";
export { classifyNetworkError } from "./domain/tls-errors.js";
export { performHttpCheck } from "./infrastructure/http-prober.js";
export { lookupSslExpiryMs } from "./infrastructure/ssl-inspector.js";
