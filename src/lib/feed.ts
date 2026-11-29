import "server-only";
import { query } from "./db";

export const REACTIONS = {
  thumbs: "👍",
  heart: "❤️",
  laugh: "😂",
  wow: "😮",
  party: "🎉",
  books: "📚",
} as const;
export type ReactionKey = keyof typeof REACTIONS;

export type FeedItem = {
  id: number;
  type: "want" | "started" | "finished" | "reviewed" | "challenge_completed";
  created_at: string;
  username: string;
  display_name: string;
  book_id: number | null;
  title: string | null;
  author: string | null;
  cover_url: string | null;
  challenge_title: string | null;
  review: string | null;
  rating: number | null;
  counts: Partial<Record<ReactionKey, number>>;
  mine: ReactionKey[];
};

/**
 * Activity feed. Only shows items from active accounts, only shows reviews once they are published,
 * and hides items that no longer match the reader's shelves (e.g. a book moved back to "want to read").
 */
export async function getFeed(
  viewerId: number,
  opts: { userId?: number; bookId?: number; type?: string; limit?: number } = {},
): Promise<FeedItem[]> {
  return query<FeedItem>(
    `SELECT a.id, a.type, a.created_at, u.username, u.display_name,
            b.id AS book_id, b.title, b.author, b.cover_url, c.title AS challenge_title,
            CASE WHEN a.type = 'reviewed' THEN ub.review END AS review,
            CASE WHEN a.type IN ('finished', 'reviewed') THEN ub.rating END AS rating,
            coalesce((SELECT json_object_agg(emoji, n) FROM (
                SELECT emoji, count(*)::int AS n FROM reactions r WHERE r.activity_id = a.id GROUP BY emoji) x), '{}') AS counts,
            coalesce((SELECT json_agg(emoji) FROM reactions r WHERE r.activity_id = a.id AND r.user_id = $1), '[]') AS mine
       FROM activities a
       JOIN users u ON u.id = a.user_id AND u.status = 'active'
       LEFT JOIN books b ON b.id = a.book_id
       LEFT JOIN user_books ub ON ub.user_id = a.user_id AND ub.book_id = a.book_id
       LEFT JOIN challenges c ON c.id = a.challenge_id
      WHERE ((a.type = 'reviewed' AND ub.review_status = 'published')
          OR (a.type = 'finished' AND ub.status = 'read')
          OR (a.type = 'started' AND ub.status IN ('currently_reading', 'read'))
          OR (a.type = 'want' AND ub.status = 'want_to_read')
          OR (a.type = 'challenge_completed'))
        AND ($2::int IS NULL OR a.user_id = $2)
        AND ($3::int IS NULL OR a.book_id = $3)
        AND ($4::text IS NULL OR a.type = $4)
      ORDER BY a.created_at DESC
      LIMIT $5`,
    [viewerId, opts.userId ?? null, opts.bookId ?? null, opts.type ?? null, opts.limit ?? 30],
  );
}
