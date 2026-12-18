"use client";

import { useEffect } from "react";
import { reportClientError } from "@/lib/error-reporting";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    reportClientError(error, { boundary: "app/global-error.tsx" });
  }, [error]);

  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen flex-col items-center justify-center bg-[#050507] px-4 py-12 font-sans text-zinc-100 antialiased">
        <div className="w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-8 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-white/[0.1] bg-white/[0.06] font-mono text-sm font-black tracking-tight text-white">
            [T]
          </div>

          <p className="mt-5 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Critical Error
          </p>
          <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-white">
            Touchline couldn&apos;t load
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            A critical application error occurred. Reload the page to restore
            your session.
          </p>

          {error.digest && (
            <p className="mt-4 rounded-lg border border-white/[0.06] bg-white/[0.03] px-3 py-1.5 font-mono text-[11px] text-zinc-500">
              Ref: {error.digest}
            </p>
          )}

          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => {
                reset();
                if (typeof window !== "undefined") {
                  window.location.reload();
                }
              }}
              className="inline-flex items-center justify-center rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200"
            >
              Reload Touchline
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
