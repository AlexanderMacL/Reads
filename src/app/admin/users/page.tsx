import Link from "next/link";
import { adminBase, requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { setRole } from "../actions";
import { CreateUsersForm, UserTable } from "../forms";
import { SubmitButton } from "@/components/ui";

export default async function AdminUsers({ searchParams }: PageProps<"/admin/users">) {
  const admin = await requireAdmin();
  const base = adminBase();
  const sp = await searchParams;
  const status = typeof sp.status === "string" && ["pending", "active", "disabled"].includes(sp.status) ? sp.status : "";
  const cls = typeof sp.class === "string" ? sp.class.slice(0, 40) : "";

  const [users, challenges, classes] = await Promise.all([
    query<{ id: number; username: string; display_name: string; class_name: string | null; status: string; role: string; last_login: string | null }>(
      `SELECT id, username, display_name, class_name, status, role, to_char(last_login_at, 'DD Mon YYYY') AS last_login
         FROM users WHERE ($1 = '' OR status = $1) AND ($2 = '' OR class_name = $2)
        ORDER BY (status = 'pending') DESC, class_name NULLS LAST, display_name LIMIT 1000`,
      [status, cls],
    ),
    query<{ id: number; title: string }>(
      "SELECT id, title FROM challenges WHERE kind = 'assigned' AND ends_on >= current_date ORDER BY ends_on",
    ),
    query<{ class_name: string }>("SELECT DISTINCT class_name FROM users WHERE class_name IS NOT NULL ORDER BY class_name"),
  ]);
  const admins = users.filter((u) => u.role === "admin");

  const filter = (label: string, s: string, c: string) => {
    const params = new URLSearchParams();
    if (s) params.set("status", s);
    if (c) params.set("class", c);
    const active = s === status && c === cls;
    return (
      <Link key={label} href={`${base}/users${params.size ? `?${params}` : ""}`} className={active ? "btn py-1" : "btn-ghost py-1"}>
        {label}
      </Link>
    );
  };

  return (
    <div className="space-y-6">
      <h1 className="h1">Users</h1>
      <div className="flex flex-wrap gap-2 text-sm">
        {filter("Everyone", "", "")}
        {filter("⏳ Pending", "pending", "")}
        {filter("Active", "active", "")}
        {filter("Disabled", "disabled", "")}
        {classes.map((c) => filter(`Class ${c.class_name}`, "", c.class_name))}
      </div>
      <UserTable users={users} challenges={challenges} selfId={admin.id} />

      <div className="card space-y-3">
        <h2 className="h2">Create accounts in bulk</h2>
        <p className="muted">Accounts made here are active straight away. Hand each child their username and password.</p>
        <CreateUsersForm />
      </div>

      <div className="card space-y-3">
        <h2 className="h2">Teacher (admin) accounts</h2>
        <ul className="space-y-2">
          {admins.map((a) => (
            <li key={a.id} className="flex items-center justify-between gap-2">
              <span>
                <span className="font-semibold">{a.display_name}</span> @{a.username}
                {a.id === admin.id && <span className="chip ml-2">you</span>}
              </span>
              {a.id !== admin.id && (
                <form action={setRole}>
                  <input type="hidden" name="user_id" value={a.id} />
                  <input type="hidden" name="role" value="student" />
                  <SubmitButton className="btn-ghost py-1 text-sm" confirm={`Remove admin rights from @${a.username}?`}>Remove admin</SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
        <form action={setRole} className="flex flex-col gap-2 sm:flex-row">
          <select className="input" name="user_id" defaultValue="" required aria-label="Account to promote">
            <option value="" disabled>Make another account an admin…</option>
            {users
              .filter((u) => u.role === "student" && u.status === "active")
              .map((u) => (
                <option key={u.id} value={u.id}>{u.display_name} (@{u.username})</option>
              ))}
          </select>
          <input type="hidden" name="role" value="admin" />
          <SubmitButton className="btn-ghost shrink-0" confirm="Give this account full admin access?">Make admin</SubmitButton>
        </form>
        <p className="muted">Only give admin rights to staff accounts. Admins can see the word list and manage every account.</p>
      </div>
    </div>
  );
}
