"use client";

import { useOptimistic, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import {
  Check,
  HelpCircle,
  X,
  MessageCircle,
  Copy,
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
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { formatPence } from "@/lib/money";
import { getPrimaryPlayerName, hasDistinctNickname } from "@/lib/names";
import type {
  KitPattern,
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
  isSelected: boolean;
  balancePence: number;
}

function SubmitRingerButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-amber-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-amber-500 disabled:cursor-wait disabled:opacity-60"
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
  fixtureId,
  opponent,
  kickoffLabel,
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
  fixtureId: string;
  opponent: string;
  kickoffLabel: string;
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
  const [copiedChase, setCopiedChase] = useState(false);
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

  const handleCopyWhatsAppChase = async () => {
    const inNames =
      availableList
        .map((p) => getPrimaryPlayerName(p.displayName, p.nickname))
        .join(", ") || "None yet";
    const maybeNames =
      maybeList
        .map((p) => {
          const name = getPrimaryPlayerName(p.displayName, p.nickname);
          return p.rsvpNote ? `${name} (${p.rsvpNote})` : name;
        })
        .join(", ") || "None";
    const waitingNames =
      unrepliedList
        .map((p) => getPrimaryPlayerName(p.displayName, p.nickname))
        .join(", ") || "Everyone replied!";

    const text =
      `⚽ ${teamName} vs ${opponent}\n📅 ${kickoffLabel}` +
      (rsvpCutoffLabel ? `\n⏰ RSVP Cut-off: ${rsvpCutoffLabel}` : "") +
      `\n\n✅ IN (${availableList.length}): ${inNames}` +
      `\n🤔 MAYBE (${maybeList.length}): ${maybeNames}` +
      `\n⏳ STILL WAITING ON (${unrepliedList.length}): ${waitingNames}` +
      `\n\nLads not replied yet — please update your availability ASAP!`;

    try {
      await navigator.clipboard.writeText(text);
      setCopiedChase(true);
      setTimeout(() => setCopiedChase(false), 2200);
    } catch {
      // clipboard fallback
    }
  };

  return (
    <div className="space-y-6">
      {/* Player's Own Instant RSVP Card */}
      {myPerson && (
        <div className="rounded-lg border border-team-accent/35 bg-gradient-to-r from-team-primary/15 via-slate-900 to-slate-900 p-5">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-team-text">
                Your Matchday Availability
              </div>
              <h3 className="mt-0.5 text-base font-bold text-white">
                Are you available vs {opponent}?
              </h3>
              {myPerson.isSelected && (
                <p className="mt-1 inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-semibold text-sky-300">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  You are selected in the confirmed Matchday Squad!
                </p>
              )}
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <input
                type="text"
                value={myNote}
                onChange={(e) => setMyNote(e.target.value)}
                placeholder="Optional note (e.g. working till 10am)"
                className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 sm:w-60"
              />

              <div className="flex items-center gap-2">
                {(
                  [
                    ["AVAILABLE", "In", "bg-emerald-600 text-white"],
                    ["MAYBE", "Maybe", "bg-amber-500 text-slate-950"],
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
                      className={`rounded-xl px-4 py-2 text-xs font-bold transition disabled:cursor-wait disabled:opacity-70 ${
                        active
                          ? `${activeCls} ring-2 ring-white/40`
                          : "border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700"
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

      {/* Availability Summary + WhatsApp Chaser + Confirm Squad Action */}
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
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                filterMode === mode
                  ? "bg-team-accent text-team-ink"
                  : "border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyWhatsAppChase}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-slate-700"
          >
            {copiedChase ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                Copied Chase List!
              </>
            ) : (
              <>
                <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                Copy WhatsApp Chase Summary
              </>
            )}
          </button>

          {canManage && (
            <>
              <button
                type="button"
                onClick={selectAllAvailable}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Select All &ldquo;In&rdquo;
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleConfirmSelection}
                className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow transition hover:opacity-90 disabled:opacity-60"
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
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200">
          {selectionToast}
        </div>
      )}

      {/* Quick-Add Matchday Guest Ringer (When Short on Numbers!) */}
      {canManage && (
        <form
          action={quickAddMatchdayRingerAction}
          className="flex flex-col gap-3 rounded-lg border border-amber-500/25 bg-amber-950/15 p-4 sm:flex-row sm:items-end"
        >
          <input type="hidden" name="teamId" value={teamId} />
          <input type="hidden" name="teamSlug" value={teamSlug} />
          <input type="hidden" name="fixtureId" value={fixtureId} />

          <div className="flex-1">
            <label className="block text-[11px] font-bold uppercase tracking-wider text-amber-300">
              Short on numbers? Quick-Add a Matchday Guest / Ringer
            </label>
            <input
              type="text"
              name="displayName"
              required
              placeholder="e.g. Danny (Sam's Cousin)"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>

          <div className="w-full sm:w-28">
            <label className="block text-[11px] font-medium text-slate-400">
              Position
            </label>
            <select
              name="preferredSlot"
              defaultValue="CM"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            >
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
            </select>
          </div>

          <div className="w-full sm:w-24">
            <label className="block text-[11px] font-medium text-slate-400">
              Shirt #
            </label>
            <input
              type="number"
              name="shirtNumber"
              placeholder="98"
              className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-white"
            />
          </div>

          <SubmitRingerButton />
        </form>
      )}

      {/* Squad RSVP & Selection List */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        {visiblePlayers.map((p) => {
          const isChecked = selectedIds.has(p.id);
          const overDebtLimit =
            canSeeDebtAlerts &&
            debtAlertThresholdPence > 0 &&
            p.balancePence <= -debtAlertThresholdPence;

          return (
            <div
              key={p.id}
              className={`flex items-center justify-between gap-3 rounded-xl border p-3.5 transition ${
                isChecked
                  ? "border-team-accent/50 bg-slate-900/95"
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
                    className="h-4 w-4 shrink-0 cursor-pointer rounded border-slate-600 bg-slate-950 accent-emerald-500"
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
                      <span className="truncate text-[11px] text-slate-400">
                        ({p.displayName})
                      </span>
                    )}
                    <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-team-text">
                      {p.preferredSlot}
                    </span>
                    {p.memberType === "GUEST" && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                        <Sparkles className="h-2.5 w-2.5" />
                        Ringer
                      </span>
                    )}
                    {!canManage && p.isSelected && (
                      <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold text-sky-300">
                        Selected
                      </span>
                    )}
                  </div>

                  {p.rsvpNote && (
                    <div className="mt-0.5 truncate text-[11px] italic text-slate-400">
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
                      [
                        "AVAILABLE",
                        Check,
                        "In",
                        "bg-emerald-600 text-white",
                      ],
                      [
                        "MAYBE",
                        HelpCircle,
                        "Maybe",
                        "bg-amber-500 text-slate-950",
                      ],
                      [
                        "UNAVAILABLE",
                        X,
                        "Out",
                        "bg-rose-600 text-white",
                      ],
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
                        className={`flex h-7 w-7 items-center justify-center rounded-lg text-xs transition disabled:cursor-wait disabled:opacity-60 ${
                          active
                            ? activeCls
                            : "border border-slate-800 bg-slate-950 text-slate-500 hover:text-slate-200"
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
                    <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-emerald-300">
                      In
                    </span>
                  ) : p.rsvpStatus === "MAYBE" ? (
                    <span className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-amber-300">
                      Maybe
                    </span>
                  ) : p.rsvpStatus === "UNAVAILABLE" ? (
                    <span className="rounded-lg bg-rose-500/15 px-2.5 py-1 text-rose-300">
                      Out
                    </span>
                  ) : (
                    <span className="rounded-lg bg-slate-800 px-2.5 py-1 text-slate-400">
                      No Reply
                    </span>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
