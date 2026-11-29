import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { adminBase, getCurrentUser } from "@/lib/auth";
import { logout } from "@/app/actions/auth";

export const metadata: Metadata = {
  title: { default: "Reads", template: "%s · Reads" },
  description: "Our school's reading club: track books, set challenges and celebrate reading together.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#e2622b",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const user = await getCurrentUser();
  return (
    <html lang="en">
      <body className="min-h-dvh">
        <header className="sticky top-0 z-20 border-b border-line bg-surface/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-2.5">
            <Link href="/" className="flex shrink-0 items-center gap-2 text-xl font-extrabold text-brand">
              <span aria-hidden>📚</span> Reads
            </Link>
            {user ? (
              <nav className="-mx-1 flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto text-sm font-semibold">
                <NavLink href="/">Home</NavLink>
                <NavLink href="/books">Books</NavLink>
                <NavLink href="/shelves">My shelves</NavLink>
                <NavLink href="/challenges">Challenges</NavLink>
                <NavLink href="/leaderboard">Leaderboard</NavLink>
                <NavLink href={`/u/${user.username}`}>Me</NavLink>
                {user.role === "admin" && <NavLink href={adminBase()}>Admin</NavLink>}
                <form action={logout} className="ml-auto">
                  <button className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-ink-soft hover:bg-surface-2">
                    Log out
                  </button>
                </form>
              </nav>
            ) : (
              <nav className="ml-auto flex items-center gap-2 text-sm">
                <Link href="/login" className="btn-ghost">Log in</Link>
                <Link href="/signup" className="btn">Join</Link>
              </nav>
            )}
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-ink hover:bg-surface-2">
      {children}
    </Link>
  );
}
