"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, LogIn, UserPlus } from "lucide-react";
import { loginAction, registerAction } from "@/app/actions/auth-clubs";

export function AuthBackLink() {
  const [isStandalone, setIsStandalone] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
    if (standalone) {
      setIsStandalone(true);
    }
  }, []);

  if (isStandalone) return null;

  return (
    <div className="mx-auto mb-6 w-full max-w-md [@media(display-mode:standalone)]:hidden">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-white"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to home
      </Link>
    </div>
  );
}

function TouchlineMonogram() {
  return (
    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-white/[0.12] bg-[#050507] font-display text-lg font-extrabold tracking-tight text-white">
      [T]
    </div>
  );
}

const INPUT_CLASSES =
  "mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none";

const LABEL_CLASSES =
  "block text-[11px] font-semibold uppercase tracking-wider text-zinc-400";

export function LoginForm({ nextPath = "/dashboard" }: { nextPath?: string }) {
  const [state, action, isPending] = useActionState(loginAction, null);

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <TouchlineMonogram />
        <div>
          <h1 className="font-display text-2xl font-bold uppercase leading-none text-white">
            Sign in to Touchline
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Access your clubs, lineups, fees &amp; squad stats
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={nextPath} />
        <div>
          <label className={LABEL_CLASSES}>Email address</label>
          <input
            type="email"
            name="email"
            required
            placeholder="you@club.co.uk"
            className={INPUT_CLASSES}
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className={LABEL_CLASSES}>Password</label>
            <Link
              href="/forgot-password"
              className="text-xs font-medium text-zinc-400 transition hover:text-white"
            >
              Forgot password?
            </Link>
          </div>
          <input
            type="password"
            name="password"
            required
            placeholder="••••••••"
            className={INPUT_CLASSES}
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-3 text-sm font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-60"
        >
          <LogIn className="h-4 w-4" />
          {isPending ? "Signing in..." : "Sign In"}
        </button>
      </form>

      <p className="mt-6 border-t border-white/[0.08] pt-5 text-center text-xs text-zinc-400">
        New manager or player?{" "}
        <Link
          href={`/register?next=${encodeURIComponent(nextPath)}`}
          className="font-semibold text-white transition hover:text-zinc-300"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}

export function RegisterForm({ nextPath = "/dashboard" }: { nextPath?: string }) {
  const [state, action, isPending] = useActionState(registerAction, null);

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-6 sm:p-8">
      <div className="flex items-center gap-3">
        <TouchlineMonogram />
        <div>
          <h1 className="font-display text-2xl font-bold uppercase leading-none text-white">
            Create Your Account
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Start a new club or claim your player profile
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={nextPath} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className={LABEL_CLASSES}>Full name</label>
            <input
              type="text"
              name="name"
              required
              placeholder="e.g. Dylan Edwards"
              className={INPUT_CLASSES}
            />
          </div>

          <div>
            <label className={LABEL_CLASSES}>Nickname (optional)</label>
            <input
              type="text"
              name="nickname"
              maxLength={40}
              placeholder="e.g. Dyl"
              className={INPUT_CLASSES}
            />
          </div>
        </div>

        <div>
          <label className={LABEL_CLASSES}>Email address</label>
          <input
            type="email"
            name="email"
            required
            placeholder="you@example.co.uk"
            className={INPUT_CLASSES}
          />
        </div>

        <div>
          <label className={LABEL_CLASSES}>
            Mobile (optional, for WhatsApp reminders)
          </label>
          <input
            type="tel"
            name="phone"
            placeholder="07700 900000"
            className={INPUT_CLASSES}
          />
        </div>

        <div>
          <label className={LABEL_CLASSES}>Password (min 6 characters)</label>
          <input
            type="password"
            name="password"
            required
            minLength={6}
            placeholder="••••••••"
            className={INPUT_CLASSES}
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-3 text-sm font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-60"
        >
          <UserPlus className="h-4 w-4" />
          {isPending ? "Creating account..." : "Create Account"}
        </button>
      </form>

      <p className="mt-6 border-t border-white/[0.08] pt-5 text-center text-xs text-zinc-400">
        Already have an account?{" "}
        <Link
          href={`/login?next=${encodeURIComponent(nextPath)}`}
          className="font-semibold text-white transition hover:text-zinc-300"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
