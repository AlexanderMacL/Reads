import "server-only";

/** Returns a valid ISBN-13 (converting ISBN-10 if needed), or null. */
export function toIsbn13(input: string): string | null {
  const s = input.replace(/[\s-]/g, "").toUpperCase();
  if (/^\d{9}[\dX]$/.test(s)) {
    let sum = 0;
    for (let i = 0; i < 10; i++) sum += (s[i] === "X" ? 10 : Number(s[i])) * (10 - i);
    if (sum % 11 !== 0) return null;
    const core = "978" + s.slice(0, 9);
    return core + check13(core);
  }
  if (/^97[89]\d{10}$/.test(s) && check13(s.slice(0, 12)) === s[12]) return s;
  return null;
}

function check13(first12: string): string {
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(first12[i]) * (i % 2 ? 3 : 1);
  return String((10 - (sum % 10)) % 10);
}

export type LookupResult = { title: string; author: string; pages: number | null; cover_url: string | null };

/** Looks a book up on Open Library (free, no key). Returns null when not found or unreachable. */
export async function lookupIsbn(isbn13: string): Promise<LookupResult | null> {
  try {
    const res = await fetch(
      `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn13}&format=json&jscmd=data`,
      { headers: { "User-Agent": "ReadsSchoolApp/1.0" }, signal: AbortSignal.timeout(8000), cache: "no-store" },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, {
      title?: string;
      subtitle?: string;
      authors?: { name: string }[];
      number_of_pages?: number;
      cover?: { medium?: string };
    }>;
    const book = data[`ISBN:${isbn13}`];
    if (!book?.title) return null;
    return {
      title: book.title.slice(0, 200),
      author: (book.authors ?? []).map((a) => a.name).join(", ").slice(0, 200) || "Unknown",
      pages: typeof book.number_of_pages === "number" && book.number_of_pages > 0 ? Math.min(book.number_of_pages, 5000) : null,
      cover_url: book.cover?.medium?.startsWith("https://covers.openlibrary.org/")
        ? book.cover.medium
        : `https://covers.openlibrary.org/b/isbn/${isbn13}-M.jpg`,
    };
  } catch {
    return null;
  }
}

/** Rough title similarity, used to spot seed ISBNs that point at a different book. */
export function similarTitles(a: string, b: string): boolean {
  const words = (s: string) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2));
  const A = words(a);
  const B = words(b);
  if (A.size === 0 || B.size === 0) return a.toLowerCase().includes(b.toLowerCase()) || b.toLowerCase().includes(a.toLowerCase());
  let shared = 0;
  A.forEach((w) => B.has(w) && shared++);
  return shared / Math.min(A.size, B.size) >= 0.5;
}
