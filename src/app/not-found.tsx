import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#050507] px-4 py-12 text-zinc-100">
      <div className="w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-8 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.06] font-mono text-sm font-black tracking-tight text-white">
          [T]
        </div>

        <p className="mt-5 font-mono text-xs font-semibold uppercase tracking-[0.2em] text-zinc-500">
          404 &middot; Offside
        </p>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-zinc-400">
          The page or link you followed doesn&apos;t exist, or the team may have
          been removed.
        </p>

        <div className="mt-6 flex justify-center">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Touchline
          </Link>
        </div>
      </div>
    </div>
  );
}
