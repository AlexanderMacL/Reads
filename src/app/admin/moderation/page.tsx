import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { query } from "@/lib/db";
import { moderateReview } from "../actions";
import { SubmitButton } from "@/components/ui";
import { Stars } from "@/components/Stars";

type Row = {
  id: number;
  review: string;
  review_status: string;
  review_flag_reason: string | null;
  rating: number | null;
  at: string;
  username: string;
  display_name: string;
  class_name: string | null;
  book_id: number;
  title: string;
};

const SQL = `
  SELECT ub.id, ub.review, ub.review_status, ub.review_flag_reason, ub.rating,
         to_char(ub.review_updated_at, 'DD Mon HH24:MI') AS at, u.username, u.display_name, u.class_name, b.id AS book_id, b.title
    FROM user_books ub JOIN users u ON u.id = ub.user_id JOIN books b ON b.id = ub.book_id
   WHERE ub.review_status = $1 ORDER BY ub.review_updated_at DESC LIMIT $2`;

export default async function Moderation() {
  await requireAdmin();
  const [pending, published, rejected] = await Promise.all([
    query<Row>(SQL, ["pending", 200]),
    query<Row>(SQL, ["published", 30]),
    query<Row>(SQL, ["rejected", 20]),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="h1">Reviews</h1>
      <section className="space-y-3">
        <h2 className="h2">⏳ Waiting for you ({pending.length})</h2>
        {pending.length === 0 && <p className="muted">All caught up! 🎉</p>}
        {pending.map((r) => (
          <ReviewCard key={r.id} r={r}>
            <Decision id={r.id} decision="publish" label="✅ Publish" className="btn" />
            <Decision id={r.id} decision="reject" label="Don't publish" className="btn-ghost" />
          </ReviewCard>
        ))}
      </section>
      <section className="space-y-3">
        <h2 className="h2">Recently published</h2>
        <p className="muted">If something slipped through, unpublish it here.</p>
        {published.map((r) => (
          <ReviewCard key={r.id} r={r}>
            <Decision id={r.id} decision="unpublish" label="Unpublish" className="btn-danger" />
          </ReviewCard>
        ))}
      </section>
      {rejected.length > 0 && (
        <section className="space-y-3">
          <h2 className="h2">Not published</h2>
          {rejected.map((r) => (
            <ReviewCard key={r.id} r={r}>
              <Decision id={r.id} decision="publish" label="Publish after all" className="btn-ghost" />
            </ReviewCard>
          ))}
        </section>
      )}
    </div>
  );
}

function ReviewCard({ r, children }: { r: Row; children: React.ReactNode }) {
  return (
    <div className="card space-y-2">
      <p className="text-sm">
        <span className="font-bold">{r.display_name}</span> <span className="text-ink-soft">@{r.username}</span>
        {r.class_name && <span className="chip ml-1">{r.class_name}</span>} on{" "}
        <Link href={`/books/${r.book_id}`} className="link">{r.title}</Link> <span className="text-ink-soft">· {r.at}</span>
      </p>
      <Stars value={r.rating} size="text-sm" />
      <blockquote className="whitespace-pre-line break-words rounded-xl bg-surface-2 px-3 py-2">{r.review}</blockquote>
      {r.review_flag_reason && <p className="text-sm font-semibold text-warn">🚩 {r.review_flag_reason}</p>}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

function Decision({ id, decision, label, className }: { id: number; decision: string; label: string; className: string }) {
  return (
    <form action={moderateReview}>
      <input type="hidden" name="user_book_id" value={id} />
      <input type="hidden" name="decision" value={decision} />
      <SubmitButton className={className} pendingText="…">{label}</SubmitButton>
    </form>
  );
}
