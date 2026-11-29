import Link from "next/link";
import { adminBase, requireAdmin } from "@/lib/auth";

export const metadata = { title: "Admin", robots: { index: false, follow: false } };

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  await requireAdmin(); // each page and action checks again; this just stops the shell rendering for non-admins
  const base = adminBase();
  const links = [
    ["", "Dashboard"],
    ["/users", "Users"],
    ["/moderation", "Reviews"],
    ["/challenges", "Challenges"],
    ["/books", "Books"],
    ["/settings", "Settings"],
  ];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-ink p-2 text-bg">
        <span className="px-2 text-sm font-extrabold uppercase tracking-wide">🔒 Admin</span>
        {links.map(([href, label]) => (
          <Link key={href} href={`${base}${href}`} className="rounded-lg px-3 py-1.5 text-sm font-semibold hover:bg-white/15">
            {label}
          </Link>
        ))}
      </div>
      {children}
    </div>
  );
}
