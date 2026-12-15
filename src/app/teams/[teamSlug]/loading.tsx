export default function TeamOverviewLoading() {
  return (
    <div className="min-h-screen bg-ink-950 text-slate-100">
      <div className="h-14 border-b border-white/[0.06] bg-ink-950/85">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="h-7 w-7 animate-pulse rounded-lg bg-[#3B82F6]/25" />
            <div className="h-5 w-24 animate-pulse rounded bg-white/10" />
          </div>
          <div className="h-8 w-28 animate-pulse rounded-full bg-white/[0.06]" />
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="h-1.5 w-24 animate-pulse rounded-full bg-[#3B82F6]" />
        <div className="rounded-3xl border border-white/[0.08] bg-slate-900/70 p-6">
          <div className="flex items-center gap-4">
            <div className="h-16 w-16 animate-pulse rounded-2xl bg-[#3B82F6]/20 ring-1 ring-[#3B82F6]/30" />
            <div className="space-y-2.5">
              <div className="h-6 w-48 animate-pulse rounded bg-white/10" />
              <div className="h-4 w-32 animate-pulse rounded bg-white/[0.06]" />
            </div>
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="h-44 animate-pulse rounded-2xl border border-white/[0.06] bg-slate-900/60" />
          <div className="h-44 animate-pulse rounded-2xl border border-white/[0.06] bg-slate-900/60" />
        </div>
      </div>
    </div>
  );
}
