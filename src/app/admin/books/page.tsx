import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { deleteBook, updateBook } from "../actions";
import { AddBookForm, ImportBooksForm, VerifyBooksForm } from "../forms";
import { SubmitButton } from "@/components/ui";

export default async function AdminBooks({ searchParams }: PageProps<"/admin/books">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 100) : "";
  const [books, genres] = await Promise.all([
    query<{ id: number; isbn13: string | null; title: string; author: string; genre: string | null; age_range: string | null; verified: boolean; readers: number }>(
      `SELECT b.id, b.isbn13, b.title, b.author, b.genre, b.age_range, b.verified, count(ub.id)::int AS readers
         FROM books b LEFT JOIN user_books ub ON ub.book_id = b.id
        WHERE ($1 = '' OR b.title ILIKE '%' || $1 || '%' OR b.author ILIKE '%' || $1 || '%' OR b.isbn13 = $1)
        GROUP BY b.id ORDER BY b.title LIMIT 500`,
      [q.replace(/[%_\\]/g, "\\$&")],
    ),
    query<{ genre: string }>("SELECT DISTINCT genre FROM books WHERE genre IS NOT NULL ORDER BY genre"),
  ]);
  const genreList = genres.map((g) => g.genre);

  return (
    <div className="space-y-6">
      <h1 className="h1">Books</h1>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card space-y-3">
          <h2 className="h2">Add a book</h2>
          <AddBookForm genres={genreList} />
        </div>
        <div className="card space-y-3">
          <h2 className="h2">Import many books</h2>
          <ImportBooksForm />
        </div>
      </div>
      <div className="card space-y-3">
        <h2 className="h2">Check ISBNs against Open Library</h2>
        <VerifyBooksForm />
      </div>

      <div className="card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="h2">Catalogue ({books.length})</h2>
          <form className="flex gap-2">
            <input className="input" name="q" defaultValue={q} placeholder="Search" maxLength={100} />
            <button className="btn-ghost">Search</button>
          </form>
        </div>
        <ul className="divide-y divide-line">
          {books.map((b) => (
            <li key={b.id} className="py-2">
              <details>
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2">
                  <span className="font-semibold">{b.title}</span>
                  <span className="text-ink-soft">· {b.author}</span>
                  {b.genre && <span className="chip">{b.genre}</span>}
                  <span className="chip">{b.isbn13 ?? "no ISBN"}</span>
                  {b.isbn13 && (b.verified ? <span className="chip bg-accent-soft text-accent">verified</span> : <span className="chip bg-warn-soft text-warn">unchecked</span>)}
                  <span className="text-xs text-ink-soft">{b.readers} readers</span>
                </summary>
                <form action={updateBook} className="mt-3 grid gap-2 sm:grid-cols-6">
                  <input type="hidden" name="book_id" value={b.id} />
                  <input className="input sm:col-span-3" name="title" defaultValue={b.title} required maxLength={200} aria-label="Title" />
                  <input className="input sm:col-span-3" name="author" defaultValue={b.author} required maxLength={200} aria-label="Author" />
                  <input className="input sm:col-span-2" name="isbn" defaultValue={b.isbn13 ?? ""} maxLength={20} placeholder="ISBN" aria-label="ISBN" />
                  <input className="input sm:col-span-2" name="genre" defaultValue={b.genre ?? ""} maxLength={40} placeholder="Genre" list="genres-all" aria-label="Genre" />
                  <input className="input" name="age_range" defaultValue={b.age_range ?? ""} maxLength={20} placeholder="Ages" aria-label="Ages" />
                  <SubmitButton className="btn">Save</SubmitButton>
                </form>
                <form action={deleteBook} className="mt-2">
                  <input type="hidden" name="book_id" value={b.id} />
                  <SubmitButton className="text-sm font-semibold text-danger hover:underline" confirm={`Delete “${b.title}”? It will be removed from every reader’s shelves.`}>
                    Delete book
                  </SubmitButton>
                </form>
              </details>
            </li>
          ))}
        </ul>
        <datalist id="genres-all">{genreList.map((g) => <option key={g} value={g} />)}</datalist>
      </div>
    </div>
  );
}
