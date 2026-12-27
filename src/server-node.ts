import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { resolve } from "node:path";
import { lookupTlsCertExpiryMs } from "./adapters/node-tls.js";
import { createSqliteD1 } from "./adapters/sqlite-d1.js";
import { runCronCycle } from "./checker.js";
import { app } from "./index.js";
import type { Env } from "./types.js";

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "0.0.0.0";
const DB_PATH = process.env.DB_PATH || resolve(process.cwd(), "data", "toudai.sqlite");
const MIGRATIONS_DIR = process.env.MIGRATIONS_DIR || resolve(process.cwd(), "migrations");
const CRON_INTERVAL_MS = Math.max(10_000, Number(process.env.CRON_INTERVAL_MS || 60_000));
const ENABLE_CRON = process.env.DISABLE_CRON !== "1";

const { db, close } = createSqliteD1(DB_PATH, MIGRATIONS_DIR);

const env: Env = {
  DB: db,
  ADMIN_TOKEN: process.env.ADMIN_TOKEN || "",
  ENCRYPTION_KEY: process.env.ENCRYPTION_KEY,
  ENCRYPTION_KEY_PREVIOUS: process.env.ENCRYPTION_KEY_PREVIOUS,
  CF_ACCESS_TEAM_DOMAIN: process.env.CF_ACCESS_TEAM_DOMAIN,
  CF_ACCESS_AUD: process.env.CF_ACCESS_AUD,
  HIDE_ADMIN_LINK: process.env.HIDE_ADMIN_LINK,
  BRAND_LOGO_URL: process.env.BRAND_LOGO_URL,
  MAX_LOGO_KB: process.env.MAX_LOGO_KB,
  SITE_TITLE: process.env.SITE_TITLE || "Toudai",
  DISCORD_WEBHOOK_URL: process.env.DISCORD_WEBHOOK_URL,
  GENERIC_WEBHOOK_URL: process.env.GENERIC_WEBHOOK_URL,
  MAX_CHECKS_PER_CRON: process.env.MAX_CHECKS_PER_CRON,
  SSL_WARN_DAYS: process.env.SSL_WARN_DAYS,
  HISTORY_RETENTION_DAYS: process.env.HISTORY_RETENTION_DAYS,
  INCIDENT_RETENTION_DAYS: process.env.INCIDENT_RETENTION_DAYS,
  ALERT_REPEAT_MINUTES: process.env.ALERT_REPEAT_MINUTES,
  MIN_INTERVAL_SEC: String(Math.min(60, Math.max(10, Math.round(CRON_INTERVAL_MS / 1000)))),
  PEER_HEARTBEAT_URL: process.env.PEER_HEARTBEAT_URL,
  PEER_VERIFY_URL: process.env.PEER_VERIFY_URL,
  PEER_VERIFY_TOKEN: process.env.PEER_VERIFY_TOKEN,
  PEER_ALLOWLIST_HOSTS: process.env.PEER_ALLOWLIST_HOSTS,
  COMPACT_LOG_INTERVAL_SEC: process.env.COMPACT_LOG_INTERVAL_SEC,
  HEARTBEAT_REQUIRE_POST: process.env.HEARTBEAT_REQUIRE_POST,
  LOCALE: process.env.LOCALE,
  sslLookup: lookupTlsCertExpiryMs,
};

if (!env.ADMIN_TOKEN) {
  console.warn("[toudai] WARNING: ADMIN_TOKEN is not set. /admin will refuse logins until configured.");
}

async function toWebRequest(req: IncomingMessage): Promise<Request> {
  const host = req.headers.host || `localhost:${PORT}`;
  const url = new URL(req.url || "/", `http://${host}`);
  const method = (req.method || "GET").toUpperCase();

  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v === undefined) continue;
    if (Array.isArray(v)) {
      for (const item of v) headers.append(k, item);
    } else {
      headers.set(k, v);
    }
  }

  let body: Uint8Array | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Uint8Array[] = [];
    let total = 0;
    for await (const chunk of req) {
      chunks.push(chunk);
      total += chunk.byteLength;
    }
    if (total > 0) {
      body = new Uint8Array(total);
      let offset = 0;
      for (const c of chunks) {
        body.set(c, offset);
        offset += c.byteLength;
      }
    }
  }

  return new Request(url.toString(), { method, headers, body });
}

async function sendWebResponse(webRes: Response, res: ServerResponse): Promise<void> {
  res.statusCode = webRes.status;
  const setCookies: string[] = [];
  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === "set-cookie") {
      setCookies.push(value);
    } else {
      res.setHeader(key, value);
    }
  });
  if (setCookies.length) {
    res.setHeader("set-cookie", setCookies);
  }
  const buf = new Uint8Array(await webRes.arrayBuffer());
  res.end(buf);
}

const server = createServer(async (req, res) => {
  try {
    const webReq = await toWebRequest(req);
    const webRes = await app.fetch(webReq, env);
    await sendWebResponse(webRes, res);
  } catch (err) {
    console.error("[toudai] Unhandled request error:", err);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json");
    res.end(JSON.stringify({ error: "Internal server error" }));
  }
});

let cronTimer: ReturnType<typeof setInterval> | null = null;
let cronRunning = false;

server.listen(PORT, HOST, () => {
  console.log(`[toudai] Standalone Node server listening on http://${HOST}:${PORT}`);
  console.log(`[toudai] SQLite database: ${DB_PATH}`);
  if (ENABLE_CRON) {
    console.log(`[toudai] Cron scheduler enabled (every ${CRON_INTERVAL_MS / 1000}s)`);
    cronTimer = setInterval(async () => {
      if (cronRunning) return;
      cronRunning = true;
      try {
        await runCronCycle(env);
      } catch (err) {
        console.error("[toudai] Cron cycle error:", err);
      } finally {
        cronRunning = false;
      }
    }, CRON_INTERVAL_MS);
  }
});

const shutdown = () => {
  if (cronTimer) clearInterval(cronTimer);
  server.close(() => {
    close();
    process.exit(0);
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
