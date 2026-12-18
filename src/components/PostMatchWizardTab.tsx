"use client";

import React, { useState, useTransition } from "react";
import Link from "next/link";
import {
  Trophy,
  Award,
  Save,
  Gavel,
  AlertTriangle,
  CheckCircle2,
  Lock,
  Sparkles,
  Link2,
  Check,
} from "lucide-react";
import {
  castMotmVoteAction,
  ensureMotmPollTokenAction,
  manageMotmPollAction,
  savePostMatchReportAction,
  type PostMatchAppearanceRowInput,
} from "@/app/actions/post-match";
import {
  POSITION_SLOTS_BY_GROUP,
  derivePositionGroup,
  formatPositionLabel,
} from "@/lib/formats";
import { formatPence } from "@/lib/money";
import { getPrimaryPlayerName, hasDistinctNickname } from "@/lib/names";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import type {
  AppearanceType,
  KitPattern,
  MatchFeeMode,
  MatchFormat,
} from "@prisma/client";

export interface PostMatchInitialRow {
  squadMemberId: string;
  displayName: string;
  nickname?: string | null;
  shirtNumber: number | null;
  preferredSlot: string;
  appearanceType: "NONE" | AppearanceType;
  startingSlot: string;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheet: boolean;
  yellowCards: number;
  redCards: number;
  sinBins: number;
  isMotm: boolean;
}

export interface MotmPollStateData {
  pollOpen: boolean;
  pollClosesIso: string | null;
  motmPollToken: string | null;
  winnerMemberId: string | null;
  myVotedCandidateId: string | null;
  voteCountsByMemberId: Record<string, number>;
  totalVotes: number;
  eligibleCandidateIds: string[];
}

const ALL_SLOTS = [
  ...POSITION_SLOTS_BY_GROUP.GK,
  ...POSITION_SLOTS_BY_GROUP.DEF,
  ...POSITION_SLOTS_BY_GROUP.MID,
  ...POSITION_SLOTS_BY_GROUP.FWD,
];

export function PostMatchWizardTab({
  teamId,
  teamSlug,
  teamName,
  format,
  opponent,
  fixtureId,
  durationMins,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  initialTeamGoals,
  initialOpponentGoals,
  defaultFeeMode,
  defaultNoShowFinePence,
  initialRows,
  motmState,
  myMemberId,
  canManage,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  format: MatchFormat;
  opponent: string;
  fixtureId: string;
  durationMins: number;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  initialTeamGoals: number | null;
  initialOpponentGoals: number | null;
  defaultFeeMode: MatchFeeMode;
  defaultNoShowFinePence: number | null;
  initialRows: PostMatchInitialRow[];
  motmState: MotmPollStateData;
  myMemberId: string | null;
  canManage: boolean;
}) {
  const isPollEffectivelyOpen =
    motmState.pollOpen &&
    (!motmState.pollClosesIso ||
      new Date(motmState.pollClosesIso).getTime() > Date.now());
  const isPollExpired =
    motmState.pollOpen &&
    Boolean(motmState.pollClosesIso) &&
    new Date(motmState.pollClosesIso!).getTime() <= Date.now();

  const [teamGoals, setTeamGoals] = useState<number>(initialTeamGoals ?? 0);
  const [opponentGoals, setOpponentGoals] = useState<number>(
    initialOpponentGoals ?? 0
  );
  const [rows, setRows] = useState<PostMatchInitialRow[]>(initialRows);
  const [autoGenerateFees, setAutoGenerateFees] = useState(true);
  const [feeMode, setFeeMode] = useState<MatchFeeMode>(defaultFeeMode);
  const [applyNoShowFines, setApplyNoShowFines] = useState(true);
  const [openMotmPoll, setOpenMotmPoll] = useState(
    !isPollEffectivelyOpen && !motmState.winnerMemberId
  );
  const [motmPollHours, setMotmPollHours] = useState(24);
  const [overrideWinnerId, setOverrideWinnerId] = useState(
    motmState.winnerMemberId ?? ""
  );
  const [pollToken, setPollToken] = useState<string | null>(
    motmState.motmPollToken
  );
  const [copiedPollLink, setCopiedPollLink] = useState(false);
  const [toast, setToast] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  const updateRow = (
    memberId: string,
    patch: Partial<PostMatchInitialRow>
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.squadMemberId === memberId ? { ...r, ...patch } : r))
    );
  };

  const handleOpponentGoalsChange = (val: number) => {
    const safe = Math.max(0, val);
    setOpponentGoals(safe);
    // Auto-toggle clean sheet for GK & DEF starters/subs when opponent goals === 0
    if (safe === 0) {
      setRows((prev) =>
        prev.map((r) => {
          const grp = derivePositionGroup(r.startingSlot);
          if (
            (r.appearanceType === "STARTER" ||
              r.appearanceType === "SUB_PLAYED") &&
            (grp === "GK" || grp === "DEF")
          ) {
            return { ...r, cleanSheet: true };
          }
          return r;
        })
      );
    } else {
      setRows((prev) => prev.map((r) => ({ ...r, cleanSheet: false })));
    }
  };

  const handleSavePostMatch = () => {
    const activeRows: PostMatchAppearanceRowInput[] = rows
      .filter((r) => r.appearanceType !== "NONE")
      .map((r) => ({
        squadMemberId: r.squadMemberId,
        appearanceType: r.appearanceType as AppearanceType,
        startingSlot: r.startingSlot,
        minutesPlayed: r.minutesPlayed,
        goals: r.goals,
        assists: r.assists,
        cleanSheet: r.cleanSheet,
        yellowCards: r.yellowCards,
        redCards: r.redCards,
        sinBins: r.sinBins,
      }));

    startTransition(async () => {
      const res = await savePostMatchReportAction({
        teamId,
        teamSlug,
        fixtureId,
        teamGoals,
        opponentGoals,
        autoGenerateFees,
        feeModeOverride: feeMode,
        applyNoShowFines,
        openMotmPoll,
        motmPollHours,
        rows: activeRows,
      });
      setToast(
        res.error
          ? { type: "error", text: res.error }
          : res.success
          ? { type: "ok", text: res.success }
          : null
      );
    });
  };

  const handleVoteMotm = (candidateId: string) => {
    startTransition(async () => {
      const res = await castMotmVoteAction(
        teamId,
        teamSlug,
        fixtureId,
        candidateId
      );
      setToast(
        res.error
          ? { type: "error", text: res.error }
          : res.success
          ? { type: "ok", text: res.success }
          : null
      );
    });
  };

  const handleMotmAdmin = (
    action: "OPEN" | "CLOSE_AND_AWARD" | "OVERRIDE_WINNER"
  ) => {
    startTransition(async () => {
      const res = await manageMotmPollAction({
        teamId,
        teamSlug,
        fixtureId,
        action,
        hours: motmPollHours,
        overrideMemberId: overrideWinnerId || undefined,
      });
      if ("motmPollToken" in res && res.motmPollToken) {
        setPollToken(res.motmPollToken);
      }
      setToast(
        res.error
          ? { type: "error", text: res.error }
          : res.success
          ? { type: "ok", text: res.success }
          : null
      );
    });
  };

  const handleCopyMotmPollLink = async () => {
    let activeToken = pollToken;
    if (!activeToken) {
      const res = await ensureMotmPollTokenAction(teamId, teamSlug, fixtureId);
      if (res.error || !res.token) {
        setToast({
          type: "error",
          text: res.error ?? "Could not generate MOTM poll link.",
        });
        return;
      }
      activeToken = res.token;
      setPollToken(activeToken);
    }

    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost:3000";
    const pollUrl = `${origin}/poll/motm/${activeToken}`;
    const scorePart =
      initialTeamGoals !== null && initialOpponentGoals !== null
        ? ` (${initialTeamGoals}–${initialOpponentGoals})`
        : "";
    const msg =
      `🏆 *Man of the Match Poll*\n` +
      `${teamName} vs ${opponent}${scorePart}\n\n` +
      `Cast your anonymous MOTM vote here (no login needed):\n${pollUrl}`;

    try {
      await navigator.clipboard.writeText(msg);
      setCopiedPollLink(true);
      setTimeout(() => setCopiedPollLink(false), 2200);
    } catch {
      setToast({ type: "ok", text: `MOTM link: ${pollUrl}` });
    }
  };

  const eligibleIdSet = new Set(motmState.eligibleCandidateIds);
  const eligibleMotmCandidates =
    eligibleIdSet.size > 0
      ? rows.filter((r) => eligibleIdSet.has(r.squadMemberId))
      : rows.filter(
          (r) =>
            r.appearanceType === "STARTER" || r.appearanceType === "SUB_PLAYED"
        );

  const maxCandidateVotes = eligibleMotmCandidates.reduce((max, c) => {
    const v = motmState.voteCountsByMemberId[c.squadMemberId] ?? 0;
    return v > max ? v : max;
  }, 0);
  const tiedLeaderIds = new Set(
    maxCandidateVotes > 0
      ? eligibleMotmCandidates
          .filter(
            (c) =>
              (motmState.voteCountsByMemberId[c.squadMemberId] ?? 0) ===
              maxCandidateVotes
          )
          .map((c) => c.squadMemberId)
      : []
  );
  const hasTieForFirst = tiedLeaderIds.size > 1;

  const winnerRow = rows.find(
    (r) => r.squadMemberId === motmState.winnerMemberId
  );
  const noShowCount = rows.filter((r) => r.appearanceType === "NO_SHOW").length;

  return (
    <div className="space-y-6">
      {toast && (
        <div
          className={`rounded-lg border px-4 py-3 text-xs font-semibold ${
            toast.type === "error"
              ? "border-rose-500/40 bg-rose-500/10 text-rose-200"
              : "border-white/[0.14] bg-[#111114] text-zinc-100"
          }`}
        >
          {toast.text}
        </div>
      )}

      {/* SQUAD MOTM POLL CARD (Visible to both Players & Managers) */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#050507] text-white">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-white">
                Man of the Match (MOTM) Poll
              </h2>
              <p className="text-xs text-zinc-400">
                {isPollEffectivelyOpen
                  ? `Voting is OPEN (${motmState.totalVotes} vote${
                      motmState.totalVotes === 1 ? "" : "s"
                    } cast)`
                  : winnerRow
                  ? `Official MOTM: #${winnerRow.shirtNumber ?? "—"} ${getPrimaryPlayerName(
                      winnerRow.displayName,
                      winnerRow.nickname
                    )}`
                  : isPollExpired
                  ? `Voting window closed (${motmState.totalVotes} vote${
                      motmState.totalVotes === 1 ? "" : "s"
                    } cast — ready to award)`
                  : "Poll not opened yet — open below after full-time"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isPollEffectivelyOpen || pollToken) && (
              <button
                type="button"
                disabled={isPending}
                onClick={handleCopyMotmPollLink}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white disabled:opacity-50"
              >
                {copiedPollLink ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-white" />
                    Copied Poll Link
                  </>
                ) : (
                  <>
                    <Link2 className="h-3.5 w-3.5 text-zinc-400" />
                    Copy MOTM Poll Link
                  </>
                )}
              </button>
            )}

            {canManage &&
              (!isPollEffectivelyOpen ? (
                <>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleMotmAdmin("OPEN")}
                    className="rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {isPollExpired
                      ? `Reopen Poll (${motmPollHours}h)`
                      : `Open Squad Poll (${motmPollHours}h)`}
                  </button>
                  {isPollExpired && !winnerRow && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleMotmAdmin("CLOSE_AND_AWARD")}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-white/[0.06] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/[0.12] disabled:opacity-50"
                    >
                      <Lock className="h-3.5 w-3.5" />
                      Crown Winner
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleMotmAdmin("CLOSE_AND_AWARD")}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-50"
                >
                  <Lock className="h-3.5 w-3.5" />
                  Close Poll & Crown Winner
                </button>
              ))}
          </div>
        </div>

        {/* Tied Leaders Callout */}
        {canManage && hasTieForFirst && !winnerRow && (
          <div className="mt-3 flex items-center gap-2 rounded-lg border border-white/[0.14] bg-[#050507] px-3.5 py-2.5 text-xs text-zinc-200">
            <AlertTriangle className="h-4 w-4 shrink-0 text-white" />
            <span>
              <strong className="text-white">
                Tied for 1st ({maxCandidateVotes} votes each):
              </strong>{" "}
              {eligibleMotmCandidates
                .filter((c) => tiedLeaderIds.has(c.squadMemberId))
                .map((c) => getPrimaryPlayerName(c.displayName, c.nickname))
                .join(", ")}
              . Use Manager Override below to break the tie.
            </span>
          </div>
        )}

        {/* Voting Grid when Poll is Effectively Open */}
        {isPollEffectivelyOpen && eligibleMotmCandidates.length > 0 && (
          <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {eligibleMotmCandidates.map((c) => {
              const isSelf = myMemberId === c.squadMemberId;
              const isMyVote =
                motmState.myVotedCandidateId === c.squadMemberId;
              const votes = motmState.voteCountsByMemberId[c.squadMemberId] ?? 0;
              const isTiedLeader =
                canManage && hasTieForFirst && tiedLeaderIds.has(c.squadMemberId);

              return (
                <button
                  key={c.squadMemberId}
                  type="button"
                  disabled={isSelf || isPending}
                  onClick={() => handleVoteMotm(c.squadMemberId)}
                  className={`flex items-center justify-between rounded-lg border p-2.5 text-left transition ${
                    isMyVote
                      ? "border-white bg-white text-black"
                      : isTiedLeader
                      ? "border-white/40 bg-[#050507] text-white"
                      : "border-white/[0.08] bg-[#050507] text-white hover:border-white/25"
                  } ${isSelf ? "cursor-not-allowed opacity-50" : ""}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <JerseyIcon
                      number={c.shirtNumber ?? "—"}
                      primaryHex={primaryKitHex}
                      secondaryHex={secondaryKitHex}
                      kitPattern={kitPattern}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <div
                        className={`truncate text-xs font-bold ${
                          isMyVote ? "text-black" : "text-white"
                        }`}
                      >
                        {getPrimaryPlayerName(c.displayName, c.nickname)}
                      </div>
                      <div
                        className={`text-[10px] ${
                          isMyVote ? "text-zinc-700" : "text-zinc-400"
                        }`}
                      >
                        {formatPositionLabel(format, c.startingSlot)}
                        {c.goals > 0 ? ` · ${c.goals}G` : ""}
                        {c.assists > 0 ? ` · ${c.assists}A` : ""}
                        {isSelf ? " · (Can't vote self)" : ""}
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    {isMyVote && (
                      <span className="block text-[10px] font-bold text-black">
                        Your Vote
                      </span>
                    )}
                    {isTiedLeader && !isMyVote && (
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-white">
                        Tied
                      </span>
                    )}
                    {canManage && (
                      <span
                        className={`text-[11px] font-bold num ${
                          isMyVote ? "text-zinc-800" : "text-zinc-300"
                        }`}
                      >
                        {votes} vote{votes === 1 ? "" : "s"}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {/* Manager MOTM Override / Tie-Breaker */}
        {canManage && eligibleMotmCandidates.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3 text-xs">
            <span className="text-zinc-400">
              Manager Override / Tie-Breaker:
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={overrideWinnerId}
                onChange={(e) => setOverrideWinnerId(e.target.value)}
                className="rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-1.5 text-xs text-white"
              >
                <option value="">Select MOTM winner...</option>
                {eligibleMotmCandidates.map((c) => {
                  const vCount =
                    motmState.voteCountsByMemberId[c.squadMemberId] ?? 0;
                  const tiedTag =
                    hasTieForFirst && tiedLeaderIds.has(c.squadMemberId)
                      ? " [TIED]"
                      : "";
                  return (
                    <option key={c.squadMemberId} value={c.squadMemberId}>
                      #{c.shirtNumber ?? "—"}{" "}
                      {getPrimaryPlayerName(c.displayName, c.nickname)} (
                      {vCount} vote{vCount === 1 ? "" : "s"}){tiedTag}
                    </option>
                  );
                })}
              </select>
              <button
                type="button"
                disabled={!overrideWinnerId || isPending}
                onClick={() => handleMotmAdmin("OVERRIDE_WINNER")}
                className="rounded-lg border border-white/[0.14] bg-white/[0.06] px-3 py-1.5 font-bold text-white transition hover:bg-white/[0.12] disabled:opacity-50"
              >
                Award MOTM Override
              </button>
            </div>
          </div>
        )}
      </div>

      {/* POST-MATCH SCORE, POSITION STATS & FEE RECONCILIATION WIZARD */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-slate-800 pb-5 lg:flex-row lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-team-text">
              <Trophy className="h-4 w-4" />
              60-Second Post-Match Admin Wizard
            </div>
            <h2 className="mt-1 text-xl font-black text-white">
              Final Score, Position Stats & Auto-Fee Reconciliation
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Finalized position slots (GK / DEF / MID / FWD) feed directly into
              the Position-Filtered Stats Hub.
            </p>
          </div>

          {/* Scoreboard Inputs */}
          <div className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950 px-4 py-3">
            <div className="text-right">
              <div className="max-w-[110px] truncate text-xs font-bold text-white">
                {teamName}
              </div>
              <div className="text-[10px] text-team-text">Us</div>
            </div>
            <input
              type="number"
              min={0}
              disabled={!canManage}
              value={teamGoals}
              onChange={(e) => setTeamGoals(Math.max(0, Number(e.target.value) || 0))}
              className="w-14 rounded-xl border border-slate-700 bg-slate-900 py-2 text-center text-xl font-black text-white"
            />
            <span className="text-lg font-black text-slate-500">–</span>
            <input
              type="number"
              min={0}
              disabled={!canManage}
              value={opponentGoals}
              onChange={(e) =>
                handleOpponentGoalsChange(Number(e.target.value) || 0)
              }
              className="w-14 rounded-xl border border-slate-700 bg-slate-900 py-2 text-center text-xl font-black text-white"
            />
            <div>
              <div className="max-w-[110px] truncate text-xs font-bold text-white">
                {opponent}
              </div>
              <div className="text-[10px] text-slate-400">Opponent</div>
            </div>
          </div>
        </div>

        {/* No-Show Fee Voiding Alert */}
        {noShowCount > 0 && canManage && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>{noShowCount} No-Show swap(s):</strong> Pending match
                fee automatically voided / reassigned to replacement.
              </span>
            </div>
            {defaultNoShowFinePence !== null && (
              <label className="inline-flex items-center gap-2 font-bold text-white">
                <input
                  type="checkbox"
                  checked={applyNoShowFines}
                  onChange={(e) => setApplyNoShowFines(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900"
                />
                Apply No-Show Fine ({formatPence(defaultNoShowFinePence)})
              </label>
            )}
          </div>
        )}

        {/* Per-Player Stats & Finalized Position Table */}
        <div className="mt-5 space-y-2.5">
          {rows.map((r) => {
            const played =
              r.appearanceType === "STARTER" ||
              r.appearanceType === "SUB_PLAYED";
            const isNoShow = r.appearanceType === "NO_SHOW";

            return (
              <div
                key={r.squadMemberId}
                className={`rounded-xl border p-3.5 transition ${
                  isNoShow
                    ? "border-rose-500/35 bg-rose-950/15"
                    : r.appearanceType === "NONE"
                    ? "border-slate-800/70 bg-slate-950/40 opacity-65"
                    : "border-slate-800 bg-slate-950/85"
                }`}
              >
                <div className="flex flex-col justify-between gap-3 xl:flex-row xl:items-center">
                  <div className="flex items-center gap-3">
                    <JerseyIcon
                      number={r.shirtNumber ?? "—"}
                      primaryHex={primaryKitHex}
                      secondaryHex={secondaryKitHex}
                      kitPattern={kitPattern}
                      size="sm"
                    />
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-white">
                          {getPrimaryPlayerName(r.displayName, r.nickname)}
                        </span>
                        {hasDistinctNickname(r.displayName, r.nickname) && (
                          <span className="text-xs text-slate-400">
                            ({r.displayName})
                          </span>
                        )}
                        {r.isMotm && (
                          <span className="inline-flex items-center gap-1 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                            <Sparkles className="h-2.5 w-2.5" />
                            MOTM
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <select
                          disabled={!canManage}
                          value={r.appearanceType}
                          onChange={(e) => {
                            const nextType = e.target.value as
                              | "NONE"
                              | AppearanceType;
                            updateRow(r.squadMemberId, {
                              appearanceType: nextType,
                              minutesPlayed:
                                nextType === "STARTER"
                                  ? durationMins
                                  : nextType === "SUB_PLAYED"
                                  ? Math.round(durationMins / 3)
                                  : 0,
                            });
                          }}
                          className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-white"
                        >
                          <option value="NONE">Off Sheet</option>
                          <option value="STARTER">Starter</option>
                          <option value="SUB_PLAYED">Sub Played</option>
                          <option value="UNUSED_SUB">Unused Sub</option>
                          <option value="NO_SHOW">No-Show (Void Fee)</option>
                        </select>

                        {r.appearanceType !== "NONE" && !isNoShow && (
                          <select
                            disabled={!canManage}
                            value={r.startingSlot}
                            onChange={(e) =>
                              updateRow(r.squadMemberId, {
                                startingSlot: e.target.value,
                              })
                            }
                            aria-label={`Finalized position for ${r.displayName}`}
                            className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] font-bold text-team-text"
                          >
                            {ALL_SLOTS.map((sl) => (
                              <option key={sl} value={sl}>
                                {sl} ({derivePositionGroup(sl)})
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Numeric Stat Steppers */}
                  {played && (
                    <div className="flex flex-wrap items-center gap-2.5 text-[11px]">
                      <label className="flex flex-col items-center">
                        <span className="text-slate-400">Mins</span>
                        <input
                          type="number"
                          min={0}
                          max={120}
                          disabled={!canManage}
                          value={r.minutesPlayed}
                          onChange={(e) =>
                            updateRow(r.squadMemberId, {
                              minutesPlayed: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            })
                          }
                          className="mt-0.5 w-14 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
                        />
                      </label>

                      <label className="flex flex-col items-center">
                        <span className="text-emerald-400">Goals</span>
                        <input
                          type="number"
                          min={0}
                          disabled={!canManage}
                          value={r.goals}
                          onChange={(e) =>
                            updateRow(r.squadMemberId, {
                              goals: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="mt-0.5 w-12 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
                        />
                      </label>

                      <label className="flex flex-col items-center">
                        <span className="text-sky-400">Assists</span>
                        <input
                          type="number"
                          min={0}
                          disabled={!canManage}
                          value={r.assists}
                          onChange={(e) =>
                            updateRow(r.squadMemberId, {
                              assists: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="mt-0.5 w-12 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
                        />
                      </label>

                      <label className="flex flex-col items-center">
                        <span className="text-amber-300">Yellow</span>
                        <input
                          type="number"
                          min={0}
                          max={2}
                          disabled={!canManage}
                          value={r.yellowCards}
                          onChange={(e) =>
                            updateRow(r.squadMemberId, {
                              yellowCards: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            })
                          }
                          className="mt-0.5 w-12 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
                        />
                      </label>

                      <label className="flex flex-col items-center">
                        <span className="text-purple-300">Sin-Bin</span>
                        <input
                          type="number"
                          min={0}
                          max={2}
                          disabled={!canManage}
                          value={r.sinBins}
                          onChange={(e) =>
                            updateRow(r.squadMemberId, {
                              sinBins: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="mt-0.5 w-12 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
                        />
                      </label>

                      <label className="flex flex-col items-center">
                        <span className="text-rose-400">Red</span>
                        <input
                          type="number"
                          min={0}
                          max={1}
                          disabled={!canManage}
                          value={r.redCards}
                          onChange={(e) =>
                            updateRow(r.squadMemberId, {
                              redCards: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            })
                          }
                          className="mt-0.5 w-12 rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-1 text-center font-bold text-white"
                        />
                      </label>

                      <label className="flex flex-col items-center px-1">
                        <span className="text-slate-400">CS</span>
                        <input
                          type="checkbox"
                          disabled={!canManage}
                          checked={r.cleanSheet}
                          onChange={(e) =>
                            updateRow(r.squadMemberId, {
                              cleanSheet: e.target.checked,
                            })
                          }
                          className="mt-2 h-4 w-4 rounded border-slate-600 bg-slate-900 accent-emerald-500"
                        />
                      </label>
                    </div>
                  )}

                  {isNoShow && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Pending Fee Auto-Voided
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom Wizard Actions: Auto-Fees + Open MOTM + Save + Jump to Dump Fines */}
        {canManage && (
          <div className="mt-6 flex flex-col justify-between gap-4 border-t border-slate-800 pt-5 lg:flex-row lg:items-center">
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={autoGenerateFees}
                  onChange={(e) => setAutoGenerateFees(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900"
                />
                Auto-post Match Fees:
              </label>

              {autoGenerateFees && (
                <select
                  value={feeMode}
                  onChange={(e) => setFeeMode(e.target.value as MatchFeeMode)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  <option value="FLAT_MATCH_FEE">Flat Match Fee</option>
                  <option value="TIERED_APPEARANCE">Starter / Sub Tiers</option>
                  <option value="PITCH_COST_SPLIT">Pitch-Cost Splitter</option>
                </select>
              )}

              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={openMotmPoll}
                  onChange={(e) => setOpenMotmPoll(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900"
                />
                Open Squad MOTM Poll ({motmPollHours}h)
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={`/teams/${teamSlug}/finances?fixtureId=${fixtureId}&tab=fines`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-purple-500/40 bg-purple-500/15 px-4 py-2.5 text-xs font-bold text-purple-200 hover:bg-purple-500/25"
              >
                <Gavel className="h-3.5 w-3.5" />
                Dump Match Fines
              </Link>

              <button
                type="button"
                disabled={isPending}
                onClick={handleSavePostMatch}
                className="inline-flex items-center gap-2 rounded-xl bg-team-accent px-5 py-2.5 text-xs font-bold text-team-ink shadow transition hover:opacity-90 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {isPending
                  ? "Saving Report..."
                  : "Save Final Score, Stats & Fees"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
