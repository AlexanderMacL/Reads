# Reads 📚

A small, safe, Goodreads-style reading club for a school. Children track books, organise bookshelves, rate and
review books, take on reading challenges, earn badges and levels, and cheer each other on with emoji reactions.
Teachers manage everything from a hidden admin area.

## Features

**For students**
- Public **sign-up** (needs a school join code; new accounts wait for teacher approval by default) and **log in**
- **Bookshelves**: default *Want to Read / Currently Reading / Read*, plus custom shelves tagged as genre, mood or format
- **Ratings** out of 5 stars, **start and finish dates**, and **short reviews** (up to 500 characters)
- **Social feed** of what everyone is reading, public **profile pages**, "who's reading this now" on each book
- **Reactions only** (👍 ❤️ 😂 😮 🎉 📚). There are deliberately no comments or messages.
- **Gamification**: points, 7 levels (Book Sprout → Reading Royalty), 14 badges, monthly reading streaks, leaderboard (school or class)
- **Reading challenges**: a personal yearly goal, plus challenges set by teachers, with progress bars
- Works on phones and can be added to the home screen like an app

**For teachers (hidden admin area)**
- Approve, disable, delete and reset passwords for accounts; set classes; **bulk-create accounts** from a pasted list
- **Assign challenges to many students at once** (whole classes or hand-picked), optionally limited to a genre
- **Review moderation queue**: publish / reject held reviews, unpublish anything that slipped through
- **Book catalogue**: add by ISBN (auto-filled from Open Library), bulk import, edit, and verify ISBNs
- **Settings**: join code, sign-up on/off, approval on/off, moderation mode, leaderboard on/off
- **Forbidden-words list** (stored encrypted, editable by admins only) and optional **Claude AI screening** with editable criteria
- Audit log of admin actions

## How the safety features work

| Risk | Protection |
| --- | --- |
| Strangers joining | Sign-up needs the school join code, and accounts need teacher approval (both on by default). |
| Unkind or unsafe reviews | Every review is screened before anyone else sees it. Anything doubtful is held for a teacher, never auto-published. |
| Disguised swearing | The word filter undoes look-alike letters (`sh1t`), repeated letters (`shiiit`), spaced letters (`l o s e r`), accents and full-width characters. |
| Sharing personal details | Reviews with email addresses, phone numbers, links or @handles are held for a teacher. |
| Inappropriate names | Usernames, display names, class names and shelf names go through the same word and personal-info filters. |
| Children reading the word list | The list is AES-256-GCM encrypted in the database. The starter list in the repo is obfuscated. Only admins can view it. |
| Finding the admin area | It lives at a secret URL (`ADMIN_PATH`). `/admin` always returns 404, and so does the secret URL for anyone who isn't an admin. |
| Calling admin functions directly | Every admin action re-checks the admin role on the server (tested: a student calling them gets nothing). |
| Cheating the leaderboard | Points are calculated from reading data, never stored. Marking books read is rate-limited (15/day), and dates can't be in the future. |
| Password guessing | Logins are rate-limited per username and per device. Passwords are hashed with scrypt. Sessions are random tokens stored hashed. |
| XSS / CSRF / clickjacking | No user HTML is ever rendered, there is a strict nonce-based Content Security Policy, and same-origin checks on all actions. `X-Frame-Options: DENY`. |
| Search engines | Every page is `noindex` and `robots.txt` disallows everything. Content is only visible to logged-in members. |

## Deploying to Vercel

1. **Import the repo**: on [vercel.com](https://vercel.com) choose **Add New → Project** and import this GitHub repository.
   The defaults are fine (framework: Next.js; the build command runs the database migration automatically).
2. **Add a database**: in the project, open **Storage → Create Database → Neon (Postgres)** and connect it to
   all environments. This sets `DATABASE_URL` for you.
3. **Add environment variables** (Settings → Environment Variables, for Production *and* Preview):

   | Name | Value |
   | --- | --- |
   | `APP_SECRET` | A random string, 32+ characters. Encrypts the word list, so don't change it later. Generate with `openssl rand -base64 48`. |
   | `ADMIN_PATH` | The secret admin URL segment, 8+ letters, numbers, `-` or `_`, e.g. `staff-k7f2m9qx`. Keep it private. |
   | `ADMIN_USERNAME` | The first teacher account's username, e.g. `mrs_smith` |
   | `ADMIN_PASSWORD` | Its password (12+ characters). Only used to create the account the first time. |
   | `ANTHROPIC_API_KEY` | *Optional.* Turns on the AI review check (then switch it on in Admin → Settings). |
   | `CLASSIFIER_MODEL` | *Optional.* Defaults to `claude-opus-5-5`; `claude-haiku-5-5` is much cheaper. |

4. **Redeploy** (Deployments → ⋯ → Redeploy) so the build runs with the new variables.
5. Log in with the admin account, then visit `https://<your-site>/<ADMIN_PATH>`. The dashboard shows the
   **join code** to give to students.

Every push to a branch gets its own Preview URL. Vercel protects Preview URLs with a Vercel login by default,
which suits testing. For real use, merge to `main` and share the Production URL.

## Running locally

```bash
npm install
# needs a Postgres database; copy .env.example to .env.local and fill it in
npm run migrate      # create tables, seed 84 books, create the admin account
npm run dev          # http://localhost:3000 (admin area at /staff-dev unless ADMIN_PATH is set)
npm test             # word-filter unit tests
```

## Tech

Next.js 16 (App Router, server actions), React 19, Tailwind CSS 4, PostgreSQL via `pg`, Zod validation,
optional Anthropic SDK. No client-side data access: every read and write goes through server code that checks the session.
