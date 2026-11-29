import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { BookCover } from "@/components/ui";

export const metadata = { title: "Books" };

const STATUS_LABEL: Record<string, string> = {
  want_to_read: "Want to read",
  currently_reading: "Reading",
  read: "Read ✓",
};

export default async function BooksPage({ searchParams }: PageProps<"/books">) {
  const user = await requireUser();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const genre = typeof sp.genre === "string" ? sp.genre.slice(0, 40) : "";
  const isbn = q.replace(/[\s-]/g, "");

  const [books, genres] = await Promise.all([
    query<{ id: number; title: string; author: string; genre: string | null; age_range: string | null; cover_url: string | null; avg: number | null; readers: number; status: string | null }>(
      `SELECT b.id, b.title, b.author, b.genre, b.age_range, b.cover_url,
              round(avg(ub.rating), 1)::float AS avg, count(ub.id)::int AS readers, mine.status
         FROM books b
         LEFT JOIN user_books ub ON ub.book_id = b.id
         LEFT JOIN user_books mine ON mine.book_id = b.id AND mine.user_id = $1
        WHERE ($2 = '' OR b.title ILIKE '%' || $2 || '%' OR b.author ILIKE '%' || $2 || '%' OR b.isbn13 = $3)
          AND ($4 = '' OR b.genre = $4)
        GROUP BY b.id, mine.status
        ORDER BY b.title
        LIMIT 200`,
      [user.id, q.replace(/[%_\\]/g, "\\$&"), isbn, genre],
    ),
    query<{ genre: string }>("SELECT DISTINCT genre FROM books WHERE genre IS NOT NULL ORDER BY genre"),
  ]);

  return (
    <div className="space-y-5">
      <h1 className="h1">Books</h1>
      <form className="flex flex-col gap-2 sm:flex-row" role="search">
        <input className="input" name="q" defaultValue={q} placeholder="Search by title, author or ISBN" maxLength={100} />
        <select className="input sm:w-52" name="genre" defaultValue={genre} aria-label="Genre">
          <option value="">All genres</option>
          {genres.map((g) => (
            <option key={g.genre} value={g.genre}>{g.genre}</option>
          ))}
        </select>
        <button className="btn shrink-0">Search</button>
      </form>
      {books.length === 0 ? (
        <p className="muted">No books found. Ask your teacher to add the book you’re looking for!</p>
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {books.map((b) => (
            <li key={b.id}>
              <Link href={`/books/${b.id}`} className="card flex h-full gap-3 transition hover:border-brand">
                <BookCover src={b.cover_url} title={b.title} />
                <div className="min-w-0 space-y-1">
                  <p className="font-bold leading-tight">{b.title}</p>
                  <p className="muted">{b.author}</p>
                  <div className="flex flex-wrap gap-1">
                    {b.genre && <span className="chip">{b.genre}</span>}
                    {b.age_range && <span className="chip">Ages {b.age_range}</span>}
                    {b.status && <span className="chip bg-accent-soft text-accent">{STATUS_LABEL[b.status]}</span>}
                  </div>
                  <p className="text-xs text-ink-soft">
                    {b.avg ? `★ ${b.avg} · ` : ""}
                    {b.readers} reader{b.readers === 1 ? "" : "s"}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
