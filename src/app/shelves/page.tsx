import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { query } from "@/lib/db";
import { deleteShelf } from "@/app/actions/reading";
import { BookCover, SubmitButton } from "@/components/ui";
import { NewShelfForm } from "@/components/forms";
import { Stars } from "@/components/Stars";

export const metadata = { title: "My shelves" };

type Book = { id: number; title: string; author: string; cover_url: string | null; rating: number | null; status: string };

const DEFAULTS = [
  { key: "want_to_read", label: "Want to read", icon: "🔖" },
  { key: "currently_reading", label: "Currently reading", icon: "📖" },
  { key: "read", label: "Read", icon: "✅" },
];
const KIND_ICON: Record<string, string> = { genre: "🏷️", mood: "😊", format: "📦", other: "🗂️" };

export default async function ShelvesPage({ searchParams }: PageProps<"/shelves">) {
  const user = await requireUser();
  const sp = await searchParams;
  const selected = typeof sp.shelf === "string" ? sp.shelf : "currently_reading";

  const [mine, shelves] = await Promise.all([
    query<Book>(
      `SELECT b.id, b.title, b.author, b.cover_url, ub.rating, ub.status FROM user_books ub JOIN books b ON b.id = ub.book_id
        WHERE ub.user_id = $1 ORDER BY ub.updated_at DESC`,
      [user.id],
    ),
    query<{ id: number; name: string; kind: string; n: number }>(
      `SELECT s.id, s.name, s.kind, count(sb.book_id)::int AS n FROM shelves s LEFT JOIN shelf_books sb ON sb.shelf_id = s.id
        WHERE s.user_id = $1 GROUP BY s.id ORDER BY s.kind, lower(s.name)`,
      [user.id],
    ),
  ]);

  const custom = shelves.find((s) => String(s.id) === selected);
  const books: Book[] = custom
    ? await query<Book>(
        `SELECT b.id, b.title, b.author, b.cover_url, ub.rating, coalesce(ub.status, '') AS status
           FROM shelf_books sb JOIN books b ON b.id = sb.book_id
           LEFT JOIN user_books ub ON ub.book_id = b.id AND ub.user_id = $2
          WHERE sb.shelf_id = $1 ORDER BY sb.added_at DESC`,
        [custom.id, user.id],
      )
    : mine.filter((b) => b.status === selected);
  const title = custom ? custom.name : DEFAULTS.find((d) => d.key === selected)?.label ?? "Shelf";

  const tab = (key: string, label: string, n: number) => (
    <Link
      key={key}
      href={`/shelves?shelf=${key}`}
      className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-semibold ${
        selected === key ? "bg-brand text-brand-ink" : "hover:bg-surface-2"
      }`}
    >
      <span className="truncate">{label}</span>
      <span className="text-xs opacity-80">{n}</span>
    </Link>
  );

  return (
    <div className="space-y-5">
      <h1 className="h1">My bookshelves</h1>
      <div className="grid gap-5 md:grid-cols-[240px_1fr]">
        <aside className="card h-fit space-y-1">
          {DEFAULTS.map((d) => tab(d.key, `${d.icon} ${d.label}`, mine.filter((b) => b.status === d.key).length))}
          {shelves.length > 0 && <hr className="my-2 border-line" />}
          {shelves.map((s) => tab(String(s.id), `${KIND_ICON[s.kind]} ${s.name}`, s.n))}
        </aside>
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="h2">{title}</h2>
            {custom && (
              <form action={deleteShelf}>
                <input type="hidden" name="shelf_id" value={custom.id} />
                <SubmitButton className="btn-ghost text-danger" confirm={`Delete the shelf “${custom.name}”? The books stay on your other shelves.`}>
                  Delete shelf
                </SubmitButton>
              </form>
            )}
          </div>
          {books.length === 0 ? (
            <p className="muted">
              No books here yet. <Link href="/books" className="link">Browse books</Link>
              {custom ? " and add them to this shelf from the book’s page." : "."}
            </p>
          ) : (
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {books.map((b) => (
                <li key={b.id}>
                  <Link href={`/books/${b.id}`} className="block space-y-1">
                    <BookCover src={b.cover_url} title={b.title} />
                    <p className="line-clamp-2 text-xs font-semibold">{b.title}</p>
                    <Stars value={b.rating} size="text-xs" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="card space-y-2">
            <h3 className="font-bold">Make a new shelf</h3>
            <p className="muted">Organise books by genre (Fantasy), mood (Made me laugh) or format (Audiobooks).</p>
            <NewShelfForm />
          </div>
        </section>
      </div>
    </div>
  );
}
