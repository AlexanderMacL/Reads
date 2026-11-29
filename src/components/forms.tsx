"use client";

import { useActionState, useState } from "react";
import { changePassword, login, signup } from "@/app/actions/auth";
import { createShelf, saveDetails, saveReview, setYearlyGoal } from "@/app/actions/reading";
import { FormMessage, SubmitButton } from "./ui";

export function LoginForm() {
  const [state, action] = useActionState(login, null);
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="username">Username</label>
        <input className="input" id="username" name="username" autoComplete="username" autoCapitalize="none" required maxLength={20} />
      </div>
      <div>
        <label className="label" htmlFor="password">Password</label>
        <input className="input" id="password" name="password" type="password" autoComplete="current-password" required maxLength={100} />
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn w-full" pendingText="Logging in…">Log in</SubmitButton>
    </form>
  );
}

export function SignupForm() {
  const [state, action] = useActionState(signup, null);
  if (state?.ok) return <FormMessage state={state} />;
  return (
    <form action={action} className="space-y-4">
      <div>
        <label className="label" htmlFor="join_code">School join code</label>
        <input className="input uppercase" id="join_code" name="join_code" required maxLength={20} autoCapitalize="characters" />
        <p className="muted mt-1">Your teacher will give you this.</p>
      </div>
      <div>
        <label className="label" htmlFor="display_name">Display name</label>
        <input className="input" id="display_name" name="display_name" required maxLength={40} placeholder="e.g. Sam T" />
        <p className="muted mt-1">Use your first name and the first letter of your last name. Never your full name.</p>
      </div>
      <div>
        <label className="label" htmlFor="username">Username</label>
        <input className="input" id="username" name="username" required maxLength={20} autoCapitalize="none" autoComplete="username" placeholder="e.g. bookworm_sam" />
        <p className="muted mt-1">3–20 letters, numbers or _.</p>
      </div>
      <div>
        <label className="label" htmlFor="class_name">Class (optional)</label>
        <input className="input" id="class_name" name="class_name" maxLength={40} placeholder="e.g. 5B" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" required minLength={8} maxLength={100} autoComplete="new-password" />
        </div>
        <div>
          <label className="label" htmlFor="confirm">Type it again</label>
          <input className="input" id="confirm" name="confirm" type="password" required minLength={8} maxLength={100} autoComplete="new-password" />
        </div>
      </div>
      <FormMessage state={state} />
      <SubmitButton className="btn w-full" pendingText="Creating…">Create my account</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePassword, null);
  return (
    <form action={action} className="space-y-3">
      <input className="input" name="current" type="password" placeholder="Current password" required autoComplete="current-password" />
      <input className="input" name="next" type="password" placeholder="New password (8+ characters)" required minLength={8} autoComplete="new-password" />
      <input className="input" name="confirm" type="password" placeholder="New password again" required minLength={8} autoComplete="new-password" />
      <FormMessage state={state} />
      <SubmitButton>Change password</SubmitButton>
    </form>
  );
}

export function DetailsForm({
  bookId,
  status,
  rating,
  startedOn,
  finishedOn,
}: {
  bookId: number;
  status: string;
  rating: number | null;
  startedOn: string | null;
  finishedOn: string | null;
}) {
  const [state, action] = useActionState(saveDetails, null);
  const [stars, setStars] = useState(rating ?? 0);
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="book_id" value={bookId} />
      <input type="hidden" name="rating" value={stars || ""} />
      <div>
        <span className="label">My rating</span>
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating out of 5">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} star${n > 1 ? "s" : ""}`}
              onClick={() => setStars(stars === n ? 0 : n)}
              className={`text-3xl leading-none transition hover:scale-110 ${n <= stars ? "text-star" : "text-line"}`}
            >
              ★
            </button>
          ))}
          {stars > 0 && <span className="muted ml-2">{stars}/5</span>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor={`start-${bookId}`}>Started</label>
          <input className="input" id={`start-${bookId}`} type="date" name="started_on" defaultValue={startedOn ?? ""} max={today} min="2000-01-01" />
        </div>
        <div>
          <label className="label" htmlFor={`end-${bookId}`}>Finished</label>
          <input
            className="input"
            id={`end-${bookId}`}
            type="date"
            name="finished_on"
            defaultValue={finishedOn ?? ""}
            max={today}
            min="2000-01-01"
            disabled={status !== "read"}
          />
        </div>
      </div>
      {status !== "read" && <p className="muted">Move the book to “Read” to add a finish date.</p>}
      <FormMessage state={state} />
      <SubmitButton>Save</SubmitButton>
    </form>
  );
}

export function ReviewForm({ bookId, existing }: { bookId: number; existing: string | null }) {
  const [state, action] = useActionState(saveReview, null);
  const [text, setText] = useState(existing ?? "");
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="book_id" value={bookId} />
      <label className="label" htmlFor={`review-${bookId}`}>My short review</label>
      <textarea
        id={`review-${bookId}`}
        name="review"
        className="input min-h-24"
        maxLength={500}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="What did you think? Who would you recommend it to?"
      />
      <div className="flex items-center justify-between gap-2">
        <p className="muted">Be kind, and don’t share personal details. {text.length}/500</p>
        <SubmitButton pendingText="Checking…">Post review</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function NewShelfForm() {
  const [state, action] = useActionState(createShelf, null);
  return (
    <form action={action} className="space-y-2">
      <div className="flex flex-col gap-2 sm:flex-row">
        <input className="input" name="name" placeholder="Shelf name, e.g. Funny books" required maxLength={30} />
        <select className="input sm:w-40" name="kind" defaultValue="genre" aria-label="Shelf type">
          <option value="genre">Genre</option>
          <option value="mood">Mood</option>
          <option value="format">Format</option>
          <option value="other">Other</option>
        </select>
        <SubmitButton className="btn shrink-0">Add shelf</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export function GoalForm({ current }: { current: number | null }) {
  const [state, action] = useActionState(setYearlyGoal, null);
  return (
    <form action={action} className="space-y-2">
      <div className="flex items-end gap-2">
        <div className="flex-1">
          <label className="label" htmlFor="goal">Books I want to read this year</label>
          <input className="input" id="goal" name="goal" type="number" min={1} max={365} defaultValue={current ?? 12} required />
        </div>
        <SubmitButton className="btn shrink-0">{current ? "Update goal" : "Set goal"}</SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
