import "server-only";
import { headers } from "next/headers";
import { query, queryOne } from "./db";

/** Returns true if the action is allowed, and records the attempt. */
export async function rateLimit(bucket: string, max: number, windowSeconds: number): Promise<boolean> {
  const row = await queryOne<{ n: number }>(
    "SELECT count(*)::int AS n FROM rate_events WHERE bucket = $1 AND created_at > now() - make_interval(secs => $2)",
    [bucket, windowSeconds],
  );
  if ((row?.n ?? 0) >= max) return false;
  await query("INSERT INTO rate_events (bucket) VALUES ($1)", [bucket]);
  // Opportunistic cleanup so the table stays small.
  if (Math.random() < 0.02) await query("DELETE FROM rate_events WHERE created_at < now() - interval '1 day'");
  return true;
}

export async function countRecent(bucket: string, windowSeconds: number): Promise<number> {
  const row = await queryOne<{ n: number }>(
    "SELECT count(*)::int AS n FROM rate_events WHERE bucket = $1 AND created_at > now() - make_interval(secs => $2)",
    [bucket, windowSeconds],
  );
  return row?.n ?? 0;
}

export async function recordEvent(bucket: string) {
  await query("INSERT INTO rate_events (bucket) VALUES ($1)", [bucket]);
}

export async function clearBucket(bucket: string) {
  await query("DELETE FROM rate_events WHERE bucket = $1", [bucket]);
}

/** Client IP. On Vercel, x-forwarded-for is set by the platform edge and cannot be spoofed by the client. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return (h.get("x-real-ip") || h.get("x-forwarded-for")?.split(",")[0] || "unknown").trim();
}
