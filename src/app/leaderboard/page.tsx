import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getLeaderboard, levelFor } from "@/lib/gamification";
import { getSettings } from "@/lib/settings";

export const metadata = { title: "Leaderboard" };

export default async function LeaderboardPage({ searchParams }: PageProps<"/leaderboard">) {
  const user = await requireUser();
  const settings = await getSettings();
  if (!settings.leaderboard_enabled) {
    return (
      <div className="card mx-auto max-w-md text-center">
        <p className="text-4xl" aria-hidden>🏆</p>
        <p className="muted mt-2">The leaderboard is switched off right now.</p>
      </div>
    );
  }
  const sp = await searchParams;
  const mineOnly = sp.scope === "class" && !!user.class_name;
  const rows = await getLeaderboard(mineOnly ? user.class_name : null, 25);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1 className="h1">🏆 Leaderboard</h1>
      {user.class_name && (
        <div className="flex gap-2">
          <Link href="/leaderboard" className={mineOnly ? "btn-ghost" : "btn"}>Whole school</Link>
          <Link href="/leaderboard?scope=class" className={mineOnly ? "btn" : "btn-ghost"}>Class {user.class_name}</Link>
        </div>
      )}
      <ol className="card divide-y divide-line p-0 sm:p-0">
        {rows.length === 0 && <li className="p-4 muted">No readers yet.</li>}
        {rows.map((r, i) => {
          const lvl = levelFor(r.points);
          return (
            <li key={r.user_id} className={`flex items-center gap-3 px-4 py-3 ${r.user_id === user.id ? "bg-brand-soft" : ""}`}>
              <span className="w-8 text-center text-lg font-extrabold">{["🥇", "🥈", "🥉"][i] ?? i + 1}</span>
              <span className="text-2xl" aria-hidden>{lvl.icon}</span>
              <div className="min-w-0 flex-1">
                <Link href={`/u/${r.username}`} className="font-bold hover:underline">{r.display_name}</Link>
                <p className="text-xs text-ink-soft">
                  {lvl.name} · {r.books_read} book{r.books_read === 1 ? "" : "s"} read
                </p>
              </div>
              <span className="font-extrabold text-brand">{r.points}</span>
            </li>
          );
        })}
      </ol>
      <p className="muted">
        Points: 10 per book read, 5 per published review, 2 per rating, 3 per genre explored, 25 per completed challenge.
      </p>
    </div>
  );
}
