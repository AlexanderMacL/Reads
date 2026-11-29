"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { query, queryOne } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/crypto";
import { createSession, destroySession, requireUser, revokeUserSessions } from "@/lib/auth";
import { clearBucket, clientIp, countRecent, rateLimit, recordEvent } from "@/lib/rate-limit";
import { getSettings } from "@/lib/settings";
import { isAcceptablePublicName } from "@/lib/moderation";

export type FormState = { error?: string; ok?: string } | null;

const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, "Usernames are 3–20 letters, numbers or _ (no spaces).");
const password = z.string().min(8, "Passwords need at least 8 characters.").max(100);
const displayName = z
  .string()
  .trim()
  .regex(/^[\p{L} .'-]{1,40}$/u, "Display names can only use letters, spaces, hyphens and apostrophes.");

export async function login(_prev: FormState, form: FormData): Promise<FormState> {
  const parsed = z.object({ username, password: z.string().min(1).max(100) }).safeParse({
    username: form.get("username"),
    password: form.get("password"),
  });
  if (!parsed.success) return { error: "Please enter your username and password." };
  const { username: u, password: p } = parsed.data;

  const ip = await clientIp();
  const userBucket = `login-fail:u:${u}`;
  const ipBucket = `login-fail:ip:${ip}`;
  if ((await countRecent(userBucket, 900)) >= 5 || (await countRecent(ipBucket, 900)) >= 30) {
    return { error: "Too many tries. Please wait 15 minutes, or ask your teacher for help." };
  }

  const user = await queryOne<{ id: number; password_hash: string; status: string }>(
    "SELECT id, password_hash, status FROM users WHERE username = $1",
    [u],
  );
  const ok = await verifyPassword(p, user?.password_hash ?? null);
  if (!user || !ok) {
    await recordEvent(userBucket);
    await recordEvent(ipBucket);
    return { error: "That username and password don't match." };
  }
  if (user.status === "pending") return { error: "Your account is waiting for a teacher to approve it. Check back soon!" };
  if (user.status !== "active") return { error: "This account has been switched off. Please speak to your teacher." };

  await clearBucket(userBucket);
  await createSession(user.id);
  redirect("/");
}

export async function signup(_prev: FormState, form: FormData): Promise<FormState> {
  const settings = await getSettings();
  if (!settings.signup_enabled) return { error: "Sign-ups are closed right now. Ask your teacher for an account." };

  const parsed = z
    .object({
      username,
      display_name: displayName,
      password,
      confirm: z.string(),
      join_code: z.string().trim().toUpperCase().max(20),
      class_name: z.string().trim().max(40).optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const d = parsed.data;
  if (d.password !== d.confirm) return { error: "The two passwords don't match." };

  if (!(await rateLimit(`signup:ip:${await clientIp()}`, 10, 3600))) {
    return { error: "Too many sign-ups from this device. Please try again later." };
  }
  if (!settings.join_code || d.join_code !== settings.join_code.toUpperCase()) {
    return { error: "That school join code isn't right. Ask your teacher for it." };
  }
  if (!(await isAcceptablePublicName(d.username)) || !(await isAcceptablePublicName(d.display_name))) {
    return { error: "Please choose a different username or display name." };
  }
  if (d.class_name && !(await isAcceptablePublicName(d.class_name))) {
    return { error: "Please check your class name." };
  }

  const status = settings.require_approval ? "pending" : "active";
  const created = await queryOne<{ id: number }>(
    `INSERT INTO users (username, display_name, password_hash, status, class_name)
     VALUES ($1, $2, $3, $4, $5) ON CONFLICT (username) DO NOTHING RETURNING id`,
    [d.username, d.display_name, await hashPassword(d.password), status, d.class_name || null],
  );
  if (!created) return { error: "That username is taken. Try adding a number." };

  if (status === "pending") {
    return { ok: "Account created! A teacher needs to approve it before you can log in." };
  }
  await createSession(created.id);
  redirect("/");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function changePassword(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z
    .object({ current: z.string().max(100), next: password, confirm: z.string() })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  if (parsed.data.next !== parsed.data.confirm) return { error: "The new passwords don't match." };
  if (!(await rateLimit(`pwchange:${user.id}`, 5, 900))) return { error: "Too many tries. Please wait a while." };

  const row = await queryOne<{ password_hash: string }>("SELECT password_hash FROM users WHERE id = $1", [user.id]);
  if (!row || !(await verifyPassword(parsed.data.current, row.password_hash))) {
    return { error: "Your current password isn't right." };
  }
  await query("UPDATE users SET password_hash = $1 WHERE id = $2", [await hashPassword(parsed.data.next), user.id]);
  await revokeUserSessions(user.id);
  await createSession(user.id);
  return { ok: "Password changed." };
}
