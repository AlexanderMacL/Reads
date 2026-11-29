import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { getChallengeMembers } from "@/lib/challenges";
import { deleteChallenge } from "../actions";
import { ChallengeForm } from "../forms";
import { SubmitButton } from "@/components/ui";
import { ProgressBar } from "@/components/game";

export default async function AdminChallenges() {
  await requireAdmin();
  const [students, genres, challenges] = await Promise.all([
    query<{ id: number; username: string; display_name: string; class_name: string | null; status: string; role: string; last_login: string | null }>(
      `SELECT id, username, display_name, class_name, status, role, NULL AS last_login FROM users
        WHERE status = 'active' AND role = 'student' ORDER BY class_name NULLS LAST, display_name`,
    ),
    query<{ genre: string }>("SELECT DISTINCT genre FROM books WHERE genre IS NOT NULL ORDER BY genre"),
    query<{ id: number; title: string; goal: number; genre: string | null; starts_on: string; ends_on: string; ended: boolean }>(
      `SELECT id, title, goal, genre, to_char(starts_on, 'DD Mon YYYY') AS starts_on, to_char(ends_on, 'DD Mon YYYY') AS ends_on,
              ends_on < current_date AS ended
         FROM challenges WHERE kind = 'assigned' ORDER BY ends_on < current_date, ends_on LIMIT 50`,
    ),
  ]);
  const members = await Promise.all(challenges.map((c) => getChallengeMembers(c.id)));

  return (
    <div className="space-y-6">
      <h1 className="h1">Challenges</h1>
      <div className="card space-y-3">
        <h2 className="h2">Set a challenge for a group</h2>
        <p className="muted">Pick whole classes or individual readers. You can also add more readers later from the Users page.</p>
        <ChallengeForm students={students} genres={genres.map((g) => g.genre)} />
      </div>
      {challenges.map((c, i) => {
        const m = members[i];
        const done = m.filter((x) => x.progress >= x.goal).length;
        return (
          <details key={c.id} className="card" open={!c.ended && i < 3}>
            <summary className="cursor-pointer list-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold">{c.title} {c.ended && <span className="chip">ended</span>}</p>
                  <p className="muted">
                    {c.goal} {c.genre ? `${c.genre} ` : ""}books · {c.starts_on} – {c.ends_on} · {done}/{m.length} completed
                  </p>
                </div>
                <form action={deleteChallenge}>
                  <input type="hidden" name="challenge_id" value={c.id} />
                  <SubmitButton className="btn-ghost py-1 text-sm text-danger" confirm="Delete this challenge for everyone?">Delete</SubmitButton>
                </form>
              </div>
            </summary>
            <ul className="mt-3 space-y-2">
              {m.map((x) => (
                <li key={x.user_id} className="grid grid-cols-[1fr_2fr_auto] items-center gap-3 text-sm">
                  <span className="truncate font-semibold">
                    {x.display_name} {x.class_name && <span className="text-ink-soft">({x.class_name})</span>}
                  </span>
                  <ProgressBar value={(Math.min(x.progress, x.goal) / x.goal) * 100} tone={x.progress >= x.goal ? "accent" : "brand"} />
                  <span className="font-bold">{Math.min(x.progress, x.goal)}/{x.goal}</span>
                </li>
              ))}
            </ul>
          </details>
        );
      })}
    </div>
  );
}
