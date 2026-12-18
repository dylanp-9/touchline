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
  ChevronDown,
  Minus,
  Plus,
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
  isSmallSidedFormat,
} from "@/lib/formats";
import { formatPence } from "@/lib/money";
import { getPrimaryPlayerName, hasDistinctNickname } from "@/lib/names";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { FullTimeCardExporter } from "@/components/FullTimeCardExporter";
import type {
  AppearanceType,
  KitPattern,
  MatchFeeMode,
  MatchFormat,
  PositionGroup,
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

const SMALL_SIDED_POSITION_OPTIONS: Array<{
  group: PositionGroup;
  slot: string;
  label: string;
}> = [
  { group: "GK", slot: "GK", label: "GK" },
  { group: "DEF", slot: "CB", label: "DEF" },
  { group: "MID", slot: "CM", label: "MID" },
  { group: "FWD", slot: "ST", label: "FWD" },
];

function sanitizeNumericString(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits === "") return "";
  return String(parseInt(digits, 10));
}

function parseScoreString(val: string): number {
  if (val.trim() === "") return 0;
  const parsed = parseInt(val, 10);
  return Number.isNaN(parsed) ? 0 : Math.max(0, parsed);
}

export function PostMatchWizardTab({
  teamId,
  teamSlug,
  teamName,
  clubName,
  format,
  opponent,
  competitionName,
  venueType,
  kickoffLabel,
  fixtureId,
  durationMins,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  badgeDataUrl,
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
  clubName?: string;
  format: MatchFormat;
  opponent: string;
  competitionName?: string;
  venueType?: string;
  kickoffLabel?: string;
  fixtureId: string;
  durationMins: number;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  badgeDataUrl?: string | null;
  initialTeamGoals: number | null;
  initialOpponentGoals: number | null;
  defaultFeeMode: MatchFeeMode;
  defaultNoShowFinePence: number | null;
  initialRows: PostMatchInitialRow[];
  motmState: MotmPollStateData;
  myMemberId: string | null;
  canManage: boolean;
}) {
  const isSmallSided = isSmallSidedFormat(format);

  const isPollEffectivelyOpen =
    motmState.pollOpen &&
    (!motmState.pollClosesIso ||
      new Date(motmState.pollClosesIso).getTime() > Date.now());
  const isPollExpired =
    motmState.pollOpen &&
    Boolean(motmState.pollClosesIso) &&
    new Date(motmState.pollClosesIso!).getTime() <= Date.now();

  const [teamGoalsInput, setTeamGoalsInput] = useState<string>(
    initialTeamGoals !== null ? String(initialTeamGoals) : "0"
  );
  const [opponentGoalsInput, setOpponentGoalsInput] = useState<string>(
    initialOpponentGoals !== null ? String(initialOpponentGoals) : "0"
  );
  const [hasSavedScore, setHasSavedScore] = useState<boolean>(
    initialTeamGoals !== null && initialOpponentGoals !== null
  );

  // If fresh unsaved fixture starting at 0 opponent goals, auto-tick CS for GK/DEF starters/subs
  const [rows, setRows] = useState<PostMatchInitialRow[]>(() => {
    if (initialOpponentGoals !== null) return initialRows;
    return initialRows.map((r) => {
      const grp = derivePositionGroup(r.startingSlot);
      if (
        (r.appearanceType === "STARTER" || r.appearanceType === "SUB_PLAYED") &&
        (grp === "GK" || grp === "DEF")
      ) {
        return { ...r, cleanSheet: true };
      }
      return r;
    });
  });

  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [autoGenerateFees, setAutoGenerateFees] = useState(true);
  const [feeMode, setFeeMode] = useState<MatchFeeMode>(defaultFeeMode);
  const [applyNoShowFines, setApplyNoShowFines] = useState(true);
  const [openMotmPoll, setOpenMotmPoll] = useState(
    !isPollEffectivelyOpen && !motmState.winnerMemberId
  );
  const [motmPollHours] = useState(24);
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

  const parsedTeamGoals = parseScoreString(teamGoalsInput);
  const parsedOpponentGoals = parseScoreString(opponentGoalsInput);

  const toggleRowDetails = (memberId: string) => {
    setExpandedIds((prev) => ({ ...prev, [memberId]: !prev[memberId] }));
  };

  const updateRow = (
    memberId: string,
    patch: Partial<PostMatchInitialRow>
  ) => {
    setRows((prev) =>
      prev.map((r) => (r.squadMemberId === memberId ? { ...r, ...patch } : r))
    );
  };

  const applyOpponentGoalsAutoCleanSheet = (nextVal: number) => {
    if (nextVal === 0) {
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

  const handleTeamGoalsInputChange = (raw: string) => {
    setTeamGoalsInput(sanitizeNumericString(raw));
  };

  const handleStepTeamGoals = (delta: number) => {
    const next = Math.max(0, parsedTeamGoals + delta);
    setTeamGoalsInput(String(next));
  };

  const handleOpponentGoalsInputChange = (raw: string) => {
    const sanitized = sanitizeNumericString(raw);
    setOpponentGoalsInput(sanitized);
    if (sanitized !== "") {
      applyOpponentGoalsAutoCleanSheet(parseScoreString(sanitized));
    }
  };

  const handleStepOpponentGoals = (delta: number) => {
    const next = Math.max(0, parsedOpponentGoals + delta);
    setOpponentGoalsInput(String(next));
    applyOpponentGoalsAutoCleanSheet(next);
  };

  const handleSavePostMatch = () => {
    const finalTeamGoals = parsedTeamGoals;
    const finalOpponentGoals = parsedOpponentGoals;
    setTeamGoalsInput(String(finalTeamGoals));
    setOpponentGoalsInput(String(finalOpponentGoals));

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
        teamGoals: finalTeamGoals,
        opponentGoals: finalOpponentGoals,
        autoGenerateFees,
        feeModeOverride: feeMode,
        applyNoShowFines,
        openMotmPoll,
        motmPollHours,
        rows: activeRows,
      });
      if (!res.error) {
        setHasSavedScore(true);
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
    const scorePart = hasSavedScore
      ? ` (${parsedTeamGoals}–${parsedOpponentGoals})`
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

  const taggedGoals = rows
    .filter(
      (r) => r.appearanceType === "STARTER" || r.appearanceType === "SUB_PLAYED"
    )
    .reduce((sum, r) => sum + r.goals, 0);

  const goalscorers = rows
    .filter(
      (r) =>
        (r.appearanceType === "STARTER" || r.appearanceType === "SUB_PLAYED") &&
        r.goals > 0
    )
    .map((r) => ({
      name: getPrimaryPlayerName(r.displayName, r.nickname),
      goals: r.goals,
    }));

  const motmWinnerName = winnerRow
    ? getPrimaryPlayerName(winnerRow.displayName, winnerRow.nickname)
    : null;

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
                  ? `Official MOTM: ${
                      winnerRow.shirtNumber != null
                        ? `#${winnerRow.shirtNumber} `
                        : ""
                    }${getPrimaryPlayerName(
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
                      number={c.shirtNumber ?? ""}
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
                      {c.shirtNumber != null ? `#${c.shirtNumber} ` : ""}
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
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4 sm:p-6">
        <div className="flex flex-col gap-4 border-b border-white/[0.08] pb-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                <Trophy className="h-3.5 w-3.5 text-white" />
                Post-Match Report
              </div>
              <h2 className="mt-1 text-lg font-black tracking-tight text-white sm:text-xl">
                Final Score, Stats & Auto-Fees
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Tap goals & assists below. Expand Details for cards, minutes,
                position, and clean sheets.
              </p>
            </div>

            {hasSavedScore && (
              <FullTimeCardExporter
                teamName={teamName}
                teamSlug={teamSlug}
                clubName={clubName}
                opponent={opponent}
                format={format}
                competitionName={competitionName}
                venueType={venueType}
                kickoffLabel={kickoffLabel}
                primaryKitHex={primaryKitHex}
                secondaryKitHex={secondaryKitHex}
                kitPattern={kitPattern}
                badgeDataUrl={badgeDataUrl}
                teamGoals={parsedTeamGoals}
                opponentGoals={parsedOpponentGoals}
                goalscorers={goalscorers}
                motmName={motmWinnerName}
              />
            )}
          </div>

          {/* 2-Column Stacked Scoreboard Header */}
          <div className="rounded-lg border border-white/[0.08] bg-[#050507] p-4">
            <div className="grid grid-cols-2 gap-3 sm:gap-5">
              {/* Our Team Column */}
              <div className="flex min-w-0 flex-col items-center text-center">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                  Us
                </div>
                <div className="mt-0.5 line-clamp-2 w-full break-words text-xs font-extrabold text-white sm:text-sm">
                  {teamName}
                </div>
                <div className="mt-2.5 flex items-center gap-1.5">
                  {canManage && (
                    <button
                      type="button"
                      aria-label="Decrease team goals"
                      onClick={() => handleStepTeamGoals(-1)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#111114] text-zinc-300 transition hover:border-white/25 hover:text-white active:scale-95"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    aria-label={`${teamName} goals`}
                    disabled={!canManage}
                    value={teamGoalsInput}
                    placeholder="0"
                    onChange={(e) => handleTeamGoalsInputChange(e.target.value)}
                    className="h-10 w-14 rounded-lg border border-white/[0.14] bg-[#111114] text-center text-xl font-black text-white tabular-nums placeholder:text-zinc-600 focus:border-white focus:outline-none disabled:opacity-75"
                  />
                  {canManage && (
                    <button
                      type="button"
                      aria-label="Increase team goals"
                      onClick={() => handleStepTeamGoals(1)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#111114] text-zinc-300 transition hover:border-white/25 hover:text-white active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Opponent Column */}
              <div className="flex min-w-0 flex-col items-center border-l border-white/[0.08] pl-3 text-center sm:pl-5">
                <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                  Opponent
                </div>
                <div className="mt-0.5 line-clamp-2 w-full break-words text-xs font-extrabold text-zinc-200 sm:text-sm">
                  {opponent}
                </div>
                <div className="mt-2.5 flex items-center gap-1.5">
                  {canManage && (
                    <button
                      type="button"
                      aria-label="Decrease opponent goals"
                      onClick={() => handleStepOpponentGoals(-1)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#111114] text-zinc-300 transition hover:border-white/25 hover:text-white active:scale-95"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    aria-label={`${opponent} goals`}
                    disabled={!canManage}
                    value={opponentGoalsInput}
                    placeholder="0"
                    onChange={(e) =>
                      handleOpponentGoalsInputChange(e.target.value)
                    }
                    className="h-10 w-14 rounded-lg border border-white/[0.14] bg-[#111114] text-center text-xl font-black text-white tabular-nums placeholder:text-zinc-600 focus:border-white focus:outline-none disabled:opacity-75"
                  />
                  {canManage && (
                    <button
                      type="button"
                      aria-label="Increase opponent goals"
                      onClick={() => handleStepOpponentGoals(1)}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#111114] text-zinc-300 transition hover:border-white/25 hover:text-white active:scale-95"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Live Goals Tagged Tally */}
            <div className="mt-3.5 flex items-center justify-center gap-2 border-t border-white/[0.06] pt-2.5 text-[11px]">
              <span
                className={`font-semibold tabular-nums ${
                  taggedGoals > parsedTeamGoals
                    ? "text-amber-300"
                    : taggedGoals === parsedTeamGoals && parsedTeamGoals > 0
                    ? "text-white"
                    : "text-zinc-400"
                }`}
              >
                Goals tagged: {taggedGoals} / {parsedTeamGoals}
              </span>
              {taggedGoals > parsedTeamGoals && (
                <span className="text-[10px] font-medium text-amber-400">
                  (exceeds team score)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* No-Show Fee Voiding Alert */}
        {noShowCount > 0 && canManage && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs">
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
                  className="rounded border-white/20 bg-[#050507] accent-white"
                />
                Apply No-Show Fine ({formatPence(defaultNoShowFinePence)})
              </label>
            )}
          </div>
        )}

        {/* Compact Mobile-First Per-Player Stat Rows */}
        <div className="mt-5 space-y-2">
          {rows.map((r) => {
            const played =
              r.appearanceType === "STARTER" ||
              r.appearanceType === "SUB_PLAYED";
            const isNoShow = r.appearanceType === "NO_SHOW";
            const isExpanded = Boolean(expandedIds[r.squadMemberId]);
            const posGroup = derivePositionGroup(r.startingSlot);
            const hasNonDefaultMinutes =
              played && r.minutesPlayed !== durationMins;

            return (
              <div
                key={r.squadMemberId}
                className={`rounded-lg border transition ${
                  isNoShow
                    ? "border-rose-500/35 bg-rose-950/15"
                    : r.appearanceType === "NONE"
                    ? "border-white/[0.05] bg-[#050507]/50 opacity-65"
                    : "border-white/[0.08] bg-[#050507]"
                }`}
              >
                {/* Collapsed Row Header */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2.5 sm:flex-nowrap sm:px-3.5">
                  {/* Left: Kit Icon + Name + Micro-Badges */}
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <JerseyIcon
                      number={r.shirtNumber ?? ""}
                      primaryHex={primaryKitHex}
                      secondaryHex={secondaryKitHex}
                      kitPattern={kitPattern}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-white">
                          {getPrimaryPlayerName(r.displayName, r.nickname)}
                        </span>
                        {hasDistinctNickname(r.displayName, r.nickname) && (
                          <span className="truncate text-[11px] text-zinc-500">
                            ({r.displayName})
                          </span>
                        )}
                        {r.isMotm && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black uppercase text-black">
                            <Sparkles className="h-2.5 w-2.5" />
                            MOTM
                          </span>
                        )}
                      </div>

                      {/* Tight Colour-Coded Micro-Badges */}
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        {r.appearanceType === "SUB_PLAYED" && (
                          <span className="rounded border border-white/[0.1] bg-white/[0.06] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-300">
                            SUB
                          </span>
                        )}
                        {r.appearanceType === "UNUSED_SUB" && (
                          <span className="rounded border border-white/[0.08] bg-white/[0.04] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                            UNUSED
                          </span>
                        )}
                        {r.appearanceType === "NONE" && (
                          <span className="rounded border border-white/[0.06] bg-white/[0.03] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                            OFF SHEET
                          </span>
                        )}
                        {isNoShow && (
                          <span className="inline-flex items-center gap-1 rounded border border-rose-500/35 bg-rose-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-rose-300">
                            <CheckCircle2 className="h-2.5 w-2.5" />
                            NO-SHOW · FEE VOIDED
                          </span>
                        )}
                        {hasNonDefaultMinutes && (
                          <span className="rounded border border-white/[0.08] bg-white/[0.05] px-1.5 py-0.5 text-[9px] font-bold tabular-nums text-zinc-300">
                            {r.minutesPlayed}m
                          </span>
                        )}
                        {played && r.cleanSheet && (
                          <span className="rounded border border-emerald-500/35 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-emerald-300">
                            CS
                          </span>
                        )}
                        {played && r.yellowCards > 0 && (
                          <span className="rounded border border-amber-500/40 bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-amber-300">
                            {r.yellowCards > 1 ? `${r.yellowCards}×YC` : "YC"}
                          </span>
                        )}
                        {played && r.sinBins > 0 && (
                          <span className="rounded border border-purple-500/35 bg-purple-500/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-purple-300">
                            {r.sinBins > 1 ? `${r.sinBins}×SB` : "SB"}
                          </span>
                        )}
                        {played && r.redCards > 0 && (
                          <span className="rounded border border-rose-500/45 bg-rose-500/20 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-rose-300">
                            RC
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Quick Goals & Assists Steppers + Details Toggle */}
                  <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
                    {played ? (
                      <div className="flex items-center gap-2.5">
                        {/* Goals Stepper */}
                        <div className="flex flex-col items-center">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                            Goals
                          </span>
                          <div className="mt-0.5 flex items-center rounded-lg border border-white/[0.1] bg-[#111114]">
                            <button
                              type="button"
                              disabled={!canManage || r.goals <= 0}
                              aria-label={`Decrease goals for ${r.displayName}`}
                              onClick={() =>
                                updateRow(r.squadMemberId, {
                                  goals: Math.max(0, r.goals - 1),
                                })
                              }
                              className="flex h-7 w-7 items-center justify-center text-zinc-400 transition hover:text-white disabled:opacity-30"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span
                              className={`min-w-[1.5rem] text-center text-xs font-black tabular-nums ${
                                r.goals > 0 ? "text-white" : "text-zinc-500"
                              }`}
                            >
                              {r.goals}
                            </span>
                            <button
                              type="button"
                              disabled={!canManage}
                              aria-label={`Increase goals for ${r.displayName}`}
                              onClick={() =>
                                updateRow(r.squadMemberId, {
                                  goals: r.goals + 1,
                                })
                              }
                              className="flex h-7 w-7 items-center justify-center text-zinc-400 transition hover:text-white disabled:opacity-30"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>

                        {/* Assists Stepper */}
                        <div className="flex flex-col items-center">
                          <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                            Assists
                          </span>
                          <div className="mt-0.5 flex items-center rounded-lg border border-white/[0.1] bg-[#111114]">
                            <button
                              type="button"
                              disabled={!canManage || r.assists <= 0}
                              aria-label={`Decrease assists for ${r.displayName}`}
                              onClick={() =>
                                updateRow(r.squadMemberId, {
                                  assists: Math.max(0, r.assists - 1),
                                })
                              }
                              className="flex h-7 w-7 items-center justify-center text-zinc-400 transition hover:text-white disabled:opacity-30"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span
                              className={`min-w-[1.5rem] text-center text-xs font-black tabular-nums ${
                                r.assists > 0 ? "text-white" : "text-zinc-500"
                              }`}
                            >
                              {r.assists}
                            </span>
                            <button
                              type="button"
                              disabled={!canManage}
                              aria-label={`Increase assists for ${r.displayName}`}
                              onClick={() =>
                                updateRow(r.squadMemberId, {
                                  assists: r.assists + 1,
                                })
                              }
                              className="flex h-7 w-7 items-center justify-center text-zinc-400 transition hover:text-white disabled:opacity-30"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div />
                    )}

                    {/* Expandable Details Toggle */}
                    <button
                      type="button"
                      onClick={() => toggleRowDetails(r.squadMemberId)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        isExpanded
                          ? "border-white/25 bg-white/[0.08] text-white"
                          : "border-white/[0.08] bg-[#111114] text-zinc-400 hover:border-white/20 hover:text-white"
                      }`}
                    >
                      <span>Details</span>
                      <ChevronDown
                        className={`h-3.5 w-3.5 transition-transform ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {/* Expanded Details Drawer */}
                {isExpanded && (
                  <div className="border-t border-white/[0.08] bg-[#111114]/60 px-3 py-3 sm:px-3.5">
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      {/* Starter / Sub */}
                      <div className="col-span-2 sm:col-span-1">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                          Status
                        </label>
                        <select
                          disabled={!canManage}
                          value={r.appearanceType}
                          onChange={(e) => {
                            const nextType = e.target.value as
                              | "NONE"
                              | AppearanceType;
                            const nextPlayed =
                              nextType === "STARTER" ||
                              nextType === "SUB_PLAYED";
                            const isDefOrGk =
                              posGroup === "GK" || posGroup === "DEF";
                            updateRow(r.squadMemberId, {
                              appearanceType: nextType,
                              minutesPlayed:
                                nextType === "STARTER"
                                  ? durationMins
                                  : nextType === "SUB_PLAYED"
                                  ? Math.round(durationMins / 3)
                                  : 0,
                              cleanSheet:
                                nextPlayed &&
                                parsedOpponentGoals === 0 &&
                                isDefOrGk,
                            });
                          }}
                          className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-semibold text-white"
                        >
                          <option value="NONE">Off Sheet</option>
                          <option value="STARTER">Starter</option>
                          <option value="SUB_PLAYED">Sub Played</option>
                          <option value="UNUSED_SUB">Unused Sub</option>
                          <option value="NO_SHOW">No-Show (Void Fee)</option>
                        </select>
                      </div>

                      {/* Position */}
                      {r.appearanceType !== "NONE" && !isNoShow && (
                        <div>
                          <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                            Position
                          </label>
                          {isSmallSided ? (
                            <select
                              disabled={!canManage}
                              value={posGroup}
                              onChange={(e) => {
                                const nextGroup = e.target
                                  .value as PositionGroup;
                                const mapped =
                                  SMALL_SIDED_POSITION_OPTIONS.find(
                                    (o) => o.group === nextGroup
                                  );
                                updateRow(r.squadMemberId, {
                                  startingSlot: mapped?.slot ?? "CM",
                                  ...(played && parsedOpponentGoals === 0
                                    ? {
                                        cleanSheet:
                                          nextGroup === "GK" ||
                                          nextGroup === "DEF",
                                      }
                                    : {}),
                                });
                              }}
                              aria-label={`Finalized position for ${r.displayName}`}
                              className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-semibold text-white"
                            >
                              {SMALL_SIDED_POSITION_OPTIONS.map((opt) => (
                                <option key={opt.group} value={opt.group}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <select
                              disabled={!canManage}
                              value={r.startingSlot}
                              onChange={(e) => {
                                const nextSlot = e.target.value;
                                const nextGroup = derivePositionGroup(nextSlot);
                                updateRow(r.squadMemberId, {
                                  startingSlot: nextSlot,
                                  ...(played && parsedOpponentGoals === 0
                                    ? {
                                        cleanSheet:
                                          nextGroup === "GK" ||
                                          nextGroup === "DEF",
                                      }
                                    : {}),
                                });
                              }}
                              aria-label={`Finalized position for ${r.displayName}`}
                              className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-semibold text-white"
                            >
                              {ALL_SLOTS.map((sl) => (
                                <option key={sl} value={sl}>
                                  {sl} ({derivePositionGroup(sl)})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      )}

                      {/* Minutes, Cards & Clean Sheet (when played) */}
                      {played && (
                        <>
                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                              Minutes
                            </label>
                            <input
                              type="text"
                              inputMode="numeric"
                              disabled={!canManage}
                              value={String(r.minutesPlayed)}
                              onChange={(e) => {
                                const clean = sanitizeNumericString(
                                  e.target.value
                                );
                                updateRow(r.squadMemberId, {
                                  minutesPlayed: Math.min(
                                    120,
                                    clean === "" ? 0 : parseInt(clean, 10)
                                  ),
                                });
                              }}
                              className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-center text-xs font-bold text-white tabular-nums"
                            />
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-amber-300">
                              Yellow
                            </label>
                            <div className="mt-1 flex items-center justify-between rounded-lg border border-white/[0.1] bg-[#050507]">
                              <button
                                type="button"
                                disabled={!canManage || r.yellowCards <= 0}
                                onClick={() =>
                                  updateRow(r.squadMemberId, {
                                    yellowCards: Math.max(0, r.yellowCards - 1),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="text-xs font-bold tabular-nums text-white">
                                {r.yellowCards}
                              </span>
                              <button
                                type="button"
                                disabled={!canManage || r.yellowCards >= 2}
                                onClick={() =>
                                  updateRow(r.squadMemberId, {
                                    yellowCards: Math.min(2, r.yellowCards + 1),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-purple-300">
                              Sin-Bin
                            </label>
                            <div className="mt-1 flex items-center justify-between rounded-lg border border-white/[0.1] bg-[#050507]">
                              <button
                                type="button"
                                disabled={!canManage || r.sinBins <= 0}
                                onClick={() =>
                                  updateRow(r.squadMemberId, {
                                    sinBins: Math.max(0, r.sinBins - 1),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="text-xs font-bold tabular-nums text-white">
                                {r.sinBins}
                              </span>
                              <button
                                type="button"
                                disabled={!canManage || r.sinBins >= 2}
                                onClick={() =>
                                  updateRow(r.squadMemberId, {
                                    sinBins: Math.min(2, r.sinBins + 1),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-bold uppercase tracking-wider text-rose-400">
                              Red
                            </label>
                            <div className="mt-1 flex items-center justify-between rounded-lg border border-white/[0.1] bg-[#050507]">
                              <button
                                type="button"
                                disabled={!canManage || r.redCards <= 0}
                                onClick={() =>
                                  updateRow(r.squadMemberId, {
                                    redCards: Math.max(0, r.redCards - 1),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="text-xs font-bold tabular-nums text-white">
                                {r.redCards}
                              </span>
                              <button
                                type="button"
                                disabled={!canManage || r.redCards >= 1}
                                onClick={() =>
                                  updateRow(r.squadMemberId, {
                                    redCards: Math.min(1, r.redCards + 1),
                                  })
                                }
                                className="flex h-7 w-7 items-center justify-center text-zinc-400 hover:text-white disabled:opacity-30"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                          </div>

                          <div className="col-span-2 flex items-end sm:col-span-3 lg:col-span-6">
                            <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/[0.08] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-zinc-200">
                              <input
                                type="checkbox"
                                disabled={!canManage}
                                checked={r.cleanSheet}
                                onChange={(e) =>
                                  updateRow(r.squadMemberId, {
                                    cleanSheet: e.target.checked,
                                  })
                                }
                                className="h-3.5 w-3.5 rounded border-white/20 bg-[#111114] accent-white"
                              />
                              <span>Clean Sheet (CS)</span>
                            </label>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Bottom Wizard Actions: Auto-Fees + Open MOTM + Save + Dump Fines */}
        {canManage && (
          <div className="mt-6 flex flex-col justify-between gap-4 border-t border-white/[0.08] pt-5 lg:flex-row lg:items-center">
            <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-200">
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={autoGenerateFees}
                  onChange={(e) => setAutoGenerateFees(e.target.checked)}
                  className="rounded border-white/20 bg-[#050507] accent-white"
                />
                Auto-post Match Fees:
              </label>

              {autoGenerateFees && (
                <select
                  value={feeMode}
                  onChange={(e) => setFeeMode(e.target.value as MatchFeeMode)}
                  className="rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-bold text-white"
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
                  className="rounded border-white/20 bg-[#050507] accent-white"
                />
                Open Squad MOTM Poll ({motmPollHours}h)
              </label>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={`/teams/${teamSlug}/finances?fixtureId=${fixtureId}&tab=fines`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-2.5 text-xs font-bold text-zinc-200 transition hover:border-white/25 hover:text-white"
              >
                <Gavel className="h-3.5 w-3.5 text-zinc-400" />
                Dump Match Fines
              </Link>

              <button
                type="button"
                disabled={isPending}
                onClick={handleSavePostMatch}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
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
