import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { query, queryOne } from "./db";
import { randomToken, sha256 } from "./crypto";

const SESSION_DAYS = 14;
const isProd = process.env.NODE_ENV === "production";
// "__Host-" cookies must be Secure, path=/ and have no Domain, so subdomains can't set or read them.
const COOKIE = isProd ? "__Host-reads_session" : "reads_session";

export type CurrentUser = {
  id: number;
  username: string;
  display_name: string;
  role: "student" | "admin";
  class_name: string | null;
};

export async function createSession(userId: number) {
  const token = randomToken();
  await query(
    "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1, $2, now() + make_interval(days => $3))",
    [sha256(token), userId, SESSION_DAYS],
  );
  await query("UPDATE users SET last_login_at = now() WHERE id = $1", [userId]);
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await query("DELETE FROM sessions WHERE token_hash = $1", [sha256(token)]);
  jar.delete(COOKIE);
}

export async function revokeUserSessions(userId: number) {
  await query("DELETE FROM sessions WHERE user_id = $1", [userId]);
}

/** The signed-in, active user for this request, or null. Cached per request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const user = await queryOne<CurrentUser>(
    `SELECT u.id, u.username, u.display_name, u.role, u.class_name
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = $1 AND s.expires_at > now() AND u.status = 'active'`,
    [sha256(token)],
  );
  return user;
});

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** Admin-only guard. Non-admins get a plain 404 so the admin area's existence isn't revealed. */
export async function requireAdmin(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") notFound();
  return user;
}

export async function audit(adminId: number, action: string, details: Record<string, unknown> = {}) {
  await query("INSERT INTO audit_log (admin_id, action, details) VALUES ($1, $2, $3)", [
    adminId,
    action,
    JSON.stringify(details),
  ]);
}

/** Path of the hidden admin area, e.g. "/staff-7f3k". Server-only: never sent to non-admin browsers. */
export function adminBase(): string {
  const p = (process.env.ADMIN_PATH || "").replace(/^\/+|\/+$/g, "");
  if (/^[A-Za-z0-9_-]{8,64}$/.test(p)) return `/${p}`;
  // Without ADMIN_PATH in production the proxy never serves the admin area; this path simply 404s.
  return isProd ? "/admin-not-configured" : "/staff-dev";
}
