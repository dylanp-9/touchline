import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Shield,
  Users,
  Wallet,
  Trophy,
  ArrowRight,
  Sparkles,
  Share2,
} from "lucide-react";
import { getCurrentUser } from "@/lib/auth";

export default async function HomePage() {
  const user = await getCurrentUser();
  if (user) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600/20 ring-1 ring-emerald-500/40">
            <Shield className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-white">
              Touchline
            </span>
            <span className="ml-1.5 rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              11s • 7s • 5s
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="rounded-xl px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-emerald-950/60 transition hover:bg-emerald-500"
          >
            Start Your Club
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pb-20 pt-10 sm:px-6 sm:pt-16">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" />
            Built for Sunday 11-a-side, Powerleague 7s & Goals 5s
          </div>
          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-white sm:text-6xl">
            Run lineups, match fees, fines & stats in{" "}
            <span className="text-emerald-400">one team hub.</span>
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-300 sm:text-lg">
            Pre-build your squad, drop a single WhatsApp invite link so lads can
            claim their profile, craft visual matchday lineups, split pitch hire
            or season subs to the exact penny, and dump post-match fines in
            seconds.
          </p>

          <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              href="/register"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white shadow-xl shadow-emerald-950/50 transition hover:bg-emerald-500 sm:w-auto"
            >
              Create Your First Team
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900/80 px-6 py-3.5 text-sm font-semibold text-slate-200 transition hover:border-slate-600 hover:bg-slate-800 sm:w-auto"
            >
              Try Demo Club (Oakwood Rovers)
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400">
              <Users className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-semibold text-white">
              Multi-Format Squads
            </h3>
            <p className="mt-1.5 text-sm text-slate-400">
              Run 11-a-side, 7-a-side, and 5-a-side squads under one club with
              delegated Treasurers, Fine Masters, and Guest Ringers.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
              <Share2 className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-semibold text-white">
              WhatsApp Claim Onboarding
            </h3>
            <p className="mt-1.5 text-sm text-slate-400">
              Set up your entire squad and fees immediately. Players tap your
              invite link later to claim their existing roster slot.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Wallet className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-semibold text-white">
              Unified Penny-Exact Pot
            </h3>
            <p className="mt-1.5 text-sm text-slate-400">
              Starter/sub tiers, pitch-hire splitters, GK/student exemptions,
              prepaid player wallets, season sub tiers, and rapid fine dumping.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400">
              <Trophy className="h-5 w-5" />
            </div>
            <h3 className="mt-4 font-semibold text-white">
              Position Stats & Tables
            </h3>
            <p className="mt-1.5 text-sm text-slate-400">
              Track appearances, goals, assists, cards & sin-bins broken down by
              position played, plus squad MOTM polls and league sync.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
