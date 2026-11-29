import { requireUser } from "@/lib/auth";
import { getUserChallenges } from "@/lib/challenges";
import { ChallengeCard } from "@/components/game";
import { GoalForm } from "@/components/forms";

export const metadata = { title: "Challenges" };

export default async function ChallengesPage() {
  const user = await requireUser();
  const challenges = await getUserChallenges(user.id);
  const year = new Date().getUTCFullYear();
  const goal = challenges.find((c) => c.kind === "personal" && c.starts_on === `${year}-01-01`);
  const today = new Date().toISOString().slice(0, 10);
  const current = challenges.filter((c) => c !== goal && c.ends_on >= today);
  const past = challenges.filter((c) => c !== goal && c.ends_on < today);

  return (
    <div className="space-y-6">
      <h1 className="h1">Reading challenges</h1>
      <div className="card space-y-4">
        <h2 className="h2">🎯 My {year} goal</h2>
        {goal && <ChallengeCard c={goal} compact />}
        <GoalForm current={goal?.goal ?? null} />
        <p className="muted">Books count when you move them to your “Read” shelf. Completing a challenge earns 25 points!</p>
      </div>
      <section className="space-y-3">
        <h2 className="h2">From your teacher</h2>
        {current.length === 0 ? <p className="muted">No challenges right now.</p> : current.map((c) => <ChallengeCard key={c.id} c={c} />)}
      </section>
      {past.length > 0 && (
        <section className="space-y-3">
          <h2 className="h2">Past challenges</h2>
          {past.map((c) => <ChallengeCard key={c.id} c={c} />)}
        </section>
      )}
    </div>
  );
}
