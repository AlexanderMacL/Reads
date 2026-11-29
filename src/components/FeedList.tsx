import Link from "next/link";
import type { FeedItem } from "@/lib/feed";
import { BookCover } from "./ui";
import { Stars } from "./Stars";
import { ReactionBar } from "./ReactionBar";

const VERB: Record<FeedItem["type"], string> = {
  want: "wants to read",
  started: "started reading",
  finished: "finished",
  reviewed: "reviewed",
  challenge_completed: "completed a challenge:",
};

function timeAgo(iso: string) {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} day${d === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function FeedList({ items, empty }: { items: FeedItem[]; empty?: string }) {
  if (items.length === 0) return <p className="muted">{empty ?? "Nothing here yet."}</p>;
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li key={item.id} className="card flex gap-3">
          {item.book_id ? (
            <Link href={`/books/${item.book_id}`} className="shrink-0">
              <BookCover src={item.cover_url} title={item.title ?? ""} size="sm" />
            </Link>
          ) : (
            <div className="flex h-16 w-11 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-2xl" aria-hidden>
              🎯
            </div>
          )}
          <div className="min-w-0 flex-1 space-y-2">
            <p className="leading-snug">
              <Link href={`/u/${item.username}`} className="font-bold hover:underline">
                {item.display_name}
              </Link>{" "}
              <span className="text-ink-soft">{VERB[item.type]}</span>{" "}
              {item.book_id ? (
                <Link href={`/books/${item.book_id}`} className="font-semibold hover:underline">
                  {item.title}
                </Link>
              ) : (
                <span className="font-semibold">{item.challenge_title}</span>
              )}
              <span className="ml-2 whitespace-nowrap text-xs text-ink-soft">{timeAgo(item.created_at)}</span>
            </p>
            {item.rating ? <Stars value={item.rating} size="text-sm" /> : null}
            {item.review && (
              <blockquote className="whitespace-pre-line break-words rounded-xl bg-surface-2 px-3 py-2 text-sm">
                {item.review}
              </blockquote>
            )}
            <ReactionBar activityId={item.id} counts={item.counts} mine={item.mine} />
          </div>
        </li>
      ))}
    </ul>
  );
}
