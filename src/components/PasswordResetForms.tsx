"use client";

import { useActionState, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  KeyRound,
  Shield,
  Trash2,
  UserCog,
} from "lucide-react";
import {
  completePasswordResetAction,
  deleteOwnAccountAction,
  requestPasswordResetAction,
  updateOwnAccountAction,
} from "@/app/actions/password-reset";

export function ForgotPasswordForm() {
  const [state, action, isPending] = useActionState(
    requestPasswordResetAction,
    null
  );

  return (
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-6 shadow-2xl sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.06]">
          <KeyRound className="h-5 w-5 text-zinc-300" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Reset Password</h1>
          <p className="text-xs text-zinc-400">
            Recover access to your Touchline account
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      {state?.success && (
        <div className="mt-4 space-y-2 rounded-lg border border-white/[0.14] bg-white/[0.06] px-3.5 py-3 text-xs text-zinc-200">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-zinc-200" />
            <span>{state.success}</span>
          </div>
          {state.devResetPath && (
            <div className="rounded-lg border border-white/[0.08] bg-[#050507] p-2.5 text-[11px]">
              <span className="text-zinc-400">Local dev reset link: </span>
              <Link
                href={state.devResetPath}
                className="font-semibold text-white underline"
              >
                Open Reset Form
              </Link>
            </div>
          )}
        </div>
      )}

      <form action={action} className="mt-6 space-y-4">
        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Account email address
          </label>
          <input
            type="email"
            name="email"
            required
            placeholder="you@club.co.uk"
            className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
        >
          <KeyRound className="h-4 w-4" />
          {isPending ? "Sending..." : "Request Password Reset"}
        </button>
      </form>

      <p className="mt-6 text-center text-xs text-zinc-400">
        Remembered your password?{" "}
        <Link
          href="/login"
          className="font-semibold text-white underline-offset-4 hover:underline"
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
    <div className="mx-auto w-full max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-6 shadow-2xl sm:p-8">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.06]">
          <KeyRound className="h-5 w-5 text-zinc-300" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-white">Set New Password</h1>
          <p className="text-xs text-zinc-400">
            Choose a new password (at least 6 characters)
          </p>
        </div>
      </div>

      {state?.error && (
        <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      {!token ? (
        <div className="mt-6 space-y-4 text-xs text-zinc-300">
          <p className="rounded-lg border border-white/[0.12] bg-white/[0.04] p-3.5 text-zinc-300">
            No reset token was found in this link. Request a fresh link below or
            ask your team manager to copy your reset link from the Squad page.
          </p>
          <Link
            href="/forgot-password"
            className="inline-flex w-full items-center justify-center rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200"
          >
            Request Reset Link
          </Link>
        </div>
      ) : (
        <form action={action} className="mt-6 space-y-4">
          <input type="hidden" name="token" value={token} />
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              New password
            </label>
            <input
              type="password"
              name="password"
              required
              minLength={6}
              placeholder="••••••••"
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Confirm new password
            </label>
            <input
              type="password"
              name="confirmPassword"
              required
              minLength={6}
              placeholder="••••••••"
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={isPending}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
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
  const [deleteState, deleteAction, isDeletingAccount] = useActionState(
    deleteOwnAccountAction,
    null
  );

  const [showDeleteSection, setShowDeleteSection] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");

  return (
    <div className="mx-auto max-w-xl space-y-6">
      {/* Profile & Nickname */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.06]">
            <UserCog className="h-4 w-4 text-zinc-300" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Your Profile &amp; Nickname
            </h2>
            <p className="text-xs text-zinc-400">{user.email}</p>
          </div>
        </div>

        {profileState?.error && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {profileState.error}
          </div>
        )}
        {profileState?.success && (
          <div className="mt-4 rounded-lg border border-white/[0.14] bg-white/[0.06] px-3.5 py-2.5 text-xs text-zinc-100">
            {profileState.success}
          </div>
        )}

        <form action={profileAction} className="mt-4 space-y-4">
          <input type="hidden" name="mode" value="profile" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Full Name
              </label>
              <input
                type="text"
                name="name"
                required
                defaultValue={user.name}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-white/30 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Nickname (optional)
              </label>
              <input
                type="text"
                name="nickname"
                maxLength={40}
                defaultValue={user.nickname ?? ""}
                placeholder="Shown on lineups & RSVPs"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSavingProfile}
              className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
            >
              {isSavingProfile ? "Saving..." : "Save Profile"}
            </button>
          </div>
        </form>
      </div>

      {/* Change Password */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.06]">
            <KeyRound className="h-4 w-4 text-zinc-300" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">Change Password</h2>
            <p className="text-xs text-zinc-400">
              Update your Touchline sign-in password
            </p>
          </div>
        </div>

        {pwState?.error && (
          <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
            {pwState.error}
          </div>
        )}
        {pwState?.success && (
          <div className="mt-4 rounded-lg border border-white/[0.14] bg-white/[0.06] px-3.5 py-2.5 text-xs text-zinc-100">
            {pwState.success}
          </div>
        )}

        <form action={pwAction} className="mt-4 space-y-4">
          <input type="hidden" name="mode" value="password" />
          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Current password
            </label>
            <input
              type="password"
              name="currentPassword"
              required
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-white/30 focus:outline-none"
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                New password (min 6 chars)
              </label>
              <input
                type="password"
                name="newPassword"
                required
                minLength={6}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-white/30 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Confirm new password
              </label>
              <input
                type="password"
                name="confirmPassword"
                required
                minLength={6}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isSavingPw}
              className="rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
            >
              {isSavingPw ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </div>

      {/* Privacy & Data (UK GDPR) */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.06]">
            <Shield className="h-4 w-4 text-zinc-300" />
          </div>
          <div>
            <h2 className="text-base font-bold text-white">
              Privacy &amp; Data
            </h2>
            <p className="text-xs text-zinc-400">
              Export a copy of your personal data or permanently delete your
              account
            </p>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-3 rounded-lg border border-white/[0.08] bg-[#050507]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold text-white">
              Personal Data Export
            </p>
            <p className="mt-0.5 text-[11px] text-zinc-400">
              Download your profile, memberships, RSVPs, match stats, MOTM
              votes, and ledger records as JSON.
            </p>
          </div>
          <a
            href="/api/account/export"
            download="touchline-my-data.json"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-white/[0.14] bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-white/[0.12]"
          >
            <Download className="h-3.5 w-3.5" />
            Download My Data (JSON)
          </a>
        </div>

        <div className="mt-4 rounded-lg border border-rose-500/25 bg-[#050507]/70">
          <button
            type="button"
            onClick={() => setShowDeleteSection((prev) => !prev)}
            className="flex w-full items-center justify-between px-4 py-3 text-left transition hover:bg-white/[0.02]"
          >
            <div className="flex items-center gap-2">
              <Trash2 className="h-3.5 w-3.5 text-rose-400" />
              <span className="text-xs font-semibold text-rose-300">
                Delete Account
              </span>
            </div>
            {showDeleteSection ? (
              <ChevronUp className="h-4 w-4 text-zinc-400" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-400" />
            )}
          </button>

          {showDeleteSection && (
            <form
              action={deleteAction}
              className="space-y-4 border-t border-white/[0.08] p-4"
            >
              <p className="text-xs leading-relaxed text-zinc-400">
                Permanently removes your login and unlinks your squad profiles
                so teammates&apos; historical match stats and ledgers remain
                intact. Solo clubs you own are deleted; clubs with other active
                members must be cleared first.
              </p>

              {deleteState?.error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  {deleteState.error}
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Current password
                  </label>
                  <input
                    type="password"
                    name="currentPassword"
                    required
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-rose-500/60 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Type{" "}
                    <span className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-white">
                      DELETE
                    </span>{" "}
                    to confirm
                  </label>
                  <input
                    type="text"
                    name="confirmText"
                    required
                    autoComplete="off"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    placeholder="DELETE"
                    className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-rose-500/60 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={
                    isDeletingAccount ||
                    !deletePassword ||
                    deleteConfirmText !== "DELETE"
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isDeletingAccount
                    ? "Deleting Account..."
                    : "Permanently Delete Account"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
