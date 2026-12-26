#!/usr/bin/env node
// Runtime UI gate: boots the compiled Node server on an isolated temp SQLite,
// then runs axe (WCAG 2.1 AA), horizontal-overflow and console-error checks
// on the public page, the admin login and the authenticated admin at 4 viewports.
// Requires: pnpm run build:node && npx playwright install chromium
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";

const PORT = 8798;
const TOKEN = "ui-audit-token-123456";
const BASE = `http://127.0.0.1:${PORT}`;
const dir = mkdtempSync(join(tmpdir(), "fw-ui-"));
const server = spawn("node", ["dist/server-node.mjs"], {
  env: { ...process.env, PORT: String(PORT), DB_PATH: join(dir, "ui.sqlite"), ADMIN_TOKEN: TOKEN, DISABLE_CRON: "1" },
  stdio: "ignore",
});

const VIEWPORTS = [375, 768, 1280, 1440].map((w) => ({ width: w, height: 900 }));
const failures = [];

async function waitUp() {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${BASE}/api/ping`)).status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start");
}

async function seed() {
  const h = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };
  const body = { name: "Example", type: "http", url: "https://example.com", is_public: 1 };
  const r = await fetch(`${BASE}/api/admin/monitors`, { method: "POST", headers: h, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(`seed failed: ${r.status}`);
}

async function getAdminCookie() {
  const r = await fetch(`${BASE}/api/admin/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: TOKEN }),
  });
  if (!r.ok) throw new Error(`login failed: ${r.status}`);
  const setCookie = r.headers.get("set-cookie") || "";
  const match = setCookie.match(/toudai_admin=([^;]+)/);
  if (!match) throw new Error("missing toudai_admin cookie");
  return match[1];
}

async function audit(browser, label, path, cookieVal, vp) {
  const ctx = await browser.newContext({ viewport: vp });
  if (cookieVal) await ctx.addCookies([{ name: "toudai_admin", value: cookieVal, url: BASE }]);
  const page = await ctx.newPage();
  const errors = [];
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(BASE + path, { waitUntil: "networkidle" });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const bad = axe.violations.filter((v) => v.impact === "critical" || v.impact === "serious");
  const tag = `${label}@${vp.width}`;
  if (overflow > 1) failures.push(`${tag}: horizontal overflow ${overflow}px`);
  if (errors.length) failures.push(`${tag}: console errors ${errors.join(" | ")}`);
  for (const v of bad) failures.push(`${tag}: axe ${v.id} (${v.nodes.length} nodes) ${v.help}`);
  console.log(`${tag}: overflow=${Math.max(0, overflow)}px console=${errors.length} axe_serious=${bad.length}`);
  await ctx.close();
}

let browser;
try {
  await waitUp();
  await seed();
  const adminCookie = await getAdminCookie();
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || undefined;
  browser = await chromium.launch(executablePath ? { executablePath } : undefined);
  for (const vp of VIEWPORTS) {
    await audit(browser, "public", "/", null, vp);
    await audit(browser, "login", "/admin", null, vp);
    await audit(browser, "admin", "/admin", adminCookie, vp);
  }
} finally {
  await browser?.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n[ui-audit] FAILED\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\n[ui-audit] PASSED");
