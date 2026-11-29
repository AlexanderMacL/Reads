#!/usr/bin/env node
// Applies the schema, inserts default settings and seed data, and creates the first admin account.
// Safe to run repeatedly: it runs automatically before every `npm run build` (including on Vercel).
import { readFileSync } from "node:fs";
import { randomBytes, scryptSync, hkdfSync, createCipheriv } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
import pg from "pg";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const isProd = process.env.NODE_ENV === "production" || !!process.env.VERCEL;

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.error(
    "\n[migrate] No DATABASE_URL (or POSTGRES_URL) is set.\n" +
      "On Vercel: open the project → Storage → connect a Postgres database (e.g. Neon), then redeploy.\n" +
      "Locally: put DATABASE_URL in .env.local.\n",
  );
  process.exit(1);
}

const secret = process.env.APP_SECRET || (isProd ? "" : "dev-only-insecure-secret-change-me");
if (!secret || secret.length < 32) {
  console.error("\n[migrate] APP_SECRET must be set to a random string of at least 32 characters.\n");
  process.exit(1);
}

function encrypt(plain) {
  const key = Buffer.from(hkdfSync("sha256", secret, "reads", "forbidden-words-v1", 32));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ct = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return "v1:" + Buffer.concat([iv, cipher.getAuthTag(), ct]).toString("base64");
}

function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString("base64")}$${hash.toString("base64")}`;
}

function randomJoinCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(6), (b) => alphabet[b % alphabet.length]).join("");
}

const DEFAULT_CRITERIA = `This is a reading website for school children. Decide whether a short book review written by a child is safe to show to other children.

Mark it UNSAFE if it contains any of:
- swearing, rude words or sexual content (including disguised spellings)
- bullying, insults or mean comments about a real person (classmates, teachers, family)
- personal information: full names of other children, phone numbers, addresses, emails, usernames for other apps, plans to meet up
- hate speech or discrimination
- references to self-harm, violence against real people, drugs, alcohol or weapons that are not simply describing the book's plot
- links or advertising

Mark it SAFE if it is an ordinary opinion about the book, even if the opinion is negative (e.g. "I found it boring").`;

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query(readFileSync(path.join(root, "db/schema.sql"), "utf8"));

  const defaults = {
    signup_enabled: "true",
    require_approval: "true",
    join_code: randomJoinCode(),
    moderation_mode: "auto",
    llm_enabled: "false",
    llm_criteria: DEFAULT_CRITERIA,
    leaderboard_enabled: "true",
  };
  for (const [key, value] of Object.entries(defaults)) {
    await client.query("INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING", [key, value]);
  }

  const { rowCount: hasWords } = await client.query("SELECT 1 FROM settings WHERE key = 'forbidden_words_enc'");
  if (!hasWords) {
    const blob = readFileSync(path.join(root, "db/seed-wordlist.b64"), "utf8").replace(/\s+/g, "");
    const words = JSON.parse(Buffer.from(blob, "base64").toString("utf8").split("").reverse().join(""));
    await client.query("INSERT INTO settings (key, value) VALUES ('forbidden_words_enc', $1)", [
      encrypt(words.join("\n")),
    ]);
    console.log(`[migrate] Stored encrypted starter word list (${words.length} entries).`);
  }

  const { rows: bookCount } = await client.query("SELECT count(*)::int AS n FROM books");
  if (bookCount[0].n === 0) {
    const books = JSON.parse(readFileSync(path.join(root, "db/seed-books.json"), "utf8"));
    for (const b of books) {
      await client.query(
        `INSERT INTO books (isbn13, title, author, genre, age_range, cover_url)
         VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (isbn13) DO NOTHING`,
        [b.isbn13, b.title, b.author, b.genre, b.age_range, `https://covers.openlibrary.org/b/isbn/${b.isbn13}-M.jpg`],
      );
    }
    console.log(`[migrate] Seeded ${books.length} books.`);
  }

  const adminUser = (process.env.ADMIN_USERNAME || "").trim().toLowerCase();
  const adminPass = process.env.ADMIN_PASSWORD || "";
  const { rowCount: hasAdmin } = await client.query("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1");
  if (!hasAdmin) {
    if (adminUser && adminPass) {
      if (!/^[a-z0-9_]{3,20}$/.test(adminUser)) throw new Error("ADMIN_USERNAME must be 3-20 characters: a-z, 0-9, _");
      if (adminPass.length < 12) throw new Error("ADMIN_PASSWORD must be at least 12 characters");
      await client.query(
        `INSERT INTO users (username, display_name, password_hash, role, status)
         VALUES ($1, 'Admin', $2, 'admin', 'active')
         ON CONFLICT (username) DO UPDATE SET role = 'admin', status = 'active', password_hash = EXCLUDED.password_hash`,
        [adminUser, hashPassword(adminPass)],
      );
      console.log(`[migrate] Created admin account "${adminUser}".`);
    } else {
      console.warn("[migrate] No admin exists yet. Set ADMIN_USERNAME and ADMIN_PASSWORD and redeploy to create one.");
    }
  }
  console.log("[migrate] Done.");
} finally {
  await client.end();
}
