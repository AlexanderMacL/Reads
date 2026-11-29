-- Reads schema. Every statement is idempotent so the migration can run on every deploy.

CREATE TABLE IF NOT EXISTS users (
  id            SERIAL PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,20}$'),
  display_name  TEXT NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 40),
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'admin')),
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'disabled')),
  class_name    TEXT CHECK (class_name IS NULL OR char_length(class_name) <= 40),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS users_class_idx ON users (class_name);

-- Only a SHA-256 hash of the session token is stored, so a database leak does not leak live sessions.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash   TEXT PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at   TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

-- Used for rate limiting logins, sign-ups and other abuse-prone actions.
CREATE TABLE IF NOT EXISTS rate_events (
  id         BIGSERIAL PRIMARY KEY,
  bucket     TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS rate_events_bucket_idx ON rate_events (bucket, created_at);

CREATE TABLE IF NOT EXISTS books (
  id          SERIAL PRIMARY KEY,
  isbn13      TEXT UNIQUE CHECK (isbn13 IS NULL OR isbn13 ~ '^97[89][0-9]{10}$'),
  title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 200),
  author      TEXT NOT NULL CHECK (char_length(author) BETWEEN 1 AND 200),
  genre       TEXT CHECK (genre IS NULL OR char_length(genre) <= 40),
  age_range   TEXT CHECK (age_range IS NULL OR char_length(age_range) <= 20),
  pages       INTEGER CHECK (pages IS NULL OR pages BETWEEN 1 AND 5000),
  cover_url   TEXT,
  verified    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS books_title_idx ON books (lower(title));
CREATE INDEX IF NOT EXISTS books_genre_idx ON books (genre);

-- One row per (reader, book): which default shelf it is on, dates, rating and review.
CREATE TABLE IF NOT EXISTS user_books (
  id                 SERIAL PRIMARY KEY,
  user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id            INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  status             TEXT NOT NULL CHECK (status IN ('want_to_read', 'currently_reading', 'read')),
  rating             SMALLINT CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  started_on         DATE,
  finished_on        DATE,
  review             TEXT CHECK (review IS NULL OR char_length(review) <= 500),
  review_status      TEXT NOT NULL DEFAULT 'none' CHECK (review_status IN ('none', 'pending', 'published', 'rejected')),
  review_flag_reason TEXT,
  review_updated_at  TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (user_id, book_id),
  CHECK (finished_on IS NULL OR started_on IS NULL OR finished_on >= started_on)
);
CREATE INDEX IF NOT EXISTS user_books_book_idx ON user_books (book_id);
CREATE INDEX IF NOT EXISTS user_books_review_idx ON user_books (review_status);

CREATE TABLE IF NOT EXISTS shelves (
  id         SERIAL PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30),
  kind       TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('genre', 'mood', 'format', 'other')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS shelves_user_name_idx ON shelves (user_id, lower(name));

CREATE TABLE IF NOT EXISTS shelf_books (
  shelf_id INTEGER NOT NULL REFERENCES shelves(id) ON DELETE CASCADE,
  book_id  INTEGER NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (shelf_id, book_id)
);

-- The social feed. Reactions attach to these.
CREATE TABLE IF NOT EXISTS activities (
  id           SERIAL PRIMARY KEY,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN ('want', 'started', 'finished', 'reviewed', 'challenge_completed', 'goal_set')),
  book_id      INTEGER REFERENCES books(id) ON DELETE CASCADE,
  challenge_id INTEGER,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS activities_unique_book_idx ON activities (user_id, book_id, type) WHERE book_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS activities_unique_challenge_idx ON activities (user_id, challenge_id, type) WHERE challenge_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS activities_created_idx ON activities (created_at DESC);

CREATE TABLE IF NOT EXISTS reactions (
  activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  emoji       TEXT NOT NULL CHECK (emoji IN ('thumbs', 'heart', 'laugh', 'wow', 'party', 'books')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (activity_id, user_id, emoji)
);

CREATE TABLE IF NOT EXISTS challenges (
  id          SERIAL PRIMARY KEY,
  title       TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  description TEXT CHECK (description IS NULL OR char_length(description) <= 300),
  goal        INTEGER NOT NULL CHECK (goal BETWEEN 1 AND 1000),
  starts_on   DATE NOT NULL,
  ends_on     DATE NOT NULL,
  genre       TEXT,
  kind        TEXT NOT NULL CHECK (kind IN ('personal', 'assigned')),
  created_by  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_on >= starts_on)
);

CREATE TABLE IF NOT EXISTS challenge_members (
  challenge_id INTEGER NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  PRIMARY KEY (challenge_id, user_id)
);
CREATE INDEX IF NOT EXISTS challenge_members_user_idx ON challenge_members (user_id);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         BIGSERIAL PRIMARY KEY,
  admin_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT NOT NULL,
  details    JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
