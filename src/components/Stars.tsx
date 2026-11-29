export function Stars({ value, size = "text-base" }: { value: number | null; size?: string }) {
  if (!value) return null;
  return (
    <span className={`${size} tracking-tight text-star`} aria-label={`${value} out of 5 stars`}>
      {"★".repeat(value)}
      <span className="text-line">{"★".repeat(5 - value)}</span>
    </span>
  );
}
