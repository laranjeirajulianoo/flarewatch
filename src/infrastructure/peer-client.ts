import { validateExternalUrl } from "../security.js";
import type { Env, MonitorRow } from "../types.js";
import { TOUDAI_USER_AGENT } from "../version.js";

/**
 * Asks a federated peer instance whether `monitor.url` is reachable from its vantage point.
 * Returns `"up"` only when the peer responds 200 with `{ status: "up" }`.
 * Fails open (`"confirm"`) on errors/timeouts so a dead peer never hides a real outage.
 */
export async function verifyDownWithPeer(
  env: Pick<Env, "PEER_VERIFY_URL" | "PEER_VERIFY_TOKEN">,
  monitor: MonitorRow,
  fetchImpl: typeof fetch,
): Promise<"up" | "confirm"> {
  const verifyUrl = env.PEER_VERIFY_URL?.trim();
  const verifyToken = env.PEER_VERIFY_TOKEN?.trim();
  if (!verifyUrl || !verifyToken || !monitor.url) return "confirm";

  const check = validateExternalUrl(verifyUrl);
  if (!check.ok) return "confirm";

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetchImpl(check.url.toString(), {
      method: "POST",
      redirect: "manual",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${verifyToken}`,
        "User-Agent": TOUDAI_USER_AGENT,
      },
      body: JSON.stringify({
        url: monitor.url,
        method: monitor.method?.toUpperCase() === "HEAD" ? "HEAD" : "GET",
        expected_status: monitor.expected_status || 200,
        expected_body: monitor.expected_body ?? null,
        timeout_ms: Math.min(monitor.timeout_ms || 5000, 10000),
      }),
      signal: controller.signal,
    });
    if (!res.ok) return "confirm";
    const data = (await res.json()) as { status?: string };
    return data.status === "up" ? "up" : "confirm";
  } catch {
    return "confirm";
  } finally {
    clearTimeout(timer);
  }
}

export async function pingPeerWatchdog(env: Pick<Env, "PEER_HEARTBEAT_URL">, fetchImpl: typeof fetch): Promise<void> {
  const url = env.PEER_HEARTBEAT_URL?.trim();
  if (!url) return;
  const check = validateExternalUrl(url);
  if (!check.ok) return;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    await fetchImpl(check.url.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": TOUDAI_USER_AGENT },
      signal: controller.signal,
    });
  } catch {
    // Best-effort watchdog ping; never fail the cron cycle
  } finally {
    clearTimeout(timer);
  }
}
