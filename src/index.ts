import { Hono } from "hono";
import { runCronCycle } from "./checker.js";
import { adminAuthMiddleware, parsePagination } from "./middleware/auth.js";
import { adminAlertRoutes } from "./routes/admin-alerts.js";
import { adminMonitorRoutes } from "./routes/admin-monitors.js";
import { adminSettingsRoutes } from "./routes/admin-settings.js";
import { publicRoutes } from "./routes/public.js";
import type { Env } from "./types.js";

const app = new Hono<{ Bindings: Env }>();

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ["X-Content-Type-Options", "nosniff"],
  ["X-Frame-Options", "DENY"],
  ["Content-Security-Policy", "frame-ancestors 'none'"],
  ["Referrer-Policy", "strict-origin-when-cross-origin"],
  ["Permissions-Policy", "camera=(), microphone=(), geolocation=()"],
];

app.use("*", async (c, next) => {
  await next();
  try {
    for (const [k, v] of SECURITY_HEADERS) {
      if (!c.res.headers.has(k)) c.res.headers.set(k, v);
    }
  } catch {
    const headers = new Headers(c.res.headers);
    for (const [k, v] of SECURITY_HEADERS) {
      if (!headers.has(k)) headers.set(k, v);
    }
    c.res = new Response(c.res.body, {
      status: c.res.status,
      statusText: c.res.statusText,
      headers,
    });
  }
});

app.use("/api/admin/*", adminAuthMiddleware);
app.route("/", publicRoutes);
app.route("/", adminMonitorRoutes);
app.route("/", adminAlertRoutes);
app.route("/", adminSettingsRoutes);

export { app, parsePagination };

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const startedAt = Date.now();
        try {
          const result = await runCronCycle(env);
          console.log(
            JSON.stringify({
              event: "cron_cycle",
              ok: true,
              duration_ms: Date.now() - startedAt,
              ...result,
            }),
          );
        } catch (err) {
          console.error(
            JSON.stringify({
              event: "cron_cycle",
              ok: false,
              duration_ms: Date.now() - startedAt,
              error: err instanceof Error ? err.message : String(err),
            }),
          );
          throw err;
        }
      })(),
    );
  },
};
