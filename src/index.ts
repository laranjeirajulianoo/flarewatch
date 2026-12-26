import { Hono } from "hono";
import { runCronCycle } from "./checker.js";
import { adminAuthMiddleware, parsePagination } from "./middleware/auth.js";
import { adminAlertRoutes } from "./routes/admin-alerts.js";
import { adminMonitorRoutes } from "./routes/admin-monitors.js";
import { adminSettingsRoutes } from "./routes/admin-settings.js";
import { publicRoutes } from "./routes/public.js";
import type { Env } from "./types.js";

const app = new Hono<{ Bindings: Env }>();

app.use("/api/admin/*", adminAuthMiddleware);
app.route("/", publicRoutes);
app.route("/", adminMonitorRoutes);
app.route("/", adminAlertRoutes);
app.route("/", adminSettingsRoutes);

export { app, parsePagination };

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(runCronCycle(env));
  },
};
