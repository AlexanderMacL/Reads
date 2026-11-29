"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import {
  addBook,
  bulkUsers,
  createChallenge,
  createUsers,
  importBooks,
  lookupBook,
  resetPassword,
  saveSettings,
  saveWordList,
  testScreening,
  verifyBooks,
  type AdminState,
} from "./actions";
import { FormMessage, SubmitButton } from "@/components/ui";

function ResultTable({ state }: { state: AdminState }) {
  if (!state?.rows || state.rows.length < 2) return null;
  const [head, ...body] = state.rows;
  return (
    <div className="max-h-96 overflow-auto rounded-xl border border-line">
      <table className="table">
        <thead>
          <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {body.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className={j === r.length - 1 ? "font-mono" : ""}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------- Users ----------

type Student = { id: number; username: string; display_name: string; class_name: string | null; status: string; role: string; last_login: string | null };

export function UserTable({
  users,
  challenges,
  selfId,
}: {
  users: Student[];
  challenges: { id: number; title: string }[];
  selfId: number;
}) {
  const [state, action] = useActionState(bulkUsers, null);
  const formRef = useRef<HTMLFormElement>(null);
  const setAll = (pred: (u: Student) => boolean) => {
    formRef.current?.querySelectorAll<HTMLInputElement>("input[name=ids]").forEach((cb) => {
      const u = users.find((x) => String(x.id) === cb.value);
      cb.checked = !!u && pred(u);
    });
  };
  const classes = [...new Set(users.map((u) => u.class_name).filter(Boolean))] as string[];

  return (
    <form ref={formRef} action={action} className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold">Select:</span>
        <button type="button" className="btn-ghost py-1" onClick={() => setAll(() => true)}>All</button>
        <button type="button" className="btn-ghost py-1" onClick={() => setAll(() => false)}>None</button>
        <button type="button" className="btn-ghost py-1" onClick={() => setAll((u) => u.status === "pending")}>Pending</button>
        {classes.map((c) => (
          <button key={c} type="button" className="btn-ghost py-1" onClick={() => setAll((u) => u.class_name === c)}>
            Class {c}
          </button>
        ))}
      </div>
      <div className="overflow-x-auto rounded-xl border border-line">
        <table className="table">
          <thead>
            <tr>
              <th className="w-8"></th>
              <th>Name</th>
              <th>Username</th>
              <th>Class</th>
              <th>Status</th>
              <th>Last login</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.id} className={u.status === "pending" ? "bg-warn-soft/50" : ""}>
                <td>
                  {u.id !== selfId && <input type="checkbox" name="ids" value={u.id} aria-label={`Select ${u.username}`} className="size-4" />}
                </td>
                <td className="font-semibold">
                  {u.display_name}
                  {u.role === "admin" && <span className="chip ml-1">admin</span>}
                </td>
                <td>@{u.username}</td>
                <td>{u.class_name ?? "–"}</td>
                <td>
                  <span className={`chip ${u.status === "active" ? "bg-accent-soft text-accent" : u.status === "pending" ? "bg-warn-soft text-warn" : "bg-danger-soft text-danger"}`}>
                    {u.status}
                  </span>
                </td>
                <td className="whitespace-nowrap text-ink-soft">{u.last_login ?? "never"}</td>
                <td>{u.role === "student" && <ResetPassword userId={u.id} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card space-y-3 bg-surface-2">
        <p className="font-semibold">With the ticked accounts:</p>
        {/* Pressing Enter submits the first button; make that a disabled no-op so Enter never runs a bulk action. */}
        <button type="submit" disabled hidden aria-hidden tabIndex={-1} />
        <div className="flex flex-wrap gap-2">
          <button name="op" value="approve" className="btn">✅ Approve / enable</button>
          <button name="op" value="disable" className="btn-ghost">🚫 Disable</button>
          <button
            name="op"
            value="delete"
            className="btn-danger"
            onClick={(e) => !confirm("Permanently delete the ticked accounts and all their reading data?") && e.preventDefault()}
          >
            Delete
          </button>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input className="input sm:w-48" name="class_name" placeholder="Class, e.g. 5B" maxLength={40} />
          <button name="op" value="class" className="btn-ghost shrink-0">Set class</button>
        </div>
        {challenges.length > 0 && (
          <div className="flex flex-col gap-2 sm:flex-row">
            <select className="input" name="challenge_id" defaultValue="" aria-label="Challenge">
              <option value="" disabled>Choose a challenge…</option>
              {challenges.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
            <button name="op" value="assign" className="btn-ghost shrink-0">🎯 Assign challenge</button>
          </div>
        )}
        <FormMessage state={state} />
      </div>
    </form>
  );
}

function ResetPassword({ userId }: { userId: number }) {
  const [state, action] = useActionState(resetPassword, null);
  return (
    <div className="space-y-1">
      <button
        formAction={action}
        name="user_id"
        value={userId}
        className="whitespace-nowrap text-xs font-semibold text-brand hover:underline"
        onClick={(e) => !confirm("Reset this student's password? They'll be logged out everywhere.") && e.preventDefault()}
      >
        Reset password
      </button>
      {state?.ok && <p className="whitespace-nowrap font-mono text-xs font-bold text-accent">{state.ok}</p>}
      {state?.error && <p className="text-xs text-danger">{state.error}</p>}
    </div>
  );
}

export function CreateUsersForm() {
  const [state, action] = useActionState(createUsers, null);
  return (
    <form action={action} className="space-y-3">
      <textarea
        name="csv"
        className="input min-h-32 font-mono text-sm"
        placeholder={"sam_t, Sam T, 5B\njo_k, Jo K, 5B\nalex99, Alex P, 6A, their-own-password"}
        required
      />
      <p className="muted">One account per line: <code>username, display name, class</code>. Add a 4th column to set a password; otherwise one is generated.</p>
      <SubmitButton pendingText="Creating…">Create accounts</SubmitButton>
      <FormMessage state={state} />
      <ResultTable state={state} />
    </form>
  );
}

// ---------- Challenges ----------

export function ChallengeForm({ students, genres }: { students: Student[]; genres: string[] }) {
  const [state, action] = useActionState(createChallenge, null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const classes = [...new Set(students.map((s) => s.class_name ?? "No class"))].sort();
  const year = new Date().getFullYear();
  const toggleMany = (list: Student[], on: boolean) =>
    setPicked((p) => {
      const n = new Set(p);
      list.forEach((s) => (on ? n.add(s.id) : n.delete(s.id)));
      return n;
    });

  return (
    <form action={action} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label className="label" htmlFor="c-title">Title</label>
          <input className="input" id="c-title" name="title" required maxLength={80} placeholder="e.g. Spring Term Reading Race" />
        </div>
        <div className="sm:col-span-2">
          <label className="label" htmlFor="c-desc">Description (optional)</label>
          <input className="input" id="c-desc" name="description" maxLength={300} placeholder="Read 5 books before Easter!" />
        </div>
        <div>
          <label className="label" htmlFor="c-goal">Number of books</label>
          <input className="input" id="c-goal" name="goal" type="number" min={1} max={1000} defaultValue={5} required />
        </div>
        <div>
          <label className="label" htmlFor="c-genre">Only count this genre (optional)</label>
          <select className="input" id="c-genre" name="genre" defaultValue="">
            <option value="">Any genre</option>
            {genres.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="c-start">Starts</label>
          <input className="input" id="c-start" name="starts_on" type="date" required defaultValue={new Date().toISOString().slice(0, 10)} />
        </div>
        <div>
          <label className="label" htmlFor="c-end">Ends</label>
          <input className="input" id="c-end" name="ends_on" type="date" required defaultValue={`${year}-12-31`} />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="label mb-0">Assign to ({picked.size} selected)</span>
          <button type="button" className="btn-ghost py-1 text-xs" onClick={() => toggleMany(students, true)}>Everyone</button>
          <button type="button" className="btn-ghost py-1 text-xs" onClick={() => setPicked(new Set())}>Clear</button>
        </div>
        <div className="max-h-80 space-y-3 overflow-auto rounded-xl border border-line p-3">
          {classes.map((cls) => {
            const list = students.filter((s) => (s.class_name ?? "No class") === cls);
            return (
              <div key={cls}>
                <div className="mb-1 flex items-center gap-2">
                  <p className="text-sm font-bold">{cls}</p>
                  <button type="button" className="text-xs font-semibold text-brand hover:underline" onClick={() => toggleMany(list, true)}>
                    select class
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {list.map((s) => (
                    <label key={s.id} className={`chip cursor-pointer ${picked.has(s.id) ? "bg-brand text-brand-ink" : ""}`}>
                      <input
                        type="checkbox"
                        name="ids"
                        value={s.id}
                        className="sr-only"
                        checked={picked.has(s.id)}
                        onChange={(e) => toggleMany([s], e.target.checked)}
                      />
                      {s.display_name}
                    </label>
                  ))}
                </div>
              </div>
            );
          })}
          {students.length === 0 && <p className="muted">No active students yet.</p>}
        </div>
      </div>
      <SubmitButton pendingText="Creating…">Create & assign challenge</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

// ---------- Books ----------

export function AddBookForm({ genres }: { genres: string[] }) {
  const [state, action] = useActionState(addBook, null);
  const [looking, startLookup] = useTransition();
  const [lookupMsg, setLookupMsg] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const set = (name: string, value: string) => {
    const el = formRef.current?.elements.namedItem(name) as HTMLInputElement | null;
    if (el) el.value = value;
  };

  return (
    <form ref={formRef} action={action} className="space-y-3">
      <div className="flex gap-2">
        <input className="input" name="isbn" placeholder="ISBN (10 or 13 digits)" maxLength={20} />
        <button
          type="button"
          className="btn-ghost shrink-0"
          disabled={looking}
          onClick={() =>
            startLookup(async () => {
              const isbn = (formRef.current?.elements.namedItem("isbn") as HTMLInputElement).value;
              const r = await lookupBook(isbn);
              if ("error" in r) setLookupMsg(r.error ?? null);
              else {
                set("isbn", r.isbn13);
                set("title", r.title);
                set("author", r.author);
                if (r.pages) set("pages", String(r.pages));
                setLookupMsg("Found it! Check the details, add a genre, then save.");
              }
            })
          }
        >
          {looking ? "Looking…" : "🔎 Look up"}
        </button>
      </div>
      {lookupMsg && <p className="muted">{lookupMsg}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <input className="input sm:col-span-2" name="title" placeholder="Title" required maxLength={200} />
        <input className="input sm:col-span-2" name="author" placeholder="Author" required maxLength={200} />
        <input className="input" name="genre" placeholder="Genre" list="genre-list" maxLength={40} />
        <datalist id="genre-list">{genres.map((g) => <option key={g} value={g} />)}</datalist>
        <div className="flex gap-2">
          <input className="input" name="age_range" placeholder="Ages, e.g. 8-12" maxLength={20} />
          <input className="input" name="pages" type="number" placeholder="Pages" min={1} max={5000} />
        </div>
      </div>
      <SubmitButton>Add book</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function ImportBooksForm() {
  const [state, action] = useActionState(importBooks, null);
  return (
    <form action={action} className="space-y-3">
      <textarea name="csv" className="input min-h-28 font-mono text-sm" required placeholder={"9780142410370, Matilda, Roald Dahl, Humour, 7-12\n9780064400558,,,Animal Stories"} />
      <p className="muted">One book per line: <code>ISBN, title, author, genre, age range</code>. Leave title/author blank to fetch them from Open Library.</p>
      <SubmitButton pendingText="Importing…">Import books</SubmitButton>
      <FormMessage state={state} />
      <ResultTable state={state} />
    </form>
  );
}

export function VerifyBooksForm() {
  const [state, action] = useActionState(verifyBooks, null);
  return (
    <form action={action} className="space-y-3">
      <p className="muted">Checks ISBNs against Open Library 20 at a time, fills in page counts, and flags any ISBN that points at a different book.</p>
      <SubmitButton pendingText="Checking…">Check next 20 books</SubmitButton>
      <FormMessage state={state} />
      <ResultTable state={state} />
    </form>
  );
}

// ---------- Settings ----------

type SettingsProps = {
  join_code: string;
  signup_enabled: boolean;
  require_approval: boolean;
  moderation_mode: string;
  llm_enabled: boolean;
  llm_criteria: string;
  leaderboard_enabled: boolean;
};

export function SettingsForm({ s, hasApiKey }: { s: SettingsProps; hasApiKey: boolean }) {
  const [state, action] = useActionState(saveSettings, null);
  const Toggle = ({ name, label, hint, checked }: { name: string; label: string; hint?: string; checked: boolean }) => (
    <label className="flex items-start gap-3">
      <input type="checkbox" name={name} defaultChecked={checked} className="mt-1 size-4" />
      <span>
        <span className="font-semibold">{label}</span>
        {hint && <span className="muted block">{hint}</span>}
      </span>
    </label>
  );
  return (
    <form action={action} className="space-y-5">
      <section className="space-y-3">
        <h3 className="font-bold">Accounts</h3>
        <Toggle name="signup_enabled" label="Allow sign-ups" hint="Children can create accounts on the public sign-up page with the join code." checked={s.signup_enabled} />
        <Toggle name="require_approval" label="New sign-ups need approval" hint="Recommended. New accounts can’t log in until you approve them on the Users page." checked={s.require_approval} />
        <div>
          <label className="label" htmlFor="join_code">School join code</label>
          <input className="input max-w-xs font-mono uppercase" id="join_code" name="join_code" defaultValue={s.join_code} required maxLength={20} />
          <p className="muted mt-1">Share this with your class. Change it to stop old codes working.</p>
        </div>
      </section>
      <section className="space-y-3">
        <h3 className="font-bold">Review screening</h3>
        <div className="space-y-2">
          <label className="flex items-start gap-3">
            <input type="radio" name="moderation_mode" value="auto" defaultChecked={s.moderation_mode === "auto"} className="mt-1" />
            <span><span className="font-semibold">Automatic</span><span className="muted block">Reviews that pass every check are published straight away; anything flagged waits for you.</span></span>
          </label>
          <label className="flex items-start gap-3">
            <input type="radio" name="moderation_mode" value="manual" defaultChecked={s.moderation_mode === "manual"} className="mt-1" />
            <span><span className="font-semibold">Approve everything</span><span className="muted block">Every review waits for a teacher, even if it passes the checks.</span></span>
          </label>
        </div>
        <Toggle
          name="llm_enabled"
          label="Also check reviews with Claude AI"
          hint={hasApiKey ? "Each review is sent to Anthropic's API using the criteria below (small cost per review)." : "Needs ANTHROPIC_API_KEY to be set in Vercel. Until then this setting does nothing."}
          checked={s.llm_enabled}
        />
        <div>
          <label className="label" htmlFor="llm_criteria">AI screening criteria</label>
          <textarea className="input min-h-48 text-sm" id="llm_criteria" name="llm_criteria" defaultValue={s.llm_criteria} maxLength={4000} />
        </div>
      </section>
      <section className="space-y-3">
        <h3 className="font-bold">Games</h3>
        <Toggle name="leaderboard_enabled" label="Show the leaderboard" checked={s.leaderboard_enabled} />
      </section>
      <SubmitButton>Save settings</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function WordListForm({ words }: { words: string }) {
  const [state, action] = useActionState(saveWordList, null);
  const [show, setShow] = useState(false);
  if (!show)
    return (
      <button type="button" className="btn-ghost" onClick={() => setShow(true)}>
        Show & edit the word list
      </button>
    );
  return (
    <form action={action} className="space-y-3">
      <textarea name="words" className="input min-h-64 font-mono text-sm" defaultValue={words} spellCheck={false} />
      <p className="muted">One word or phrase per line. Matching ignores capitals, accents, repeated letters, spaced-out letters and number swaps (like “sh1t”).</p>
      <SubmitButton>Save word list</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function TestScreeningForm() {
  const [state, action] = useActionState(testScreening, null);
  return (
    <form action={action} className="space-y-3">
      <textarea name="text" className="input min-h-20" maxLength={500} placeholder="Type a pretend review to see how it would be screened" />
      <SubmitButton pendingText="Testing…">Test</SubmitButton>
      <FormMessage state={state} />
      <ResultTable state={state} />
    </form>
  );
}
