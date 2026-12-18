"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import {
  Check,
  HelpCircle,
  X,
  UserPlus,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  confirmMatchdaySelectionAction,
  quickAddMatchdayRingerAction,
  submitRsvpAction,
} from "@/app/actions/fixtures";
import { ChaseUnrepliedButton } from "@/components/ChaseUnrepliedButton";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { formatPositionLabel, isSmallSidedFormat } from "@/lib/formats";
import { formatPence } from "@/lib/money";
import { getPrimaryPlayerName, hasDistinctNickname } from "@/lib/names";
import type {
  KitPattern,
  MatchFormat,
  MemberType,
  PositionGroup,
  RsvpStatus,
} from "@prisma/client";

export interface MatchdaySquadPerson {
  id: string;
  displayName: string;
  nickname: string | null;
  shirtNumber: number | null;
  preferredGroup: PositionGroup;
  preferredSlot: string;
  memberType: MemberType;
  rsvpStatus: RsvpStatus | null;
  rsvpNote: string | null;
  rsvpUpdatedIso: string | null;
  isSelected: boolean;
  balancePence: number;
}

function SubmitRingerButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:cursor-wait disabled:opacity-60"
    >
      <UserPlus className="h-3.5 w-3.5" />
      {pending ? "Adding…" : "Add Ringer \u201cIn\u201d"}
    </button>
  );
}

export function AvailabilityAndSelectionTab({
  teamId,
  teamSlug,
  teamName,
  format,
  fixtureId,
  opponent,
  kickoffLabel,
  rsvpCutoffIso,
  rsvpCutoffLabel,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  debtAlertThresholdPence,
  players,
  myMemberId,
  canManage,
  canSeeDebtAlerts,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  format: MatchFormat;
  fixtureId: string;
  opponent: string;
  kickoffLabel: string;
  rsvpCutoffIso: string | null;
  rsvpCutoffLabel: string | null;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  debtAlertThresholdPence: number;
  players: MatchdaySquadPerson[];
  myMemberId: string | null;
  canManage: boolean;
  canSeeDebtAlerts: boolean;
}) {
  const smallSided = isSmallSidedFormat(format);
  const [optimisticPlayers, setOptimisticRsvp] = useOptimistic(
    players,
    (
      state,
      update: { memberId: string; status: RsvpStatus; note?: string }
    ) =>
      state.map((p) =>
        p.id === update.memberId
          ? {
              ...p,
              rsvpStatus: update.status,
              rsvpUpdatedIso: new Date().toISOString(),
              ...(update.note !== undefined ? { rsvpNote: update.note } : {}),
            }
          : p
      )
  );
  const myPerson = optimisticPlayers.find((p) => p.id === myMemberId) ?? null;
  const [myNote, setMyNote] = useState(myPerson?.rsvpNote ?? "");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(players.filter((p) => p.isSelected).map((p) => p.id))
  );
  const [filterMode, setFilterMode] = useState<
    "ALL" | "AVAILABLE" | "MAYBE" | "UNAVAILABLE" | "UNREPLIED"
  >("ALL");
  const [showRingerModal, setShowRingerModal] = useState(false);
  const [selectionToast, setSelectionToast] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const [pendingRsvpMemberId, setPendingRsvpMemberId] = useState<string | null>(
    null
  );
  const [, startRsvpTransition] = useTransition();

  const handleRsvp = (
    memberId: string,
    status: RsvpStatus,
    note?: string
  ) => {
    setPendingRsvpMemberId(memberId);
    const fd = new FormData();
    fd.set("teamId", teamId);
    fd.set("teamSlug", teamSlug);
    fd.set("fixtureId", fixtureId);
    fd.set("squadMemberId", memberId);
    fd.set("status", status);
    if (note !== undefined) fd.set("note", note);
    startRsvpTransition(async () => {
      setOptimisticRsvp({ memberId, status, note });
      try {
        await submitRsvpAction(fd);
      } finally {
        setPendingRsvpMemberId((cur) => (cur === memberId ? null : cur));
      }
    });
  };

  const availableList = optimisticPlayers.filter(
    (p) => p.rsvpStatus === "AVAILABLE"
  );
  const maybeList = optimisticPlayers.filter((p) => p.rsvpStatus === "MAYBE");
  const outList = optimisticPlayers.filter(
    (p) => p.rsvpStatus === "UNAVAILABLE"
  );
  const unrepliedList = optimisticPlayers.filter(
    (p) => p.memberType === "SQUAD" && p.rsvpStatus === null
  );

  const visiblePlayers = optimisticPlayers.filter((p) => {
    if (filterMode === "ALL") return true;
    if (filterMode === "UNREPLIED")
      return p.memberType === "SQUAD" && p.rsvpStatus === null;
    return p.rsvpStatus === filterMode;
  });

  const toggleSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllAvailable = () => {
    setSelectedIds(new Set(availableList.map((p) => p.id)));
  };

  const handleConfirmSelection = () => {
    startTransition(async () => {
      const res = await confirmMatchdaySelectionAction(
        teamId,
        teamSlug,
        fixtureId,
        Array.from(selectedIds)
      );
      setSelectionToast(res.error ?? res.success ?? null);
    });
  };

  const cutoffMs = rsvpCutoffIso ? new Date(rsvpCutoffIso).getTime() : null;
  const cutoffPassed = cutoffMs !== null && cutoffMs < Date.now();

  const chasePayload = {
    teamName,
    teamSlug,
    fixtureId,
    opponent,
    kickoffLabel,
    rsvpCutoffLabel,
    inNames: availableList.map((p) =>
      getPrimaryPlayerName(p.displayName, p.nickname)
    ),
    maybeNames: maybeList.map((p) => {
      const name = getPrimaryPlayerName(p.displayName, p.nickname);
      return p.rsvpNote ? `${name} (${p.rsvpNote})` : name;
    }),
    unrepliedNames: unrepliedList.map((p) =>
      getPrimaryPlayerName(p.displayName, p.nickname)
    ),
  };

  return (
    <div className="space-y-6">
      {/* Player's Own Instant RSVP Card */}
      {myPerson && (
        <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                Your Matchday Availability
              </div>
              <h3 className="mt-1 text-base font-bold text-white">
                Are you available vs {opponent}?
              </h3>
              {myPerson.isSelected && (
                <p className="mt-1.5 inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-white/[0.06] px-2 py-0.5 text-xs font-semibold text-white">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Selected in the confirmed Matchday Squad
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <input
                type="text"
                value={myNote}
                onChange={(e) => setMyNote(e.target.value)}
                placeholder="Optional note (e.g. working till 10am)"
                className="rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-xs text-white placeholder:text-zinc-500 sm:w-60"
              />

              <div className="flex items-center gap-2">
                {(
                  [
                    ["AVAILABLE", "In", "bg-white text-black"],
                    ["MAYBE", "Maybe", "bg-amber-400 text-black"],
                    ["UNAVAILABLE", "Out", "bg-rose-600 text-white"],
                  ] as const
                ).map(([st, lbl, activeCls]) => {
                  const active = myPerson.rsvpStatus === st;
                  const isMyPending = pendingRsvpMemberId === myPerson.id;
                  return (
                    <button
                      key={st}
                      type="button"
                      disabled={isMyPending}
                      onClick={() => handleRsvp(myPerson.id, st, myNote)}
                      className={`rounded-lg px-4 py-2 text-xs font-bold transition disabled:cursor-wait disabled:opacity-70 ${
                        active
                          ? activeCls
                          : "border border-white/[0.1] bg-[#050507] text-zinc-300 hover:border-white/25 hover:text-white"
                      }`}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Availability Summary + WhatsApp Chaser + Ringer + Confirm Squad Action */}
      <div className="flex flex-col justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#111114] p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["ALL", `All (${optimisticPlayers.length})`],
              ["AVAILABLE", `In (${availableList.length})`],
              ["MAYBE", `Maybe (${maybeList.length})`],
              ["UNAVAILABLE", `Out (${outList.length})`],
              ["UNREPLIED", `Not Replied (${unrepliedList.length})`],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              onClick={() => setFilterMode(mode)}
              className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                filterMode === mode
                  ? "bg-white text-black"
                  : "border border-white/[0.08] bg-[#050507] text-zinc-400 hover:border-white/20 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <ChaseUnrepliedButton
            payload={chasePayload}
            label="Chase Unreplied"
            variant="button"
          />

          {canManage && (
            <>
              <button
                type="button"
                onClick={() => setShowRingerModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
              >
                <UserPlus className="h-3.5 w-3.5 text-zinc-400" />
                + Add Ringer
              </button>
              <button
                type="button"
                onClick={selectAllAvailable}
                className="rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
              >
                Select All &ldquo;In&rdquo;
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmSelection}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {isPending
                  ? "Confirming..."
                  : `Confirm Squad (${selectedIds.size})`}
              </button>
            </>
          )}
        </div>
      </div>

      {selectionToast && (
        <div className="rounded-lg border border-white/[0.14] bg-[#111114] px-4 py-2.5 text-xs font-medium text-zinc-100">
          {selectionToast}
        </div>
      )}

      {/* Squad RSVP & Selection List */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {visiblePlayers.map((p) => {
          const isChecked = selectedIds.has(p.id);
          const overDebtLimit =
            canSeeDebtAlerts &&
            debtAlertThresholdPence > 0 &&
            p.balancePence <= -debtAlertThresholdPence;
          const isLateDropout =
            cutoffPassed &&
            cutoffMs !== null &&
            p.rsvpStatus === "UNAVAILABLE" &&
            p.rsvpUpdatedIso !== null &&
            new Date(p.rsvpUpdatedIso).getTime() > cutoffMs;
          const posBadge = formatPositionLabel(
            format,
            p.preferredSlot,
            p.preferredGroup
          );

          return (
            <div
              key={p.id}
              className={`flex items-center justify-between gap-3 rounded-lg border p-3.5 transition ${
                isChecked
                  ? "border-white/30 bg-[#111114]"
                  : "border-white/[0.08] bg-[#111114]/65"
              }`}
            >
              <div className="flex min-w-0 items-center gap-3">
                {canManage && (
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => toggleSelected(p.id)}
                    aria-label={`Select ${p.displayName} for matchday squad`}
                    className="h-4 w-4 shrink-0 cursor-pointer rounded border-white/20 bg-[#050507] accent-white"
                  />
                )}

                <JerseyIcon
                  number={p.shirtNumber ?? "—"}
                  primaryHex={primaryKitHex}
                  secondaryHex={secondaryKitHex}
                  kitPattern={kitPattern}
                  size="sm"
                />

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="truncate text-sm font-bold text-white">
                      {getPrimaryPlayerName(p.displayName, p.nickname)}
                    </span>
                    {hasDistinctNickname(p.displayName, p.nickname) && (
                      <span className="truncate text-[11px] text-zinc-400">
                        ({p.displayName})
                      </span>
                    )}
                    <span className="rounded border border-white/[0.08] bg-[#050507] px-1.5 py-0.5 text-[10px] font-bold text-zinc-300">
                      {posBadge}
                    </span>
                    {p.memberType === "GUEST" && (
                      <span className="inline-flex items-center gap-0.5 rounded border border-white/[0.1] bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200">
                        <Sparkles className="h-2.5 w-2.5" />
                        Ringer
                      </span>
                    )}
                    {isLateDropout && (
                      <span className="rounded border border-rose-500/30 bg-rose-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                        Late Dropout
                      </span>
                    )}
                    {!canManage && p.isSelected && (
                      <span className="rounded border border-white/[0.12] bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-bold text-white">
                        Selected
                      </span>
                    )}
                  </div>

                  {p.rsvpNote && (
                    <div className="mt-0.5 truncate text-[11px] italic text-zinc-400">
                      &ldquo;{p.rsvpNote}&rdquo;
                    </div>
                  )}

                  {overDebtLimit && (
                    <div className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400">
                      <AlertTriangle className="h-3 w-3" />
                      Owes {formatPence(Math.abs(p.balancePence))}
                    </div>
                  )}
                </div>
              </div>

              {/* Right side: Manager quick-RSVP buttons OR read-only RSVP badge */}
              {canManage ? (
                <div className="flex shrink-0 items-center gap-1">
                  {(
                    [
                      ["AVAILABLE", Check, "In", "bg-white text-black"],
                      ["MAYBE", HelpCircle, "Maybe", "bg-amber-400 text-black"],
                      ["UNAVAILABLE", X, "Out", "bg-rose-600 text-white"],
                    ] as const
                  ).map(([st, Icon, title, activeCls]) => {
                    const active = p.rsvpStatus === st;
                    const isRowPending = pendingRsvpMemberId === p.id;
                    return (
                      <button
                        key={st}
                        type="button"
                        disabled={isRowPending}
                        onClick={() => handleRsvp(p.id, st)}
                        title={`Mark ${p.displayName} ${title}`}
                        className={`flex h-7 w-7 items-center justify-center rounded-md text-xs transition disabled:cursor-wait disabled:opacity-60 ${
                          active
                            ? activeCls
                            : "border border-white/[0.08] bg-[#050507] text-zinc-500 hover:border-white/20 hover:text-zinc-200"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5" />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="shrink-0 text-xs font-bold">
                  {p.rsvpStatus === "AVAILABLE" ? (
                    <span className="rounded-md bg-white px-2.5 py-1 text-black">
                      In
                    </span>
                  ) : p.rsvpStatus === "MAYBE" ? (
                    <span className="rounded-md border border-amber-400/30 bg-amber-400/15 px-2.5 py-1 text-amber-300">
                      Maybe
                    </span>
                  ) : p.rsvpStatus === "UNAVAILABLE" ? (
                    <span className="rounded-md border border-rose-500/30 bg-rose-500/15 px-2.5 py-1 text-rose-300">
                      Out
                    </span>
                  ) : (
                    <span className="rounded-md border border-white/[0.08] bg-[#050507] px-2.5 py-1 text-zinc-400">
                      No Reply
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Matchday Ringer Modal */}
      {canManage && showRingerModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowRingerModal(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-white/[0.1] bg-[#111114] p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                  Matchday Guest
                </p>
                <h2 className="mt-1 font-display text-2xl font-extrabold uppercase text-white">
                  Add a Ringer
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowRingerModal(false)}
                aria-label="Close add ringer modal"
                className="rounded-lg border border-white/[0.08] bg-[#050507] p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-zinc-400">
              Adds a guest player straight to this matchday as &ldquo;In&rdquo;
              and selected in the squad.
            </p>

            <form
              action={async (fd) => {
                await quickAddMatchdayRingerAction(fd);
                setShowRingerModal(false);
              }}
              className="mt-4 space-y-4"
            >
              <input type="hidden" name="teamId" value={teamId} />
              <input type="hidden" name="teamSlug" value={teamSlug} />
              <input type="hidden" name="fixtureId" value={fixtureId} />

              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Player Name
                </label>
                <input
                  type="text"
                  name="displayName"
                  required
                  autoFocus
                  placeholder="e.g. Danny (Sam's Cousin)"
                  className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-sm text-white placeholder:text-zinc-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Position
                  </label>
                  <select
                    name="preferredSlot"
                    defaultValue={smallSided ? "MID" : "CM"}
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-sm text-white"
                  >
                    {smallSided ? (
                      <>
                        <option value="GK">GK</option>
                        <option value="DEF">DEF</option>
                        <option value="MID">MID</option>
                        <option value="FWD">FWD</option>
                      </>
                    ) : (
                      <>
                        <option value="GK">GK</option>
                        <option value="CB">CB</option>
                        <option value="LB">LB</option>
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

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Shirt # (optional)
                  </label>
                  <input
                    type="number"
                    name="shirtNumber"
                    placeholder="98"
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRingerModal(false)}
                  className="rounded-lg border border-white/[0.1] bg-[#050507] px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
                <SubmitRingerButton />
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
