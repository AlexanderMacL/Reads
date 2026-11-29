import type { ChallengeProgress } from "@/lib/challenges";

type Level = { name: string; icon: string; number: number; progress: number; next: { min: number; name: string } | null };

export function LevelCard({ level, points, streak }: { level: Level; points: number; streak: number }) {
  return (
    <div className="card space-y-3 bg-gradient-to-br from-brand-soft to-surface">
      <div className="flex items-center gap-3">
        <div className="text-4xl" aria-hidden>{level.icon}</div>
        <div>
          <p className="text-xs font-bold uppercase tracking-wide text-ink-soft">Level {level.number}</p>
          <p className="text-xl font-extrabold">{level.name}</p>
        </div>
        <div className="ml-auto text-right">
          <p className="text-2xl font-extrabold text-brand">{points}</p>
          <p className="text-xs font-semibold text-ink-soft">points</p>
        </div>
      </div>
      <ProgressBar value={level.progress} />
      <p className="muted">
        {level.next ? `${level.next.min - points} points to ${level.next.name}` : "You’ve reached the top level!"}
        {streak > 0 && <span className="ml-2 font-semibold text-brand">🔥 {streak}-month streak</span>}
      </p>
    </div>
  );
}

export function ProgressBar({ value, tone = "brand" }: { value: number; tone?: "brand" | "accent" }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="h-3 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className={`h-full rounded-full ${tone === "brand" ? "bg-brand" : "bg-accent"} transition-all`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function ChallengeCard({ c, compact = false }: { c: ChallengeProgress; compact?: boolean }) {
  const pct = Math.round((Math.min(c.progress, c.goal) / c.goal) * 100);
  const done = !!c.completed_at || c.progress >= c.goal;
  const ended = c.ends_on < new Date().toISOString().slice(0, 10);
  return (
    <div className={compact ? "space-y-1.5" : "card space-y-2"}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-bold leading-tight">
            {done ? "✅ " : ""}
            {c.title}
          </p>
          {!compact && c.description && <p className="muted">{c.description}</p>}
          <p className="text-xs text-ink-soft">
            {c.kind === "assigned" ? "From your teacher · " : ""}
            {c.genre ? `${c.genre} books · ` : ""}
            {fmt(c.starts_on)} – {fmt(c.ends_on)}
            {ended && !done ? " · ended" : ""}
          </p>
        </div>
        <p className="shrink-0 text-sm font-extrabold">
          {Math.min(c.progress, c.goal)}/{c.goal}
        </p>
      </div>
      <ProgressBar value={pct} tone={done ? "accent" : "brand"} />
    </div>
  );
}

function fmt(d: string) {
  return new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}
