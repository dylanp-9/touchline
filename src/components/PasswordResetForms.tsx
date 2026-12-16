"use client";

import { useActionState } from "react";
import Link from "next/link";
import { KeyRound, CheckCircle2, UserCog } from "lucide-react";
import {
  completePasswordResetAction,
  requestPasswordResetAction,
  updateOwnAccountAction,
} from "@/app/actions/password-reset";

export function ForgotPasswordForm() {
  const [state, action, isPending] = useActionState(
    requestPasswordResetAction,
    null
  );

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114]/90 p-6 shadow-2xl sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/20 ring-1 ring-emerald-500/40">
          <KeyRound className="h-5 w-5 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Reset Password</h1>
          <p className="text-xs text-slate-400">
            Recover access to your Touchline account
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      {state?.success && (
        <div className="mt-4 space-y-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-200">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <span>{state.success}</span>
          </div>
          {state.devResetPath && (
            <div className="rounded-lg bg-slate-950/80 p-2.5 text-[11px]">
              <span className="text-slate-400">Local dev reset link: </span>
              <Link
                href={state.devResetPath}
                className="font-semibold text-emerald-400 underline"
              >
                Open Reset Form
              </Link>
            </div>
          )}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
            Account email address
          </label>
          <input
            type="email"
            name="email"
            required
            placeholder="you@club.co.uk"
            className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-60"
        >
          <KeyRound className="h-4 w-4" />
          {isPending ? "Sending..." : "Request Password Reset"}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-slate-400">
        Remembered your password?{" "}
        <Link
          href="/login"
          className="font-semibold text-emerald-400 hover:text-emerald-300"
        >
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, action, isPending] = useActionState(
    completePasswordResetAction,
    null
  );

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114]/90 p-6 shadow-2xl sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-600/20 ring-1 ring-emerald-500/40">
          <KeyRound className="h-5 w-5 text-emerald-400" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Set New Password</h1>
          <p className="text-xs text-slate-400">
            Choose a new password (at least 6 characters)
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      {!token ? (
        <div className="mt-6 space-y-4 text-xs text-slate-300">
          <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-amber-200">
            No reset token was found in this link. Request a fresh link below or
            ask your team manager to copy your reset link from the Squad page.
          </p>
          <Link
            href="/forgot-password"
            className="inline-flex w-full items-center justify-center rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            Request Reset Link
          </Link>
        </div>
      ) : (
        <form action={action} className="mt-6 space-y-4">
          <input type="hidden" name="token" value={token} />
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              New password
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

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300">
              Confirm new password
            </label>
            <input
              type="password"
              name="confirmPassword"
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
            <KeyRound className="h-4 w-4" />
            {isPending ? "Saving..." : "Update Password & Sign In"}
          </button>
        </form>
      )}
    </div>
  );
}

export function AccountSettingsForm({
  user,
}: {
  user: { name: string; nickname: string | null; email: string };
}) {
  const [profileState, profileAction, isSavingProfile] = useActionState(
    updateOwnAccountAction,
    null
  );
  const [pwState, pwAction, isSavingPw] = useActionState(
    updateOwnAccountAction,
    null
  );

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <UserCog className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-bold text-white">
              Your Profile &amp; Nickname
            </h2>
            <p className="text-xs text-slate-400">{user.email}</p>
          </div>
        </div>

        {profileState?.error && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {profileState.error}
          </div>
        )}
        {profileState?.success && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            {profileState.success}
          </div>
        )}

        <form action={profileAction} className="mt-4 space-y-4">
          <input type="hidden" name="mode" value="profile" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Full Name
              </label>
              <input
                type="text"
                name="name"
                required
                defaultValue={user.name}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Nickname (optional)
              </label>
              <input
                type="text"
                name="nickname"
                maxLength={40}
                defaultValue={user.nickname ?? ""}
                placeholder="Shown on lineups & RSVPs"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white placeholder:text-slate-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {isSavingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <KeyRound className="h-5 w-5 text-emerald-400" />
          <div>
            <h2 className="text-base font-bold text-white">Change Password</h2>
            <p className="text-xs text-slate-400">
              Update your Touchline sign-in password
            </p>
          </div>
        </div>

        {pwState?.error && (
          <div className="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {pwState.error}
          </div>
        )}
        {pwState?.success && (
          <div className="mt-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200">
            {pwState.success}
          </div>
        )}

        <form action={pwAction} className="mt-4 space-y-4">
          <input type="hidden" name="mode" value="password" />
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Current password
            </label>
            <input
              type="password"
              name="currentPassword"
              required
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                New password (min 6 chars)
              </label>
              <input
                type="password"
                name="newPassword"
                required
                minLength={6}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Confirm new password
              </label>
              <input
                type="password"
                name="confirmPassword"
                required
                minLength={6}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSavingPw}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
            >
              {isSavingPw ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
