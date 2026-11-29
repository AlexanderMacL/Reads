"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";

export function SubmitButton({
  children,
  className = "btn",
  pendingText,
  confirm,
}: {
  children: React.ReactNode;
  className?: string;
  pendingText?: string;
  confirm?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      className={className}
      disabled={pending}
      onClick={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {pending ? (pendingText ?? "Saving…") : children}
    </button>
  );
}

export function FormMessage({ state }: { state: { error?: string; ok?: string } | null | undefined }) {
  if (!state) return null;
  if (state.error)
    return (
      <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm font-semibold text-danger">
        {state.error}
      </p>
    );
  if (state.ok)
    return (
      <p role="status" className="rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold text-accent">
        {state.ok}
      </p>
    );
  return null;
}

export function BookCover({ src, title, size = "md" }: { src: string | null; title: string; size?: "sm" | "md" | "lg" }) {
  const [broken, setBroken] = useState(false);
  const dims = { sm: "h-16 w-11", md: "h-28 w-20", lg: "h-48 w-32" }[size];
  const hue = [...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  if (!src || broken) {
    return (
      <div
        className={`${dims} flex shrink-0 items-center justify-center overflow-hidden rounded-lg p-1 text-center text-[10px] font-bold leading-tight text-white shadow-sm`}
        style={{ background: `linear-gradient(160deg, hsl(${hue} 60% 50%), hsl(${(hue + 40) % 360} 55% 35%))` }}
        aria-hidden
      >
        {title.slice(0, 40)}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      loading="lazy"
      className={`${dims} shrink-0 rounded-lg bg-surface-2 object-cover shadow-sm`}
      onError={() => setBroken(true)}
      onLoad={(e) => {
        // Open Library returns a 1x1 placeholder when it has no cover.
        if ((e.target as HTMLImageElement).naturalWidth < 5) setBroken(true);
      }}
    />
  );
}
