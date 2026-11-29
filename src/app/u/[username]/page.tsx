import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { getFeed } from "@/lib/feed";
import { getProfileGame } from "@/lib/gamification";
import { FeedList } from "@/components/FeedList";
import { BookCover } from "@/components/ui";
import { LevelCard } from "@/components/game";

export default async function ProfilePage({ params }: PageProps<"/u/[username]">) {
  const viewer = await requireUser();
  const username = (await params).username.toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) notFound();

  const person = await queryOne<{ id: number; username: string; display_name: string; class_name: string | null; joined: string }>(
    `SELECT id, username, display_name, class_name, to_char(created_at, 'Mon YYYY') AS joined
       FROM users WHERE username = $1 AND status = 'active'`,
    [username],
  );
  if (!person) notFound();
  const isMe = person.id === viewer.id;

  const [game, shelves, feed] = await Promise.all([
    getProfileGame(person.id),
    query<{ status: string; id: number; title: string; cover_url: string | null }>(
      `SELECT ub.status, b.id, b.title, b.cover_url FROM user_books ub JOIN books b ON b.id = ub.book_id
        WHERE ub.user_id = $1 ORDER BY ub.updated_at DESC`,
      [person.id],
    ),
    getFeed(viewer.id, { userId: person.id, limit: 20 }),
  ]);

  const groups = [
    { key: "currently_reading", label: "📖 Currently reading" },
    { key: "read", label: "✅ Read" },
    { key: "want_to_read", label: "🔖 Want to read" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="h1">{person.display_name}</h1>
          <p className="muted">
            @{person.username}
            {person.class_name ? ` · Class ${person.class_name}` : ""} · Joined {person.joined}
          </p>
        </div>
        {isMe && <Link href="/account" className="btn-ghost">Account settings</Link>}
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
        <LevelCard level={game.level} points={game.stats.points} streak={game.stats.streak} />
        <div className="card grid grid-cols-3 gap-2 text-center">
          {[
            [game.stats.books_read, "books read"],
            [game.stats.books_this_year, "this year"],
            [game.stats.reviews, "reviews"],
            [game.stats.ratings, "ratings"],
            [game.stats.genres, "genres"],
            [game.stats.challenges_done, "challenges"],
          ].map(([n, label]) => (
            <div key={label as string}>
              <p className="text-2xl font-extrabold">{n}</p>
              <p className="text-xs font-semibold text-ink-soft">{label}</p>
            </div>
          ))}
        </div>
      </div>

      <section className="card space-y-3">
        <h2 className="h2">Badges</h2>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
          {game.badges.map((b) => (
            <li
              key={b.id}
              title={b.description}
              className={`rounded-xl border p-2 text-center ${b.earned ? "border-brand/40 bg-brand-soft" : "border-line opacity-40 grayscale"}`}
            >
              <div className="text-3xl" aria-hidden>{b.icon}</div>
              <p className="text-xs font-bold">{b.name}</p>
              <p className="text-[10px] leading-tight text-ink-soft">{b.description}</p>
            </li>
          ))}
        </ul>
      </section>

      {groups.map((g) => {
        const books = shelves.filter((s) => s.status === g.key);
        if (books.length === 0) return null;
        return (
          <section key={g.key} className="space-y-2">
            <h2 className="h2">
              {g.label} <span className="text-ink-soft">({books.length})</span>
            </h2>
            <ul className="flex gap-3 overflow-x-auto pb-2">
              {books.slice(0, 24).map((b) => (
                <li key={b.id} className="w-20 shrink-0">
                  <Link href={`/books/${b.id}`} className="block space-y-1">
                    <BookCover src={b.cover_url} title={b.title} />
                    <p className="line-clamp-2 text-xs font-semibold">{b.title}</p>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        );
      })}

      <section className="space-y-3">
        <h2 className="h2">Recent activity</h2>
        <FeedList items={feed} empty="No activity yet." />
      </section>
    </div>
  );
}
