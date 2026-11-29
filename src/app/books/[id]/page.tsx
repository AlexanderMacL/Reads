import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { getFeed } from "@/lib/feed";
import { deleteReview, setShelf, toggleShelfBook } from "@/app/actions/reading";
import { BookCover, SubmitButton } from "@/components/ui";
import { DetailsForm, ReviewForm } from "@/components/forms";
import { FeedList } from "@/components/FeedList";
import { Stars } from "@/components/Stars";

const SHELVES = [
  { value: "want_to_read", label: "Want to read", icon: "🔖" },
  { value: "currently_reading", label: "Currently reading", icon: "📖" },
  { value: "read", label: "Read", icon: "✅" },
] as const;

export default async function BookPage({ params }: PageProps<"/books/[id]">) {
  const user = await requireUser();
  const bookId = Number((await params).id);
  if (!Number.isInteger(bookId) || bookId < 1 || bookId > 2_147_483_647) notFound();

  const book = await queryOne<{ id: number; title: string; author: string; isbn13: string | null; genre: string | null; age_range: string | null; cover_url: string | null; avg: number | null; ratings: number }>(
    `SELECT b.*, round(avg(ub.rating), 1)::float AS avg, count(ub.rating)::int AS ratings
       FROM books b LEFT JOIN user_books ub ON ub.book_id = b.id WHERE b.id = $1 GROUP BY b.id`,
    [bookId],
  );
  if (!book) notFound();

  const [mine, shelves, reviews, readers] = await Promise.all([
    queryOne<{ status: string; rating: number | null; started_on: string | null; finished_on: string | null; review: string | null; review_status: string }>(
      `SELECT status, rating, to_char(started_on, 'YYYY-MM-DD') AS started_on, to_char(finished_on, 'YYYY-MM-DD') AS finished_on,
              review, review_status FROM user_books WHERE user_id = $1 AND book_id = $2`,
      [user.id, bookId],
    ),
    query<{ id: number; name: string; kind: string; has: boolean }>(
      `SELECT s.id, s.name, s.kind, EXISTS (SELECT 1 FROM shelf_books sb WHERE sb.shelf_id = s.id AND sb.book_id = $2) AS has
         FROM shelves s WHERE s.user_id = $1 ORDER BY s.kind, lower(s.name)`,
      [user.id, bookId],
    ),
    getFeed(user.id, { bookId, type: "reviewed", limit: 50 }),
    query<{ username: string; display_name: string }>(
      `SELECT u.username, u.display_name FROM user_books ub JOIN users u ON u.id = ub.user_id AND u.status = 'active'
        WHERE ub.book_id = $1 AND ub.status = 'currently_reading' ORDER BY ub.updated_at DESC LIMIT 12`,
      [bookId],
    ),
  ]);

  return (
    <div className="space-y-6">
      <div className="card flex flex-col gap-5 sm:flex-row">
        <BookCover src={book.cover_url} title={book.title} size="lg" />
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <h1 className="h1">{book.title}</h1>
            <p className="text-lg text-ink-soft">by {book.author}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {book.genre && <Link href={`/books?genre=${encodeURIComponent(book.genre)}`} className="chip">{book.genre}</Link>}
            {book.age_range && <span className="chip">Ages {book.age_range}</span>}
            {book.isbn13 && <span className="chip">ISBN {book.isbn13}</span>}
            {book.avg && (
              <span className="text-sm text-ink-soft">
                <Stars value={Math.round(book.avg)} size="text-sm" /> {book.avg} ({book.ratings})
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {SHELVES.map((s) => (
              <form key={s.value} action={setShelf}>
                <input type="hidden" name="book_id" value={book.id} />
                <input type="hidden" name="status" value={s.value} />
                <SubmitButton className={mine?.status === s.value ? "btn" : "btn-ghost"} pendingText="…">
                  {s.icon} {s.label}
                </SubmitButton>
              </form>
            ))}
            {mine && (
              <form action={setShelf}>
                <input type="hidden" name="book_id" value={book.id} />
                <input type="hidden" name="status" value="remove" />
                <SubmitButton className="btn-ghost text-ink-soft" confirm="Remove this book from your shelves? Your rating and review will be deleted.">
                  Remove
                </SubmitButton>
              </form>
            )}
          </div>
          {readers.length > 0 && (
            <p className="muted">
              📖 Reading now:{" "}
              {readers.map((r, i) => (
                <span key={r.username}>
                  {i > 0 && ", "}
                  <Link href={`/u/${r.username}`} className="link">{r.display_name}</Link>
                </span>
              ))}
            </p>
          )}
        </div>
      </div>

      {mine && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="card">
            <h2 className="h2 mb-3">My reading</h2>
            <DetailsForm bookId={book.id} status={mine.status} rating={mine.rating} startedOn={mine.started_on} finishedOn={mine.finished_on} />
          </div>
          <div className="card space-y-3">
            <h2 className="h2">My review</h2>
            {mine.review_status === "pending" && (
              <p className="rounded-xl bg-warn-soft px-3 py-2 text-sm font-semibold text-warn">⏳ Waiting for a teacher to check it.</p>
            )}
            {mine.review_status === "rejected" && (
              <p className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
                A teacher didn’t publish this review. You can edit it and try again.
              </p>
            )}
            {mine.review_status === "published" && (
              <p className="rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">✅ Published</p>
            )}
            {mine.status === "want_to_read" ? (
              <p className="muted">Start reading this book to write a review.</p>
            ) : (
              <ReviewForm bookId={book.id} existing={mine.review} />
            )}
            {mine.review && (
              <form action={deleteReview}>
                <input type="hidden" name="book_id" value={book.id} />
                <SubmitButton className="text-sm font-semibold text-danger hover:underline" confirm="Delete your review?">
                  Delete review
                </SubmitButton>
              </form>
            )}
          </div>
          <div className="card space-y-3 md:col-span-2">
            <div className="flex items-center justify-between">
              <h2 className="h2">My bookshelves</h2>
              <Link href="/shelves" className="link text-sm">Manage shelves</Link>
            </div>
            {shelves.length === 0 ? (
              <p className="muted">Make your own shelves (like “Funny” or “Graphic novels”) on the <Link href="/shelves" className="link">shelves page</Link>.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {shelves.map((s) => (
                  <form key={s.id} action={toggleShelfBook}>
                    <input type="hidden" name="shelf_id" value={s.id} />
                    <input type="hidden" name="book_id" value={book.id} />
                    <SubmitButton className={s.has ? "btn" : "btn-ghost"} pendingText="…">
                      {s.has ? "✓ " : "+ "}
                      {s.name}
                    </SubmitButton>
                  </form>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="h2">Reviews from readers</h2>
        <FeedList items={reviews} empty="No reviews yet. Read it and be the first!" />
      </section>
    </div>
  );
}
