import type { Context, Next } from "hono";
import { getCookie } from "hono/cookie";
import { timingSafeEqualStr } from "../security.js";
import { verifySession } from "../session.js";
import type { Env } from "../types.js";

export const COOKIE_NAME = "fw_admin";

export async function isAdminAuthorized(
  c: { env: Env; req: { header: (name: string) => string | undefined } },
  cookieVal?: string,
): Promise<boolean> {
  const expected = c.env.ADMIN_TOKEN?.trim();
  if (!expected) return false;
  const authHeader = c.req.header("authorization") || "";
  if (authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.slice(7).trim();
    if (timingSafeEqualStr(bearer, expected)) return true;
  }
  if (cookieVal && (await verifySession(expected, cookieVal))) return true;
  return false;
}

export async function adminAuthMiddleware(c: Context<{ Bindings: Env }>, next: Next) {
  if (c.req.path === "/api/admin/login" || c.req.path === "/api/admin/logout") {
    return next();
  }
  if (!(await isAdminAuthorized(c, getCookie(c, COOKIE_NAME)))) {
    return c.json({ error: "Unauthorized" }, 401);
  }
  return next();
}

export function parsePagination(
  pageRaw?: string,
  limitRaw?: string,
  defaultLimit = 20,
): { page: number; limit: number; offset: number } {
  const page = Math.max(1, Math.min(1000, Number.parseInt(pageRaw || "1", 10) || 1));
  const limit = Math.max(1, Math.min(100, Number.parseInt(limitRaw || String(defaultLimit), 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}
