"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { query, queryOne } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { rateLimit } from "@/lib/rate-limit";
import { isAcceptablePublicName, screenReview } from "@/lib/moderation";
import { syncChallenges } from "@/lib/challenges";
import { REACTIONS } from "@/lib/feed";
import type { FormState } from "./auth";

const id = z.coerce.number().int().positive().max(2_147_483_647);
const STATUSES = ["want_to_read", "currently_reading", "read"] as const;
const today = () => new Date().toISOString().slice(0, 10);

const optionalDate = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable())
  .refine((v) => v === null || (v >= "2000-01-01" && v <= today()), "Dates can't be in the future.");

async function bookExists(bookId: number) {
  return !!(await queryOne("SELECT 1 FROM books WHERE id = $1", [bookId]));
}

async function postActivity(userId: number, bookId: number, type: "want" | "started" | "finished" | "reviewed") {
  // One feed item per (reader, book, type); doing it again just bumps it to the top.
  await query(
    `INSERT INTO activities (user_id, book_id, type) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, book_id, type) WHERE book_id IS NOT NULL DO UPDATE SET created_at = now()`,
    [userId, bookId, type],
  );
}

function refresh(bookId?: number) {
  revalidatePath("/", "layout");
  if (bookId) revalidatePath(`/books/${bookId}`);
}

export async function setShelf(form: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({ book_id: id, status: z.enum([...STATUSES, "remove"]) })
    .safeParse({ book_id: form.get("book_id"), status: form.get("status") });
  if (!parsed.success || !(await bookExists(parsed.data.book_id))) return;
  const { book_id, status } = parsed.data;

  if (status === "remove") {
    await query("DELETE FROM user_books WHERE user_id = $1 AND book_id = $2", [user.id, book_id]);
    await query("DELETE FROM activities WHERE user_id = $1 AND book_id = $2", [user.id, book_id]);
  } else {
    // Stops anyone farming points by marking a whole library as read in one go.
    if (status === "read" && !(await rateLimit(`mark-read:${user.id}`, 15, 86400))) return;
    await query(
      `INSERT INTO user_books (user_id, book_id, status, started_on, finished_on)
       VALUES ($1, $2, $3,
               CASE WHEN $3 IN ('currently_reading', 'read') THEN current_date END,
               CASE WHEN $3 = 'read' THEN current_date END)
       ON CONFLICT (user_id, book_id) DO UPDATE SET
         status = EXCLUDED.status,
         started_on = CASE WHEN EXCLUDED.status IN ('currently_reading', 'read')
                           THEN coalesce(user_books.started_on, current_date) ELSE user_books.started_on END,
         finished_on = CASE WHEN EXCLUDED.status = 'read' THEN coalesce(user_books.finished_on, current_date)
                            ELSE NULL END,
         updated_at = now()`,
      [user.id, book_id, status],
    );
    await postActivity(user.id, book_id, status === "want_to_read" ? "want" : status === "currently_reading" ? "started" : "finished");
  }
  await syncChallenges(user.id);
  refresh(book_id);
}

export async function saveDetails(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z
    .object({
      book_id: id,
      rating: z.union([z.literal(""), z.coerce.number().int().min(1).max(5)]),
      started_on: optionalDate,
      finished_on: optionalDate,
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the dates." };
  const { book_id, rating, started_on, finished_on } = parsed.data;
  if (started_on && finished_on && finished_on < started_on) return { error: "The end date is before the start date." };

  const row = await queryOne(
    `UPDATE user_books SET rating = $3, started_on = $4, finished_on = CASE WHEN status = 'read' THEN $5::date ELSE NULL END,
            updated_at = now()
      WHERE user_id = $1 AND book_id = $2 RETURNING id`,
    [user.id, book_id, rating === "" ? null : rating, started_on, finished_on],
  );
  if (!row) return { error: "Add this book to a shelf first." };
  await syncChallenges(user.id);
  refresh(book_id);
  return { ok: "Saved!" };
}

export async function saveReview(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z
    .object({ book_id: id, review: z.string().trim().min(3, "Write a little more!").max(500, "Keep it under 500 characters.") })
    .safeParse({ book_id: form.get("book_id"), review: form.get("review") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check your review." };
  const { book_id, review } = parsed.data;

  const entry = await queryOne<{ title: string }>(
    `SELECT b.title FROM user_books ub JOIN books b ON b.id = ub.book_id
      WHERE ub.user_id = $1 AND ub.book_id = $2 AND ub.status IN ('currently_reading', 'read')`,
    [user.id, book_id],
  );
  if (!entry) return { error: "Start or finish this book before reviewing it." };
  if (!(await rateLimit(`review:${user.id}`, 10, 3600))) return { error: "You've written lots of reviews! Try again later." };

  const result = await screenReview(review, entry.title);
  await query(
    `UPDATE user_books SET review = $3, review_status = $4, review_flag_reason = $5, review_updated_at = now(), updated_at = now()
      WHERE user_id = $1 AND book_id = $2`,
    [user.id, book_id, review, result.status, result.flagReason],
  );
  if (result.status === "published") {
    await postActivity(user.id, book_id, "reviewed");
    refresh(book_id);
    return { ok: "Your review is live! 🎉" };
  }
  refresh(book_id);
  return { ok: "Thanks! A teacher will check your review before it's shared." };
}

export async function deleteReview(form: FormData) {
  const user = await requireUser();
  const bookId = id.safeParse(form.get("book_id"));
  if (!bookId.success) return;
  await query(
    `UPDATE user_books SET review = NULL, review_status = 'none', review_flag_reason = NULL, updated_at = now()
      WHERE user_id = $1 AND book_id = $2`,
    [user.id, bookId.data],
  );
  await query("DELETE FROM activities WHERE user_id = $1 AND book_id = $2 AND type = 'reviewed'", [user.id, bookId.data]);
  refresh(bookId.data);
}

// ---------- Custom shelves ----------

const shelfName = z.string().trim().min(1, "Give your shelf a name.").max(30, "Shelf names are up to 30 characters.");
const shelfKind = z.enum(["genre", "mood", "format", "other"]);

export async function createShelf(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = z.object({ name: shelfName, kind: shelfKind }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (!(await isAcceptablePublicName(parsed.data.name))) return { error: "Please choose a different shelf name." };
  const count = await queryOne<{ n: number }>("SELECT count(*)::int AS n FROM shelves WHERE user_id = $1", [user.id]);
  if ((count?.n ?? 0) >= 30) return { error: "You can have up to 30 shelves." };
  const row = await queryOne(
    "INSERT INTO shelves (user_id, name, kind) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING id",
    [user.id, parsed.data.name, parsed.data.kind],
  );
  if (!row) return { error: "You already have a shelf with that name." };
  refresh();
  return { ok: `Created “${parsed.data.name}”.` };
}

export async function deleteShelf(form: FormData) {
  const user = await requireUser();
  const shelfId = id.safeParse(form.get("shelf_id"));
  if (!shelfId.success) return;
  await query("DELETE FROM shelves WHERE id = $1 AND user_id = $2", [shelfId.data, user.id]);
  refresh();
}

export async function toggleShelfBook(form: FormData) {
  const user = await requireUser();
  const parsed = z.object({ shelf_id: id, book_id: id }).safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const { shelf_id, book_id } = parsed.data;
  const shelf = await queryOne("SELECT 1 FROM shelves WHERE id = $1 AND user_id = $2", [shelf_id, user.id]);
  if (!shelf || !(await bookExists(book_id))) return;
  const removed = await query("DELETE FROM shelf_books WHERE shelf_id = $1 AND book_id = $2 RETURNING 1", [shelf_id, book_id]);
  if (removed.length === 0) await query("INSERT INTO shelf_books (shelf_id, book_id) VALUES ($1, $2)", [shelf_id, book_id]);
  refresh(book_id);
}

// ---------- Reactions (the only way readers interact with each other: no comments) ----------

export async function toggleReaction(activityId: number, emoji: string): Promise<boolean> {
  const user = await requireUser();
  const a = id.safeParse(activityId);
  const e = z.enum(Object.keys(REACTIONS) as [keyof typeof REACTIONS]).safeParse(emoji);
  if (!a.success || !e.success) return false;
  if (!(await rateLimit(`react:${user.id}`, 60, 60))) return false;
  const visible = await queryOne(
    "SELECT 1 FROM activities a JOIN users u ON u.id = a.user_id AND u.status = 'active' WHERE a.id = $1",
    [a.data],
  );
  if (!visible) return false;
  const removed = await query(
    "DELETE FROM reactions WHERE activity_id = $1 AND user_id = $2 AND emoji = $3 RETURNING 1",
    [a.data, user.id, e.data],
  );
  if (removed.length === 0) {
    await query("INSERT INTO reactions (activity_id, user_id, emoji) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING", [
      a.data,
      user.id,
      e.data,
    ]);
  }
  return true;
}

// ---------- Personal yearly goal ----------

export async function setYearlyGoal(_prev: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const goal = z.coerce.number().int().min(1, "Pick at least 1 book.").max(365, "That's a lot! Try 365 or fewer.").safeParse(form.get("goal"));
  if (!goal.success) return { error: goal.error.issues[0]?.message };
  const year = new Date().getUTCFullYear();
  const title = `My ${year} reading goal`;
  const existing = await queryOne<{ id: number }>(
    `SELECT c.id FROM challenges c JOIN challenge_members cm ON cm.challenge_id = c.id
      WHERE c.kind = 'personal' AND cm.user_id = $1 AND c.starts_on = make_date($2, 1, 1)`,
    [user.id, year],
  );
  if (existing) {
    await query("UPDATE challenges SET goal = $1 WHERE id = $2", [goal.data, existing.id]);
  } else {
    const c = await queryOne<{ id: number }>(
      `INSERT INTO challenges (title, goal, starts_on, ends_on, kind, created_by)
       VALUES ($1, $2, make_date($3, 1, 1), make_date($3, 12, 31), 'personal', $4) RETURNING id`,
      [title, goal.data, year, user.id],
    );
    await query("INSERT INTO challenge_members (challenge_id, user_id) VALUES ($1, $2)", [c!.id, user.id]);
  }
  await syncChallenges(user.id);
  refresh();
  return { ok: `Goal set: ${goal.data} books in ${year}!` };
}
