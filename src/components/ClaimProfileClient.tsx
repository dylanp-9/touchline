"use client";

import { useActionState, useState } from "react";
import {
  Check,
  UserPlus,
  Coins,
  Gavel,
  ShieldCheck,
  Sparkles,
  AlertCircle,
} from "lucide-react";
import { claimSquadProfileAction } from "@/app/actions/squad";
import { formatPositionLabel, isSmallSidedFormat } from "@/lib/formats";
import { formatPlayerBalance } from "@/lib/money";
import { getPrimaryPlayerName, hasDistinctNickname } from "@/lib/names";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import type {
  KitPattern,
  MatchFormat,
  PositionGroup,
  SquadRole,
} from "@prisma/client";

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
  teamFormat = "ELEVEN_A_SIDE",
  primaryKitHex,
  secondaryKitHex,
  kitPattern = "SOLID",
  unclaimedMembers,
  currentUser,
}: {
  inviteToken: string;
  teamName: string;
  teamFormat?: MatchFormat;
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
  const [typedFullName, setTypedFullName] = useState<string>("");

  const isSmallSided = isSmallSidedFormat(teamFormat);

  const selectedMember =
    unclaimedMembers.find((m) => m.id === selectedId) ?? null;

  // Detect close name match against existing unclaimed profiles when joining as __NEW__
  const candidateQuery = (
    currentUser ? currentUser.name : typedFullName
  )
    .trim()
    .toLowerCase();
  const matchedUnclaimed =
    selectedId === "__NEW__" && candidateQuery.length >= 2
      ? unclaimedMembers.find((m) => {
          const disp = m.displayName.trim().toLowerCase();
          const nick = (m.nickname ?? "").trim().toLowerCase();
          return (
            disp === candidateQuery ||
            disp.includes(candidateQuery) ||
            candidateQuery.includes(disp) ||
            (nick.length >= 2 &&
              (nick === candidateQuery ||
                nick.includes(candidateQuery) ||
                candidateQuery.includes(nick)))
          );
        }) ?? null
      : null;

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
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      <div>
        <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">
          1. Pick Your Name on the {teamName} Squad Sheet
        </h2>
        <p className="mt-1 text-xs text-zinc-400">
          Select your pre-built squad slot to link your shirt number, roles, and
          fee balance — or join as a brand-new player if you aren&apos;t listed
          yet.
        </p>

        <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
          {unclaimedMembers.map((m) => {
            const active = selectedId === m.id;
            const bal = formatPlayerBalance(m.balancePence);
            const posLabel = formatPositionLabel(
              teamFormat,
              m.preferredSlot,
              m.preferredGroup
            );
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => setSelectedId(m.id)}
                className={`flex items-center justify-between rounded-lg border p-3.5 text-left transition ${
                  active
                    ? "border-white bg-white/[0.08] ring-1 ring-white/40"
                    : "border-white/[0.08] bg-[#050507] hover:border-white/[0.2]"
                }`}
              >
                <div className="flex items-center gap-3">
                  <JerseyIcon
                    number={m.shirtNumber ?? ""}
                    primaryHex={primaryKitHex}
                    secondaryHex={secondaryKitHex}
                    kitPattern={kitPattern}
                    size="sm"
                  />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {getPrimaryPlayerName(m.displayName, m.nickname)}
                      {hasDistinctNickname(m.displayName, m.nickname) && (
                        <span className="ml-1.5 text-xs font-normal text-zinc-400">
                          ({m.displayName})
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-zinc-400">
                      <span className="font-semibold uppercase text-zinc-200">
                        {posLabel}
                      </span>
                      {(m.isTreasurer || m.role === "TREASURER") && (
                        <span className="inline-flex items-center gap-0.5 text-zinc-300">
                          <Coins className="h-3 w-3" /> Treasurer
                        </span>
                      )}
                      {(m.isFineMaster || m.role === "FINE_MASTER") && (
                        <span className="inline-flex items-center gap-0.5 text-zinc-300">
                          <Gavel className="h-3 w-3" /> Fine Master
                        </span>
                      )}
                      {m.memberType === "GUEST" && (
                        <span className="inline-flex items-center gap-0.5 text-zinc-300">
                          <Sparkles className="h-3 w-3" /> Guest
                        </span>
                      )}
                      {m.balancePence !== 0 && <span>· {bal.label}</span>}
                    </div>
                  </div>
                </div>
                {active && (
                  <Check className="h-4 w-4 shrink-0 text-white" />
                )}
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setSelectedId("__NEW__")}
            className={`flex items-center justify-between rounded-lg border border-dashed p-3.5 text-left transition ${
              selectedId === "__NEW__"
                ? "border-white bg-white/[0.08] ring-1 ring-white/40"
                : "border-white/[0.16] bg-[#050507] hover:border-white/[0.3]"
            }`}
          >
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-white">
                <UserPlus className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-bold text-white">
                  I&apos;m not on the list yet
                </div>
                <div className="text-[11px] text-zinc-400">
                  Join {teamName} as a new squad player
                </div>
              </div>
            </div>
            {selectedId === "__NEW__" && (
              <Check className="h-4 w-4 shrink-0 text-white" />
            )}
          </button>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-zinc-300">
              Nickname (optional — shown on team sheets &amp; RSVPs)
            </label>
            <input
              type="text"
              name="nickname"
              maxLength={40}
              key={selectedMember?.id ?? "new-nick"}
              defaultValue={selectedMember?.nickname ?? ""}
              placeholder="e.g. Bazza, Macca"
              className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
            />
          </div>

          {selectedId === "__NEW__" && (
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Your Preferred Position
              </label>
              <select
                name="newPreferredSlot"
                defaultValue={isSmallSided ? "MID" : "CM"}
                className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm text-white focus:border-white/35 focus:outline-none"
              >
                {isSmallSided ? (
                  <>
                    <option value="GK">GK</option>
                    <option value="DEF">DEF</option>
                    <option value="MID">MID</option>
                    <option value="FWD">FWD</option>
                  </>
                ) : (
                  <>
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
                  </>
                )}
              </select>
            </div>
          )}
        </div>
      </div>

      {/* Step 2: Account Verification */}
      <div className="border-t border-white/[0.08] pt-6">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <h2 className="text-xs font-bold uppercase tracking-widest text-zinc-400">
            2. {currentUser ? "Confirm Your Account" : "Link Your Login"}
          </h2>

          {!currentUser && (
            <div className="inline-flex rounded-md border border-white/[0.08] bg-[#050507] p-1 text-xs">
              <button
                type="button"
                onClick={() => setAuthMode("register")}
                className={`rounded-sm px-3 py-1 font-semibold transition ${
                  authMode === "register"
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                New Account
              </button>
              <button
                type="button"
                onClick={() => setAuthMode("signin")}
                className={`rounded-sm px-3 py-1 font-semibold transition ${
                  authMode === "signin"
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                I Have an Account
              </button>
            </div>
          )}
        </div>

        {currentUser ? (
          <div className="mt-3 rounded-lg border border-white/[0.08] bg-[#050507] p-4 text-xs text-zinc-300">
            Signed in as <strong className="text-white">{currentUser.name}</strong> (
            {currentUser.email}). Clicking confirm below will link this account
            to{" "}
            <strong className="text-white">
              {selectedMember ? selectedMember.displayName : "a new squad slot"}
            </strong>
            .
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {authMode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Your Full Name
                  </label>
                  <input
                    type="text"
                    name="name"
                    required
                    key={selectedMember?.id ?? "new"}
                    defaultValue={selectedMember?.displayName ?? typedFullName}
                    onChange={(e) => setTypedFullName(e.target.value)}
                    placeholder="Your name"
                    className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Mobile Number (optional)
                  </label>
                  <input
                    type="tel"
                    name="phone"
                    placeholder="07700 900000"
                    className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Email Address
              </label>
              <input
                type="email"
                name="email"
                required
                placeholder="you@example.co.uk"
                className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Password
              </label>
              <input
                type="password"
                name="password"
                required
                minLength={6}
                placeholder="••••••••"
                className="mt-1 w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/35 focus:outline-none"
              />
            </div>
          </div>
        )}

        {matchedUnclaimed && (
          <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-white/[0.16] bg-[#050507] px-4 py-3 sm:flex-row sm:items-center">
            <div className="flex items-start gap-2.5 text-xs text-zinc-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-white" />
              <div>
                <span className="font-bold text-white">
                  Is this you?{" "}
                  {matchedUnclaimed.shirtNumber != null
                    ? `#${matchedUnclaimed.shirtNumber} `
                    : ""}
                  {getPrimaryPlayerName(
                    matchedUnclaimed.displayName,
                    matchedUnclaimed.nickname
                  )}
                </span>{" "}
                is already on the {teamName} squad sheet. Select your existing
                profile to keep your match stats and fee balance.
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedId(matchedUnclaimed.id)}
              className="shrink-0 rounded-md bg-white px-3 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200"
            >
              Claim Existing Profile
            </button>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-white px-6 py-3.5 text-sm font-bold text-black transition hover:bg-zinc-200 disabled:cursor-not-allowed disabled:bg-white/15 disabled:text-zinc-500"
        >
          <ShieldCheck className="h-4 w-4" />
          {isPending
            ? "Submitting Claim..."
            : selectedMember
            ? `Request Claim for ${
                selectedMember.shirtNumber != null
                  ? `#${selectedMember.shirtNumber} `
                  : ""
              }${getPrimaryPlayerName(
                selectedMember.displayName,
                selectedMember.nickname
              )}`
            : `Request to Join ${teamName}`}
        </button>
        <p className="text-center text-[11px] text-zinc-400">
          Your team manager will approve your claim before full squad access is
          unlocked.
        </p>
      </div>
    </form>
  );
}
