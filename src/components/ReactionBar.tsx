"use client";

import { useOptimistic, useTransition } from "react";
import { toggleReaction } from "@/app/actions/reading";

const EMOJI = { thumbs: "👍", heart: "❤️", laugh: "😂", wow: "😮", party: "🎉", books: "📚" } as const;
const LABELS = { thumbs: "Nice", heart: "Love it", laugh: "Funny", wow: "Wow", party: "Hooray", books: "Want to read" };
type Key = keyof typeof EMOJI;
type State = { counts: Partial<Record<Key, number>>; mine: Key[] };

export function ReactionBar({ activityId, counts, mine }: { activityId: number } & State) {
  const [, startTransition] = useTransition();
  const [state, toggle] = useOptimistic<State, Key>({ counts, mine }, (s, key) => {
    const has = s.mine.includes(key);
    return {
      mine: has ? s.mine.filter((k) => k !== key) : [...s.mine, key],
      counts: { ...s.counts, [key]: Math.max(0, (s.counts[key] ?? 0) + (has ? -1 : 1)) },
    };
  });

  return (
    <div className="flex flex-wrap gap-1.5" aria-label="Reactions">
      {(Object.keys(EMOJI) as Key[]).map((key) => {
        const active = state.mine.includes(key);
        const n = state.counts[key] ?? 0;
        return (
          <button
            key={key}
            type="button"
            title={LABELS[key]}
            aria-label={`${LABELS[key]} (${n})`}
            aria-pressed={active}
            onClick={() =>
              startTransition(async () => {
                toggle(key);
                await toggleReaction(activityId, key);
              })
            }
            className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-sm transition active:scale-95 ${
              active ? "border-brand bg-brand-soft" : "border-line bg-surface hover:bg-surface-2"
            }`}
          >
            <span aria-hidden>{EMOJI[key]}</span>
            {n > 0 && <span className="text-xs font-bold text-ink-soft">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}
