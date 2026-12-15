import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }

  const features = [
    ["Fixtures & lineups", "Pick the team on a pitch, share it to the group."],
    ["Availability", "One tap: in or out."],
    ["Kitty", "Match fees, subs and fines, to the penny."],
    ["Stats", "Goals, assists, MOTM and the league table."],
  ];

  return (
    <div className="team-stadium-glow min-h-screen bg-ink-950">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5">
        <Link href="/" className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/touchline-logo.png"
            alt="Touchline"
            className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/15"
          />
          <span className="font-display text-2xl font-bold uppercase tracking-wide text-white">
            Touchline
          </span>
        </Link>
        <Link
          href="/login"
          className="press rounded-full px-4 py-2 text-sm font-semibold text-slate-300 hover:text-white"
        >
          Sign in
        </Link>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-20 pt-8 sm:pt-16">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-team-text">
              11s · 7s · 5s
            </p>
            <h1 className="mt-3 font-display text-6xl font-extrabold uppercase leading-[0.9] text-white sm:text-8xl">
              Your team,
              <br />
              sorted.
            </h1>
            <p className="mt-5 max-w-md text-base text-slate-400">
              Lineups, availability, kitty and stats for Sunday league sides.
            </p>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/register"
                className="press inline-flex items-center justify-center gap-2 rounded-full bg-team-accent px-6 py-3.5 text-sm font-bold text-team-ink"
              >
                Start your team
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/login"
                className="press inline-flex items-center justify-center rounded-full border border-white/10 px-6 py-3.5 text-sm font-semibold text-slate-200 hover:bg-white/5"
              >
                Try the demo club
              </Link>
            </div>
          </div>

          {/* Kit-coloured preview of the match card */}
          <div className="kit-hero relative overflow-hidden rounded-3xl p-6 shadow-2xl shadow-black/60">
            <p className="text-xs font-semibold uppercase tracking-widest text-white/70">
              Next match · Sun 10:30
            </p>
            <div className="mt-4 flex items-end justify-between">
              <div>
                <p className="font-display text-4xl font-bold uppercase text-white">
                  Oakwood
                </p>
                <p className="font-display text-2xl uppercase text-white/60">
                  vs Riverside
                </p>
              </div>
              <span className="font-display text-6xl font-extrabold text-white/90 tabular-nums">
                14/16
              </span>
            </div>
            <p className="mt-1 text-right text-xs text-white/60">players in</p>
            <div className="mt-6 grid grid-cols-2 gap-2">
              <span className="rounded-full bg-white py-2.5 text-center text-sm font-bold text-ink-950">
                I&apos;m in
              </span>
              <span className="rounded-full bg-black/30 py-2.5 text-center text-sm font-semibold text-white">
                Can&apos;t make it
              </span>
            </div>
          </div>
        </div>

        <ul className="mt-20 grid gap-x-8 gap-y-6 border-t border-white/[0.06] pt-10 sm:grid-cols-2 lg:grid-cols-4">
          {features.map(([title, body]) => (
            <li key={title}>
              <h3 className="font-display text-xl font-bold uppercase text-white">
                {title}
              </h3>
              <p className="mt-1 text-sm text-slate-400">{body}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
