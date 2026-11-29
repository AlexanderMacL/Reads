import "server-only";
import { query } from "./db";

export type ChallengeProgress = {
  id: number;
  title: string;
  description: string | null;
  goal: number;
  starts_on: string;
  ends_on: string;
  genre: string | null;
  kind: "personal" | "assigned";
  completed_at: string | null;
  progress: number;
};

const PROGRESS_SQL = `
  SELECT c.id, c.title, c.description, c.goal, to_char(c.starts_on, 'YYYY-MM-DD') AS starts_on,
         to_char(c.ends_on, 'YYYY-MM-DD') AS ends_on, c.genre, c.kind, cm.completed_at, cm.user_id,
         (SELECT count(*)::int FROM user_books ub JOIN books b ON b.id = ub.book_id
           WHERE ub.user_id = cm.user_id AND ub.status = 'read'
             AND coalesce(ub.finished_on, ub.updated_at::date) BETWEEN c.starts_on AND c.ends_on
             AND (c.genre IS NULL OR b.genre = c.genre)) AS progress
    FROM challenge_members cm JOIN challenges c ON c.id = cm.challenge_id
`;

export async function getUserChallenges(userId: number): Promise<ChallengeProgress[]> {
  return query<ChallengeProgress>(
    `${PROGRESS_SQL} WHERE cm.user_id = $1 ORDER BY (c.ends_on < current_date), c.kind DESC, c.ends_on`,
    [userId],
  );
}

export async function getChallengeMembers(challengeId: number) {
  return query<ChallengeProgress & { user_id: number; display_name: string; username: string; class_name: string | null }>(
    `SELECT p.*, u.display_name, u.username, u.class_name FROM (${PROGRESS_SQL} WHERE cm.challenge_id = $1) p
       JOIN users u ON u.id = p.user_id ORDER BY p.progress DESC, u.display_name`,
    [challengeId],
  );
}

/** Marks newly completed challenges and posts a feed item for each. Call after a reader's books change. */
export async function syncChallenges(userId: number) {
  const list = await getUserChallenges(userId);
  for (const c of list) {
    if (!c.completed_at && c.progress >= c.goal) {
      await query("UPDATE challenge_members SET completed_at = now() WHERE challenge_id = $1 AND user_id = $2", [c.id, userId]);
      await query(
        `INSERT INTO activities (user_id, type, challenge_id) VALUES ($1, 'challenge_completed', $2)
         ON CONFLICT (user_id, challenge_id, type) WHERE challenge_id IS NOT NULL DO NOTHING`,
        [userId, c.id],
      );
    } else if (c.completed_at && c.progress < c.goal) {
      // A book was removed; the challenge is no longer complete.
      await query("UPDATE challenge_members SET completed_at = NULL WHERE challenge_id = $1 AND user_id = $2", [c.id, userId]);
      await query("DELETE FROM activities WHERE user_id = $1 AND challenge_id = $2 AND type = 'challenge_completed'", [userId, c.id]);
    }
  }
}
