"use client";

import { useActionState } from "react";
import Link from "next/link";
import { Shield, LogIn, UserPlus, Sparkles } from "lucide-react";
import { loginAction, registerAction } from "@/app/actions/auth-clubs";

export function LoginForm({ nextPath = "/dashboard" }: { nextPath?: string }) {
  const [state, action, isPending] = useActionState(loginAction, null);

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114]/90 p-6 shadow-2xl sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/20 ring-1 ring-emerald-500/40">
          <Shield className="h-5 w-5 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Sign in to Touchline</h1>
          <p className="text-xs text-slate-400">
            Access your clubs, lineups, fees & squad stats
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={nextPath} />
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
            Email address
          </label>
          <input
            type="email"
            name="email"
            required
            placeholder="you@club.co.uk"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
            >
              Forgot password?
            </Link>
          </div>
          <input
            type="password"
            name="password"
            required
            placeholder="••••••••"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
        >
          <LogIn className="h-4 w-4" />
          {isPending ? "Signing in..." : "Sign In"}
        </button>
      </form>

      <div className="mt-6 border-t border-slate-800 pt-5">
        <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-emerald-400">
          <Sparkles className="h-3.5 w-3.5" />
          Quick Demo Sign-In (Oakwood Rovers FC)
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <form action={action}>
            <input type="hidden" name="next" value={nextPath} />
            <input
              type="hidden"
              name="email"
              value="manager@oakwoodfc.co.uk"
            />
            <input type="hidden" name="password" value="password123" />
            <button
              type="submit"
              disabled={isPending}
              className="w-full rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2 text-left text-xs transition hover:border-emerald-500/50 hover:bg-slate-800"
            >
              <div className="font-semibold text-white">Jordan Ellis</div>
              <div className="text-slate-400">Manager (11s & 5s)</div>
            </button>
          </form>

          <form action={action}>
            <input type="hidden" name="next" value={nextPath} />
            <input type="hidden" name="email" value="player@oakwoodfc.co.uk" />
            <input type="hidden" name="password" value="password123" />
            <button
              type="submit"
              disabled={isPending}
              className="w-full rounded-xl border border-slate-700 bg-slate-800/70 px-3 py-2 text-left text-xs transition hover:border-emerald-500/50 hover:bg-slate-800"
            >
              <div className="font-semibold text-white">Marcus Bennett</div>
              <div className="text-slate-400">Claimed Squad Player</div>
            </button>
          </form>
        </div>
      </div>

      <p className="mt-6 text-center text-xs text-slate-400">
        New manager or player?{" "}
        <Link
          href={`/register?next=${encodeURIComponent(nextPath)}`}
          className="font-semibold text-emerald-400 hover:text-emerald-300"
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
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114]/90 p-6 shadow-2xl sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/20 ring-1 ring-emerald-500/40">
          <Shield className="h-5 w-5 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Create Your Account</h1>
          <p className="text-xs text-slate-400">
            Start a new club or claim your player profile
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <input type="hidden" name="next" value={nextPath} />
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Full name
            </label>
            <input
              type="text"
              name="name"
              required
              placeholder="e.g. Dylan Edwards"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Nickname (optional)
            </label>
            <input
              type="text"
              name="nickname"
              maxLength={40}
              placeholder="e.g. Dyl"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
            Email address
          </label>
          <input
            type="email"
            name="email"
            required
            placeholder="you@example.co.uk"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
            Mobile (optional, for WhatsApp reminders)
          </label>
          <input
            type="tel"
            name="phone"
            placeholder="07700 900000"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
            Password (min 6 characters)
          </label>
          <input
            type="password"
            name="password"
            required
            minLength={6}
            placeholder="••••••••"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
        >
          <UserPlus className="h-4 w-4" />
          {isPending ? "Creating account..." : "Create Account"}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-slate-400">
        Already have an account?{" "}
        <Link
          href={`/login?next=${encodeURIComponent(nextPath)}`}
          className="font-semibold text-emerald-400 hover:text-emerald-300"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
