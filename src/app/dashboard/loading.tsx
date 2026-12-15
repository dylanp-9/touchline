export default function DashboardLoading() {
  return (
    <div className="min-h-screen bg-ink-950 text-slate-100">
      <div className="h-14 border-b border-white/[0.06] bg-ink-950/85" />
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <div className="space-y-2">
          <div className="h-1.5 w-20 animate-pulse rounded-full bg-[#3B82F6]" />
          <div className="h-8 w-52 animate-pulse rounded bg-white/10" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-white/[0.06] bg-slate-900/65"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
