"use client";

import { useActionState, useState } from "react";
import {
  Check,
  UserPlus,
  Coins,
  Gavel,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { claimSquadProfileAction } from "@/app/actions/squad";
import { formatPlayerBalance } from "@/lib/money";
import { getPrimaryPlayerName, hasDistinctNickname } from "@/lib/names";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import type { KitPattern, PositionGroup, SquadRole } from "@prisma/client";

export interface UnclaimedMemberOption {
  id: string;
  displayName: string;
  nickname?: string | null;
  shirtNumber: number | null;
  preferredGroup: PositionGroup;
  preferredSlot: string;
  role: SquadRole;
  isTreasurer: boolean;
  isFineMaster: boolean;
  memberType: "SQUAD" | "GUEST";
  balancePence: number;
}

export function ClaimProfileClient({
  inviteToken,
  teamName,
  primaryKitHex,
  secondaryKitHex,
  kitPattern = "SOLID",
  unclaimedMembers,
  currentUser,
}: {
  inviteToken: string;
  teamName: string;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern?: KitPattern;
  unclaimedMembers: UnclaimedMemberOption[];
  currentUser: { id: string; name: string; email: string } | null;
}) {
  const [state, action, isPending] = useActionState(
    claimSquadProfileAction,
    null
  );
  const [selectedId, setSelectedId] = useState<string>(
    unclaimedMembers[0]?.id ?? "__NEW__"
  );
  const [authMode, setAuthMode] = useState<"register" | "signin">("register");

  const selectedMember =
    unclaimedMembers.find((m) => m.id === selectedId) ?? null;

  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="inviteToken" value={inviteToken} />
      <input type="hidden" name="selectedMemberId" value={selectedId} />
      <input
        type="hidden"
        name="authMode"
        value={currentUser ? "current" : authMode}
      />

      {state?.error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
          1. Pick Your Name on the {teamName} Squad Sheet
        </h2>
        <p className="mt-1 text-xs text-slate-400">
          Select your pre-built squad slot to link your shirt number, roles, and
          fee balance — or join as a brand-new player if you aren&apos;t listed
          yet.
        </p>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {unclaimedMembers.map((m) => {
            const active = selectedId === m.id;
            const bal = formatPlayerBalance(m.balancePence);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`flex items-center justify-between rounded-xl border p-3.5 text-left transition ${
                  active
                    ? "border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500"
                    : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center gap-3">
                  <JerseyIcon
                    number={m.shirtNumber ?? "—"}
                    primaryHex={primaryKitHex}
                    secondaryHex={secondaryKitHex}
                    kitPattern={kitPattern}
                    size="sm"
                  />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {getPrimaryPlayerName(m.displayName, m.nickname)}
                      {hasDistinctNickname(m.displayName, m.nickname) && (
                        <span className="ml-1.5 text-xs font-normal text-slate-400">
                          ({m.displayName})
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                      <span className="font-semibold text-emerald-300">
                        {m.preferredSlot}
                      </span>
                      {(m.isTreasurer || m.role === "TREASURER") && (
                        <span className="inline-flex items-center gap-0.5 text-emerald-400">
                          <Coins className="h-3 w-3" /> Treasurer
                        </span>
                      )}
                      {(m.isFineMaster || m.role === "FINE_MASTER") && (
                        <span className="inline-flex items-center gap-0.5 text-purple-400">
                          <Gavel className="h-3 w-3" /> Fine Master
                        </span>
                      )}
                      {m.memberType === "GUEST" && (
                        <span className="inline-flex items-center gap-0.5 text-amber-300">
                          <Sparkles className="h-3 w-3" /> Guest
                        </span>
                      )}
                      {m.balancePence !== 0 && <span>• {bal.label}</span>}
                    </div>
                  </div>
                </div>
                {active && (
                  <Check className="h-4 w-4 shrink-0 text-emerald-400" />
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSelectedId("__NEW__")}
            className={`flex items-center justify-between rounded-xl border border-dashed p-3.5 text-left transition ${
              selectedId === "__NEW__"
                ? "border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500"
                : "border-slate-700 bg-slate-950/50 hover:border-slate-600"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-800 text-emerald-400">
                <UserPlus className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">
                  I&apos;m not on the list yet
                </div>
                <div className="text-[11px] text-slate-400">
                  Join {teamName} as a new squad player
                </div>
              </div>
            </div>
            {selectedId === "__NEW__" && (
              <Check className="h-4 w-4 shrink-0 text-emerald-400" />
            )}
          </button>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Nickname (optional — shown on team sheets &amp; RSVPs)
            </label>
            <input
              type="text"
              name="nickname"
              maxLength={40}
              key={selectedMember?.id ?? "new-nick"}
              defaultValue={selectedMember?.nickname ?? ""}
              placeholder="e.g. Bazza, Macca"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          {selectedId === "__NEW__" && (
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Your Preferred Position
              </label>
              <select
                name="newPreferredSlot"
                defaultValue="CM"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="GK">GK</option>
                <option value="LB">LB</option>
                <option value="CB">CB</option>
                <option value="RB">RB</option>
                <option value="CDM">CDM</option>
                <option value="CM">CM</option>
                <option value="CAM">CAM</option>
                <option value="LW">LW</option>
                <option value="RW">RW</option>
                <option value="ST">ST</option>
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Step 2: Account Verification */}
      <div className="border-t border-slate-800 pt-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
            2. {currentUser ? "Confirm Your Account" : "Link Your Login"}
          </h2>

          {!currentUser && (
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => setAuthMode("register")}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  authMode === "register"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                New Account
              </button>
              <button
                type="button"
                onClick={() => setAuthMode("signin")}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  authMode === "signin"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                I Have an Account
              </button>
            </div>
          )}
        </div>

        {currentUser ? (
          <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 text-xs text-slate-300">
            Signed in as <strong className="text-white">{currentUser.name}</strong> (
            {currentUser.email}). Clicking confirm below will link this account
            to{" "}
            <strong className="text-emerald-400">
              {selectedMember ? selectedMember.displayName : "a new squad slot"}
            </strong>
            .
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {authMode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Your Full Name
                  </label>
                  <input
                    type="text"
                    name="name"
                    required
                    key={selectedMember?.id ?? "new"}
                    defaultValue={selectedMember?.displayName ?? ""}
                    placeholder="Your name"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300">
                    Mobile Number (optional)
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    placeholder="07700 900000"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Email Address
              </label>
              <input
                type="email"
                name="email"
                required
                placeholder="you@example.co.uk"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Password
              </label>
              <input
                type="password"
                name="password"
                required
                minLength={6}
                placeholder="••••••••"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
              />
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-emerald-950/60 transition hover:bg-emerald-500 disabled:opacity-60"
        >
          <ShieldCheck className="h-4 w-4" />
          {isPending
            ? "Submitting Claim..."
            : selectedMember
            ? `Request Claim for #${selectedMember.shirtNumber ?? "—"} ${getPrimaryPlayerName(
                selectedMember.displayName,
                selectedMember.nickname
              )}`
            : `Request to Join ${teamName}`}
        </button>
        <p className="text-center text-[11px] text-slate-400">
          Your team manager will approve your claim before full squad access is
          unlocked.
        </p>
      </div>
    </form>
  );
}
