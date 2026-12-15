export default function FixtureMatchdayLoading() {
  return (
    <div className="min-h-screen bg-ink-950 text-slate-100">
      <div className="h-14 border-b border-white/[0.06] bg-ink-950/85" />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="rounded-2xl border border-white/[0.08] bg-slate-900/75 p-6">
          <div className="h-1.5 w-20 animate-pulse rounded-full bg-[#3B82F6]" />
          <div className="mt-3 h-7 w-64 animate-pulse rounded bg-white/10" />
          <div className="mt-2 h-4 w-44 animate-pulse rounded bg-white/[0.06]" />
        </div>

        <div className="flex gap-2">
          <div className="h-10 w-28 animate-pulse rounded-xl bg-[#3B82F6]/25 ring-1 ring-[#3B82F6]/40" />
          <div className="h-10 w-28 animate-pulse rounded-xl bg-slate-900/70" />
          <div className="h-10 w-28 animate-pulse rounded-xl bg-slate-900/70" />
        </div>

        <div className="h-80 animate-pulse rounded-2xl border border-white/[0.06] bg-slate-900/60" />
      </div>
    </div>
  );
}
