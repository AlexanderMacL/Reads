import Link from "next/link";
import { adminBase, requireAdmin } from "@/lib/auth";
import { query, queryOne } from "@/lib/db";
import { getSettings } from "@/lib/settings";

export default async function AdminHome() {
  await requireAdmin();
  const base = adminBase();
  const [counts, settings, log] = await Promise.all([
    queryOne<{ pending_users: number; students: number; pending_reviews: number; books: number; reads: number; challenges: number }>(
      `SELECT (SELECT count(*) FROM users WHERE status = 'pending')::int AS pending_users,
              (SELECT count(*) FROM users WHERE status = 'active' AND role = 'student')::int AS students,
              (SELECT count(*) FROM user_books WHERE review_status = 'pending')::int AS pending_reviews,
              (SELECT count(*) FROM books)::int AS books,
              (SELECT count(*) FROM user_books WHERE status = 'read')::int AS reads,
              (SELECT count(*) FROM challenges WHERE kind = 'assigned' AND ends_on >= current_date)::int AS challenges`,
    ),
    getSettings(),
    query<{ action: string; username: string | null; at: string }>(
      `SELECT a.action, u.username, to_char(a.created_at, 'DD Mon HH24:MI') AS at
         FROM audit_log a LEFT JOIN users u ON u.id = a.admin_id ORDER BY a.created_at DESC LIMIT 15`,
    ),
  ]);
  const c = counts!;
  const tiles = [
    { n: c.pending_users, label: "accounts waiting for approval", href: `${base}/users?status=pending`, alert: c.pending_users > 0 },
    { n: c.pending_reviews, label: "reviews waiting to be checked", href: `${base}/moderation`, alert: c.pending_reviews > 0 },
    { n: c.students, label: "active students", href: `${base}/users` },
    { n: c.reads, label: "books finished", href: `${base}/users` },
    { n: c.books, label: "books in the catalogue", href: `${base}/books` },
    { n: c.challenges, label: "running challenges", href: `${base}/challenges` },
  ];
  return (
    <div className="space-y-5">
      <h1 className="h1">Dashboard</h1>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className={`card transition hover:border-brand ${t.alert ? "border-warn bg-warn-soft" : ""}`}>
            <p className="text-3xl font-extrabold">{t.n}</p>
            <p className="muted">{t.label}</p>
          </Link>
        ))}
      </div>
      <div className="card space-y-1">
        <h2 className="h2">Sign-up details for students</h2>
        <p>
          Join code: <span className="font-mono text-lg font-bold">{settings.join_code}</span>{" "}
          {!settings.signup_enabled && <span className="chip bg-danger-soft text-danger">sign-ups closed</span>}
        </p>
        <p className="muted">
          Students sign up at <span className="font-mono">/signup</span>.{" "}
          {settings.require_approval ? "You approve each new account on the Users page." : "New accounts are active immediately."}
        </p>
      </div>
      <div className="card space-y-2">
        <h2 className="h2">Recent admin activity</h2>
        {log.length === 0 ? (
          <p className="muted">Nothing yet.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {log.map((l, i) => (
              <li key={i}>
                <span className="text-ink-soft">{l.at}</span> · <span className="font-semibold">@{l.username ?? "deleted"}</span> · {l.action}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
