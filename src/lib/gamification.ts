import "server-only";
import { query, queryOne } from "./db";

export type Stats = {
  user_id: number;
  books_read: number;
  books_this_year: number;
  reviews: number;
  ratings: number;
  genres: number;
  speedy: number;
  shelves: number;
  challenges_done: number;
  points: number;
};

// Points are always derived from the reading data, so there is no points counter for anyone to tamper with.
const STATS_SQL = `
  WITH ub AS (
    SELECT ub.user_id,
           count(*) FILTER (WHERE ub.status = 'read')::int AS books_read,
           count(*) FILTER (WHERE ub.status = 'read'
             AND date_part('year', coalesce(ub.finished_on, ub.updated_at::date)) = date_part('year', now()))::int AS books_this_year,
           count(*) FILTER (WHERE ub.review_status = 'published')::int AS reviews,
           count(*) FILTER (WHERE ub.rating IS NOT NULL)::int AS ratings,
           count(DISTINCT b.genre) FILTER (WHERE ub.status = 'read')::int AS genres,
           count(*) FILTER (WHERE ub.status = 'read' AND ub.finished_on - ub.started_on BETWEEN 0 AND 7)::int AS speedy
      FROM user_books ub JOIN books b ON b.id = ub.book_id
     GROUP BY ub.user_id
  ),
  sh AS (SELECT user_id, count(*)::int AS shelves FROM shelves GROUP BY user_id),
  ch AS (SELECT user_id, count(*)::int AS challenges_done FROM challenge_members WHERE completed_at IS NOT NULL GROUP BY user_id)
  SELECT u.id AS user_id, u.username, u.display_name, u.class_name,
         coalesce(ub.books_read, 0) AS books_read,
         coalesce(ub.books_this_year, 0) AS books_this_year,
         coalesce(ub.reviews, 0) AS reviews,
         coalesce(ub.ratings, 0) AS ratings,
         coalesce(ub.genres, 0) AS genres,
         coalesce(ub.speedy, 0) AS speedy,
         coalesce(sh.shelves, 0) AS shelves,
         coalesce(ch.challenges_done, 0) AS challenges_done,
         (coalesce(ub.books_read, 0) * 10 + coalesce(ub.reviews, 0) * 5 + coalesce(ub.ratings, 0) * 2
          + coalesce(ub.genres, 0) * 3 + coalesce(ch.challenges_done, 0) * 25)::int AS points
    FROM users u
    LEFT JOIN ub ON ub.user_id = u.id
    LEFT JOIN sh ON sh.user_id = u.id
    LEFT JOIN ch ON ch.user_id = u.id
`;

export async function getStats(userId: number): Promise<Stats> {
  const row = await queryOne<Stats>(`${STATS_SQL} WHERE u.id = $1`, [userId]);
  return row!;
}

export type LeaderRow = Stats & { username: string; display_name: string; class_name: string | null };

export async function getLeaderboard(className?: string | null, limit = 25): Promise<LeaderRow[]> {
  return query<LeaderRow>(
    `${STATS_SQL} WHERE u.status = 'active' AND u.role = 'student' AND ($1::text IS NULL OR u.class_name = $1)
     ORDER BY points DESC, books_read DESC, u.display_name LIMIT $2`,
    [className ?? null, limit],
  );
}

export const LEVELS = [
  { min: 0, name: "Book Sprout", icon: "🌱" },
  { min: 25, name: "Page Turner", icon: "📖" },
  { min: 60, name: "Chapter Champion", icon: "🏅" },
  { min: 120, name: "Story Explorer", icon: "🧭" },
  { min: 200, name: "Book Wizard", icon: "🧙" },
  { min: 350, name: "Library Legend", icon: "🏰" },
  { min: 600, name: "Reading Royalty", icon: "👑" },
];

export function levelFor(points: number) {
  let idx = 0;
  LEVELS.forEach((l, i) => {
    if (points >= l.min) idx = i;
  });
  const next = LEVELS[idx + 1] ?? null;
  const current = LEVELS[idx];
  const progress = next ? Math.round(((points - current.min) / (next.min - current.min)) * 100) : 100;
  return { ...current, number: idx + 1, next, progress };
}

type Badge = { id: string; icon: string; name: string; description: string; earned: (s: Stats & { streak: number }) => boolean };

export const BADGES: Badge[] = [
  { id: "first-book", icon: "📘", name: "First Chapter", description: "Finish your first book", earned: (s) => s.books_read >= 1 },
  { id: "five-books", icon: "🖐️", name: "High Five", description: "Finish 5 books", earned: (s) => s.books_read >= 5 },
  { id: "ten-books", icon: "🔟", name: "Perfect Ten", description: "Finish 10 books", earned: (s) => s.books_read >= 10 },
  { id: "twentyfive-books", icon: "🚀", name: "Book Rocket", description: "Finish 25 books", earned: (s) => s.books_read >= 25 },
  { id: "fifty-books", icon: "🏆", name: "Half Century", description: "Finish 50 books", earned: (s) => s.books_read >= 50 },
  { id: "first-review", icon: "✍️", name: "Critic", description: "Have a review published", earned: (s) => s.reviews >= 1 },
  { id: "ten-reviews", icon: "📰", name: "Book Reporter", description: "Have 10 reviews published", earned: (s) => s.reviews >= 10 },
  { id: "rater", icon: "⭐", name: "Star Giver", description: "Rate 5 books", earned: (s) => s.ratings >= 5 },
  { id: "explorer", icon: "🗺️", name: "Genre Explorer", description: "Read books from 3 different genres", earned: (s) => s.genres >= 3 },
  { id: "adventurer", icon: "🌈", name: "Genre Adventurer", description: "Read books from 6 different genres", earned: (s) => s.genres >= 6 },
  { id: "speedy", icon: "⚡", name: "Speed Reader", description: "Finish a book within a week of starting it", earned: (s) => s.speedy >= 1 },
  { id: "organiser", icon: "🗂️", name: "Librarian", description: "Create your own bookshelf", earned: (s) => s.shelves >= 1 },
  { id: "challenger", icon: "🎯", name: "Challenge Champion", description: "Complete a reading challenge", earned: (s) => s.challenges_done >= 1 },
  { id: "streak-3", icon: "🔥", name: "On Fire", description: "Finish a book in 3 months in a row", earned: (s) => s.streak >= 3 },
];

/** Consecutive months (ending this month or last month) in which the reader finished at least one book. */
export async function getStreak(userId: number): Promise<number> {
  const rows = await query<{ m: string }>(
    `SELECT DISTINCT to_char(date_trunc('month', coalesce(finished_on, updated_at::date)), 'YYYY-MM') AS m
       FROM user_books WHERE user_id = $1 AND status = 'read' ORDER BY m DESC`,
    [userId],
  );
  const months = new Set(rows.map((r) => r.m));
  const d = new Date();
  const key = (dt: Date) => `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}`;
  let cursor = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  if (!months.has(key(cursor))) cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - 1, 1));
  let streak = 0;
  while (months.has(key(cursor))) {
    streak++;
    cursor = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() - 1, 1));
  }
  return streak;
}

export async function getProfileGame(userId: number) {
  const [stats, streak] = await Promise.all([getStats(userId), getStreak(userId)]);
  const all = { ...stats, streak };
  return {
    stats: all,
    level: levelFor(stats.points),
    badges: BADGES.map((b) => ({ id: b.id, icon: b.icon, name: b.name, description: b.description, earned: b.earned(all) })),
  };
}
