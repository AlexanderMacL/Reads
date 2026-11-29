import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { getFeed } from "@/lib/feed";
import { getProfileGame } from "@/lib/gamification";
import { getUserChallenges } from "@/lib/challenges";
import { FeedList } from "@/components/FeedList";
import { BookCover } from "@/components/ui";
import { ChallengeCard, LevelCard } from "@/components/game";

export default async function Home() {
  const user = await getCurrentUser();
  if (!user) return <Landing />;

  const [game, challenges, reading, feed] = await Promise.all([
    getProfileGame(user.id),
    getUserChallenges(user.id),
    query<{ id: number; title: string; author: string; cover_url: string | null }>(
      `SELECT b.id, b.title, b.author, b.cover_url FROM user_books ub JOIN books b ON b.id = ub.book_id
        WHERE ub.user_id = $1 AND ub.status = 'currently_reading' ORDER BY ub.updated_at DESC LIMIT 6`,
      [user.id],
    ),
    getFeed(user.id, { limit: 30 }),
  ]);
  const active = challenges.filter((c) => c.ends_on >= new Date().toISOString().slice(0, 10));

  return (
    <div className="space-y-5">
    <h1 className="h1">Hi {user.display_name}! 👋</h1>
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <section className="order-2 space-y-4 lg:order-1">
        <div className="card space-y-3">
          <h2 className="h2">📖 Currently reading</h2>
          {reading.length === 0 ? (
            <p className="muted">
              Nothing yet. <Link href="/books" className="link">Find a book</Link> and mark it “Currently reading”.
            </p>
          ) : (
            <ul className="flex gap-3 overflow-x-auto pb-1">
              {reading.map((b) => (
                <li key={b.id} className="w-20 shrink-0">
                  <Link href={`/books/${b.id}`} className="block space-y-1">
                    <BookCover src={b.cover_url} title={b.title} />
                    <p className="line-clamp-2 text-xs font-semibold">{b.title}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        <h2 className="h2 pt-2">What everyone’s reading</h2>
        <FeedList items={feed} empty="No reading activity yet. Be the first!" />
      </section>
      <aside className="order-1 space-y-4 lg:order-2">
        <LevelCard level={game.level} points={game.stats.points} streak={game.stats.streak} />
        <div className="card space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="h2">🎯 My challenges</h2>
            <Link href="/challenges" className="link text-sm">All</Link>
          </div>
          {active.length === 0 ? (
            <p className="muted">
              No challenges yet. <Link href="/challenges" className="link">Set a reading goal</Link>!
            </p>
          ) : (
            active.slice(0, 3).map((c) => <ChallengeCard key={c.id} c={c} compact />)
          )}
        </div>
        <div className="card">
          <h2 className="h2 mb-2">🏅 Badges</h2>
          <div className="flex flex-wrap gap-2">
            {game.badges.filter((b) => b.earned).length === 0 && <p className="muted">Finish a book to earn your first badge!</p>}
            {game.badges
              .filter((b) => b.earned)
              .map((b) => (
                <span key={b.id} title={`${b.name}: ${b.description}`} className="text-2xl">
                  {b.icon}
                </span>
              ))}
          </div>
        </div>
      </aside>
    </div>
    </div>
  );
}

function Landing() {
  return (
    <div className="mx-auto max-w-2xl space-y-8 py-8 text-center">
      <div className="space-y-3">
        <div className="text-6xl" aria-hidden>📚✨</div>
        <h1 className="text-4xl font-extrabold tracking-tight sm:text-5xl">Our school reading club</h1>
        <p className="text-lg text-ink-soft">
          Track the books you read, fill your bookshelves, take on reading challenges and cheer on your friends.
        </p>
      </div>
      <div className="flex justify-center gap-3">
        <Link href="/signup" className="btn px-6 py-3 text-base">Create an account</Link>
        <Link href="/login" className="btn-ghost px-6 py-3 text-base">Log in</Link>
      </div>
      <div className="grid gap-3 text-left sm:grid-cols-3">
        {[
          ["🗂️", "Bookshelves", "Sort books into Want to Read, Currently Reading, Read, or your own shelves."],
          ["🎯", "Challenges", "Set a yearly goal, earn badges and level up as you read."],
          ["🎉", "Cheer friends", "See what classmates are reading and react with emojis."],
        ].map(([icon, title, text]) => (
          <div key={title} className="card">
            <div className="text-3xl" aria-hidden>{icon}</div>
            <h2 className="h2 mt-1">{title}</h2>
            <p className="muted">{text}</p>
          </div>
        ))}
      </div>
      <p className="muted">You’ll need a join code from your teacher to sign up.</p>
    </div>
  );
}
