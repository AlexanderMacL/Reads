import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md space-y-3 py-16 text-center">
      <div className="text-6xl" aria-hidden>🔍</div>
      <h1 className="h1">Page not found</h1>
      <p className="muted">This page has wandered off the shelf.</p>
      <Link href="/" className="btn">Go home</Link>
    </div>
  );
}
