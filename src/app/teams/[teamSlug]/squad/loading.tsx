export default function TeamSquadLoading() {
  return (
    <div className="min-h-screen bg-ink-950 text-slate-100">
      <div className="h-14 border-b border-white/[0.06] bg-ink-950/85" />
      <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <div className="h-1.5 w-16 animate-pulse rounded-full bg-[#3B82F6]" />
            <div className="h-7 w-44 animate-pulse rounded bg-white/10" />
          </div>
          <div className="h-10 w-32 animate-pulse rounded-xl bg-[#3B82F6]/25 ring-1 ring-[#3B82F6]/40" />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-2xl border border-white/[0.06] bg-slate-900/65"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
