"use server";

// Every action re-checks the admin role itself: server actions are public HTTP endpoints,
// so the hidden URL and the admin layout are not relied on for security.

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { query, queryOne, transaction } from "@/lib/db";
import { audit, requireAdmin, revokeUserSessions } from "@/lib/auth";
import { encrypt, friendlyPassword, hashPassword } from "@/lib/crypto";
import { setSetting } from "@/lib/settings";
import { classifyWithClaude, findForbidden, findPersonalInfo, getForbiddenWords } from "@/lib/moderation";
import { syncChallenges } from "@/lib/challenges";
import { lookupIsbn, similarTitles, toIsbn13 } from "@/lib/isbn";
import { getSettings } from "@/lib/settings";

export type AdminState = { error?: string; ok?: string; rows?: string[][] } | null;

const id = z.coerce.number().int().positive().max(2_147_483_647);
const ids = (form: FormData) =>
  form
    .getAll("ids")
    .map((v) => Number(v))
    .filter((n) => Number.isInteger(n) && n > 0 && n < 2_147_483_647)
    .slice(0, 2000);

function done() {
  revalidatePath("/", "layout");
}

// ---------------- Users ----------------

export async function bulkUsers(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const op = String(form.get("op") ?? "");
  const selected = ids(form).filter((n) => n !== admin.id); // admins can't lock themselves out
  if (selected.length === 0) return { error: "Tick at least one account first (you can’t change your own account here)." };

  switch (op) {
    case "approve":
    case "enable":
      await query("UPDATE users SET status = 'active' WHERE id = ANY($1::int[])", [selected]);
      break;
    case "disable":
      await query("UPDATE users SET status = 'disabled' WHERE id = ANY($1::int[])", [selected]);
      await query("DELETE FROM sessions WHERE user_id = ANY($1::int[])", [selected]);
      break;
    case "class": {
      const cls = z.string().trim().max(40).parse(form.get("class_name") ?? "");
      await query("UPDATE users SET class_name = $2 WHERE id = ANY($1::int[])", [selected, cls || null]);
      break;
    }
    case "assign": {
      const challengeId = id.safeParse(form.get("challenge_id"));
      if (!challengeId.success) return { error: "Choose a challenge to assign." };
      const c = await queryOne("SELECT 1 FROM challenges WHERE id = $1 AND kind = 'assigned'", [challengeId.data]);
      if (!c) return { error: "Challenge not found." };
      await query(
        `INSERT INTO challenge_members (challenge_id, user_id) SELECT $1, unnest($2::int[]) ON CONFLICT DO NOTHING`,
        [challengeId.data, selected],
      );
      for (const u of selected) await syncChallenges(u);
      break;
    }
    case "delete":
      await query("DELETE FROM users WHERE id = ANY($1::int[]) AND role <> 'admin'", [selected]);
      break;
    default:
      return { error: "Unknown action." };
  }
  await audit(admin.id, `users.${op}`, { ids: selected });
  done();
  return { ok: `Done: ${op} for ${selected.length} account${selected.length === 1 ? "" : "s"}.` };
}

export async function resetPassword(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const userId = id.safeParse(form.get("user_id"));
  if (!userId.success) return { error: "Bad request." };
  const pw = friendlyPassword();
  const row = await queryOne<{ username: string }>(
    "UPDATE users SET password_hash = $2 WHERE id = $1 AND role = 'student' RETURNING username",
    [userId.data, await hashPassword(pw)],
  );
  if (!row) return { error: "Only student passwords can be reset here." };
  await revokeUserSessions(userId.data);
  await audit(admin.id, "users.reset_password", { id: userId.data });
  return { ok: `New password for @${row.username}: ${pw}` };
}

export async function setRole(form: FormData) {
  const admin = await requireAdmin();
  const parsed = z.object({ user_id: id, role: z.enum(["student", "admin"]) }).safeParse(Object.fromEntries(form));
  if (!parsed.success || parsed.data.user_id === admin.id) return;
  await query("UPDATE users SET role = $2, status = 'active' WHERE id = $1", [parsed.data.user_id, parsed.data.role]);
  await revokeUserSessions(parsed.data.user_id);
  await audit(admin.id, "users.set_role", parsed.data);
  done();
}

/** Batch-creates accounts from lines of "username, display name, class[, password]". */
export async function createUsers(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const text = String(form.get("csv") ?? "").slice(0, 100_000);
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return { error: "Paste at least one line." };
  if (lines.length > 500) return { error: "Up to 500 accounts at a time, please." };

  const rows: string[][] = [["Username", "Display name", "Class", "Password / result"]];
  let created = 0;
  for (const line of lines) {
    const [rawUser = "", rawName = "", rawClass = "", rawPw = ""] = line.split(",").map((s) => s.trim());
    const username = rawUser.toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(username)) {
      rows.push([rawUser, rawName, rawClass, "❌ username must be 3–20 of a-z 0-9 _"]);
      continue;
    }
    const name = rawName || username;
    if (!/^[\p{L} .'-]{1,40}$/u.test(name)) {
      rows.push([username, rawName, rawClass, "❌ display name has unsupported characters"]);
      continue;
    }
    if (rawPw && rawPw.length < 8) {
      rows.push([username, name, rawClass, "❌ password must be 8+ characters"]);
      continue;
    }
    const pw = rawPw || friendlyPassword();
    const ok = await queryOne(
      `INSERT INTO users (username, display_name, password_hash, status, class_name)
       VALUES ($1, $2, $3, 'active', $4) ON CONFLICT (username) DO NOTHING RETURNING id`,
      [username, name, await hashPassword(pw), rawClass.slice(0, 40) || null],
    );
    if (ok) created++;
    rows.push([username, name, rawClass, ok ? pw : "❌ username already taken"]);
  }
  await audit(admin.id, "users.batch_create", { created });
  done();
  return { ok: `Created ${created} of ${lines.length} accounts. Copy the passwords now: they won’t be shown again.`, rows };
}

// ---------------- Challenges ----------------

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a date.");

export async function createChallenge(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      title: z.string().trim().min(1, "Give the challenge a title.").max(80),
      description: z.string().trim().max(300).optional(),
      goal: z.coerce.number().int().min(1).max(1000),
      starts_on: dateStr,
      ends_on: dateStr,
      genre: z.string().trim().max(40).optional(),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const d = parsed.data;
  if (d.ends_on < d.starts_on) return { error: "The end date is before the start date." };
  const members = ids(form);
  if (members.length === 0) return { error: "Choose at least one reader to assign it to." };

  const challengeId = await transaction(async (db) => {
    const c = await db.query<{ id: number }>(
      `INSERT INTO challenges (title, description, goal, starts_on, ends_on, genre, kind, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, 'assigned', $7) RETURNING id`,
      [d.title, d.description || null, d.goal, d.starts_on, d.ends_on, d.genre || null, admin.id],
    );
    await db.query(
      `INSERT INTO challenge_members (challenge_id, user_id)
       SELECT $1, id FROM users WHERE id = ANY($2::int[]) ON CONFLICT DO NOTHING`,
      [c.rows[0].id, members],
    );
    return c.rows[0].id;
  });
  for (const u of members) await syncChallenges(u);
  await audit(admin.id, "challenges.create", { id: challengeId, members: members.length });
  done();
  return { ok: `Challenge created and assigned to ${members.length} reader${members.length === 1 ? "" : "s"}.` };
}

export async function deleteChallenge(form: FormData) {
  const admin = await requireAdmin();
  const cid = id.safeParse(form.get("challenge_id"));
  if (!cid.success) return;
  await query("DELETE FROM activities WHERE challenge_id = $1", [cid.data]);
  await query("DELETE FROM challenges WHERE id = $1 AND kind = 'assigned'", [cid.data]);
  await audit(admin.id, "challenges.delete", { id: cid.data });
  done();
}

// ---------------- Moderation ----------------

export async function moderateReview(form: FormData) {
  const admin = await requireAdmin();
  const parsed = z
    .object({ user_book_id: id, decision: z.enum(["publish", "reject", "unpublish"]) })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return;
  const { user_book_id, decision } = parsed.data;
  const row = await queryOne<{ user_id: number; book_id: number }>(
    `UPDATE user_books SET review_status = $2, review_flag_reason = CASE WHEN $2 = 'published' THEN NULL ELSE review_flag_reason END
      WHERE id = $1 AND review IS NOT NULL RETURNING user_id, book_id`,
    [user_book_id, decision === "publish" ? "published" : "rejected"],
  );
  if (row) {
    if (decision === "publish") {
      await query(
        `INSERT INTO activities (user_id, book_id, type) VALUES ($1, $2, 'reviewed')
         ON CONFLICT (user_id, book_id, type) WHERE book_id IS NOT NULL DO UPDATE SET created_at = now()`,
        [row.user_id, row.book_id],
      );
    } else {
      await query("DELETE FROM activities WHERE user_id = $1 AND book_id = $2 AND type = 'reviewed'", [row.user_id, row.book_id]);
    }
  }
  await audit(admin.id, `reviews.${decision}`, { user_book_id });
  done();
}

// ---------------- Books ----------------

const bookSchema = z.object({
  isbn: z.string().trim().max(20).optional(),
  title: z.string().trim().min(1, "Title is required.").max(200),
  author: z.string().trim().min(1, "Author is required.").max(200),
  genre: z.string().trim().max(40).optional(),
  age_range: z.string().trim().max(20).optional(),
  pages: z.union([z.literal(""), z.coerce.number().int().min(1).max(5000)]).optional(),
});

export async function addBook(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const parsed = bookSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Please check the form." };
  const d = parsed.data;
  let isbn13: string | null = null;
  if (d.isbn) {
    isbn13 = toIsbn13(d.isbn);
    if (!isbn13) return { error: "That ISBN isn’t valid. Check the digits, or leave it blank." };
  }
  const row = await queryOne(
    `INSERT INTO books (isbn13, title, author, genre, age_range, pages, cover_url)
     VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (isbn13) DO NOTHING RETURNING id`,
    [
      isbn13,
      d.title,
      d.author,
      d.genre || null,
      d.age_range || null,
      d.pages || null,
      isbn13 ? `https://covers.openlibrary.org/b/isbn/${isbn13}-M.jpg` : null,
    ],
  );
  if (!row) return { error: "A book with that ISBN is already in the catalogue." };
  await audit(admin.id, "books.add", { isbn13, title: d.title });
  done();
  return { ok: `Added “${d.title}”.` };
}

export async function lookupBook(isbn: string) {
  await requireAdmin();
  const isbn13 = toIsbn13(String(isbn).slice(0, 20));
  if (!isbn13) return { error: "That ISBN isn’t valid." } as const;
  const found = await lookupIsbn(isbn13);
  if (!found) return { error: "Couldn’t find that ISBN on Open Library. You can still type the details in." } as const;
  return { isbn13, ...found } as const;
}

/** Imports lines of "isbn, title, author, genre, age range". Title/author may be blank to fetch from Open Library. */
export async function importBooks(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const lines = String(form.get("csv") ?? "")
    .slice(0, 200_000)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Paste at least one line." };
  if (lines.length > 300) return { error: "Up to 300 books at a time, please." };
  const rows: string[][] = [["ISBN", "Title", "Result"]];
  let added = 0;
  for (const line of lines) {
    const [rawIsbn = "", rawTitle = "", rawAuthor = "", genre = "", age = ""] = line.split(",").map((s) => s.trim());
    const isbn13 = rawIsbn ? toIsbn13(rawIsbn) : null;
    if (rawIsbn && !isbn13) {
      rows.push([rawIsbn, rawTitle, "❌ invalid ISBN"]);
      continue;
    }
    let title = rawTitle;
    let author = rawAuthor;
    let pages: number | null = null;
    if (isbn13 && (!title || !author)) {
      const found = await lookupIsbn(isbn13);
      title ||= found?.title ?? "";
      author ||= found?.author ?? "";
      pages = found?.pages ?? null;
    }
    if (!title || !author) {
      rows.push([rawIsbn, rawTitle, "❌ needs a title and author (not found online)"]);
      continue;
    }
    const ok = await queryOne(
      `INSERT INTO books (isbn13, title, author, genre, age_range, pages, cover_url, verified)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (isbn13) DO NOTHING RETURNING id`,
      [
        isbn13,
        title.slice(0, 200),
        author.slice(0, 200),
        genre.slice(0, 40) || null,
        age.slice(0, 20) || null,
        pages,
        isbn13 ? `https://covers.openlibrary.org/b/isbn/${isbn13}-M.jpg` : null,
        pages !== null,
      ],
    );
    if (ok) added++;
    rows.push([isbn13 ?? "", title, ok ? "✅ added" : "⚠️ already in catalogue"]);
  }
  await audit(admin.id, "books.import", { added });
  done();
  return { ok: `Added ${added} of ${lines.length} books.`, rows };
}

/** Checks up to 20 unverified ISBNs against Open Library and reports any that look like the wrong book. */
export async function verifyBooks(_prev: AdminState): Promise<AdminState> {
  await requireAdmin();
  const books = await query<{ id: number; isbn13: string; title: string }>(
    "SELECT id, isbn13, title FROM books WHERE isbn13 IS NOT NULL AND NOT verified ORDER BY id LIMIT 20",
  );
  if (books.length === 0) return { ok: "Every book with an ISBN has been checked." };
  const rows: string[][] = [["Our title", "ISBN", "Open Library says", "Result"]];
  for (const b of books) {
    const found = await lookupIsbn(b.isbn13);
    if (!found) {
      rows.push([b.title, b.isbn13, "(not found)", "⚠️ check manually"]);
      continue;
    }
    const match = similarTitles(b.title, found.title);
    if (match) {
      await query("UPDATE books SET verified = true, pages = coalesce(pages, $2) WHERE id = $1", [b.id, found.pages]);
    }
    rows.push([b.title, b.isbn13, found.title, match ? "✅ verified" : "⚠️ titles differ: edit the ISBN"]);
  }
  const left = await queryOne<{ n: number }>("SELECT count(*)::int AS n FROM books WHERE isbn13 IS NOT NULL AND NOT verified");
  done();
  return { ok: `Checked ${books.length} books. ${left?.n ?? 0} still unverified (includes any flagged above).`, rows };
}

export async function updateBook(form: FormData) {
  const admin = await requireAdmin();
  const bookId = id.safeParse(form.get("book_id"));
  const parsed = bookSchema.safeParse(Object.fromEntries(form));
  if (!bookId.success || !parsed.success) return;
  const d = parsed.data;
  const isbn13 = d.isbn ? toIsbn13(d.isbn) : null;
  if (d.isbn && !isbn13) return;
  await query(
    `UPDATE books SET isbn13 = $2, title = $3, author = $4, genre = $5, age_range = $6,
            cover_url = CASE WHEN $2::text IS NULL THEN NULL ELSE 'https://covers.openlibrary.org/b/isbn/' || $2 || '-M.jpg' END,
            verified = CASE WHEN isbn13 IS DISTINCT FROM $2 THEN false ELSE verified END
      WHERE id = $1`,
    [bookId.data, isbn13, d.title, d.author, d.genre || null, d.age_range || null],
  );
  await audit(admin.id, "books.update", { id: bookId.data });
  done();
}

export async function deleteBook(form: FormData) {
  const admin = await requireAdmin();
  const bookId = id.safeParse(form.get("book_id"));
  if (!bookId.success) return;
  await query("DELETE FROM books WHERE id = $1", [bookId.data]);
  await audit(admin.id, "books.delete", { id: bookId.data });
  done();
}

// ---------------- Settings ----------------

export async function saveSettings(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const parsed = z
    .object({
      join_code: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{4,20}$/, "Join codes are 4–20 letters or numbers."),
      moderation_mode: z.enum(["auto", "manual"]),
      llm_criteria: z.string().trim().min(20, "Describe the criteria in a sentence or two.").max(4000),
    })
    .safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const flag = (k: string) => (form.get(k) === "on" ? "true" : "false");
  await setSetting("join_code", parsed.data.join_code);
  await setSetting("moderation_mode", parsed.data.moderation_mode);
  await setSetting("llm_criteria", parsed.data.llm_criteria);
  await setSetting("signup_enabled", flag("signup_enabled"));
  await setSetting("require_approval", flag("require_approval"));
  await setSetting("llm_enabled", flag("llm_enabled"));
  await setSetting("leaderboard_enabled", flag("leaderboard_enabled"));
  await audit(admin.id, "settings.update");
  done();
  return { ok: "Settings saved." };
}

export async function saveWordList(_prev: AdminState, form: FormData): Promise<AdminState> {
  const admin = await requireAdmin();
  const words = [
    ...new Set(
      String(form.get("words") ?? "")
        .slice(0, 100_000)
        .split(/\r?\n/)
        .map((w) => w.trim().toLowerCase())
        .filter((w) => w.length > 0 && w.length <= 60),
    ),
  ];
  await setSetting("forbidden_words_enc", encrypt(words.join("\n")));
  await audit(admin.id, "settings.wordlist", { count: words.length });
  return { ok: `Saved ${words.length} words and phrases (stored encrypted).` };
}

export async function testScreening(_prev: AdminState, form: FormData): Promise<AdminState> {
  await requireAdmin();
  const text = String(form.get("text") ?? "").slice(0, 500);
  if (!text.trim()) return { error: "Type some text to test." };
  const rows: string[][] = [["Check", "Result"]];
  const word = findForbidden(text, await getForbiddenWords());
  rows.push(["Word list", word ? `⚠️ matched “${word}”` : "✅ clean"]);
  const pii = findPersonalInfo(text);
  rows.push(["Personal info / links", pii ? `⚠️ ${pii}` : "✅ clean"]);
  const settings = await getSettings();
  if (!process.env.ANTHROPIC_API_KEY) rows.push(["AI check", "Not available: ANTHROPIC_API_KEY is not set"]);
  else {
    try {
      const v = await classifyWithClaude(text, "(test)", settings.llm_criteria);
      rows.push(["AI check" + (settings.llm_enabled ? "" : " (currently switched off)"), `${v.safe ? "✅ safe" : "⚠️ unsafe"}: ${v.reason}`]);
    } catch (e) {
      rows.push(["AI check", `Error: ${e instanceof Error ? e.message.slice(0, 200) : "failed"}`]);
    }
  }
  return { ok: "Test finished (nothing was saved).", rows };
}
