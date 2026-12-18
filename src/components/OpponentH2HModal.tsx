"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  X,
  Calendar,
  Trophy,
  Target,
  Swords,
  Loader2,
  AlertCircle,
  ArrowUpRight,
} from "lucide-react";
import {
  getOpponentH2HAction,
  type OpponentH2HData,
} from "@/app/actions/league";

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}

export function OpponentH2HModal({
  open,
  onClose,
  teamId,
  teamSlug,
  opponentName,
}: {
  open: boolean;
  onClose: () => void;
  teamId: string;
  teamSlug: string;
  opponentName: string;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<OpponentH2HData | null>(null);

  useEffect(() => {
    if (!open || !opponentName.trim()) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);

    getOpponentH2HAction(teamId, opponentName)
      .then((res) => {
        if (cancelled) return;
        if (res.error) {
          setError(res.error);
        } else if (res.data) {
          setData(res.data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError("Could not load head-to-head scouting report.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, teamId, opponentName]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const gd = data ? data.record.goalsFor - data.record.goalsAgainst : 0;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Head-to-Head vs ${opponentName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111114] shadow-2xl sm:rounded-lg">
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">
              <Swords className="h-3.5 w-3.5 text-zinc-400" />
              Head-to-Head Scouting
            </div>
            <h2 className="mt-1 truncate font-display text-2xl font-bold uppercase tracking-tight text-white">
              {opponentName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close head-to-head modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#050507] text-zinc-400 transition hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loading && (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-xs text-zinc-400">
              <Loader2 className="h-5 w-5 animate-spin text-white" />
              <span>Compiling scouting report...</span>
            </div>
          )}

          {!loading && error && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {!loading && data && (
            <>
              {/* Current League Standing Snapshot */}
              {data.standing && (
                <div className="rounded-lg border border-white/[0.08] bg-[#050507] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                      Current League Form · {data.standing.competitionName}
                    </div>
                    {data.standing.form && (
                      <div className="inline-flex items-center gap-1">
                        {data.standing.form.split("").map((ch, idx) => (
                          <span
                            key={idx}
                            className={`flex h-4 w-4 items-center justify-center rounded-[2px] text-[9px] font-black leading-none ${
                              ch === "W"
                                ? "bg-emerald-500 text-black"
                                : ch === "D"
                                ? "bg-zinc-600 text-white"
                                : "bg-[#EF4444] text-white"
                            }`}
                          >
                            {ch}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="num mt-3 grid grid-cols-4 gap-2">
                    <div className="rounded-md border border-white/[0.06] bg-[#111114] px-3 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        Pos
                      </div>
                      <div className="mt-0.5 text-base font-black text-white">
                        {ordinal(data.standing.position)}
                      </div>
                    </div>
                    <div className="rounded-md border border-white/[0.06] bg-[#111114] px-3 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        Pts
                      </div>
                      <div className="mt-0.5 text-base font-black text-white">
                        {data.standing.points}
                      </div>
                    </div>
                    <div className="rounded-md border border-white/[0.06] bg-[#111114] px-3 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        GD
                      </div>
                      <div
                        className={`mt-0.5 text-base font-black ${
                          data.standing.goalDiff > 0
                            ? "text-emerald-400"
                            : data.standing.goalDiff < 0
                            ? "text-rose-400"
                            : "text-zinc-300"
                        }`}
                      >
                        {data.standing.goalDiff > 0
                          ? `+${data.standing.goalDiff}`
                          : data.standing.goalDiff}
                      </div>
                    </div>
                    <div className="rounded-md border border-white/[0.06] bg-[#111114] px-3 py-2">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                        W-D-L
                      </div>
                      <div className="mt-0.5 text-sm font-bold text-zinc-200">
                        {data.standing.won}-{data.standing.drawn}-
                        {data.standing.lost}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Next Scheduled Meeting */}
              {data.nextMeeting && (
                <Link
                  href={`/teams/${teamSlug}/fixtures/${data.nextMeeting.id}`}
                  onClick={onClose}
                  className="group flex items-center justify-between gap-3 rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-3 transition hover:border-white/25"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                      <Calendar className="h-3 w-3" />
                      Next Scheduled Meeting
                    </div>
                    <div className="mt-1 text-sm font-bold text-white">
                      {data.nextMeeting.dateLabel} · {data.nextMeeting.timeLabel}
                    </div>
                    <div className="mt-0.5 truncate text-xs text-zinc-400">
                      {data.nextMeeting.competitionName} ·{" "}
                      {data.nextMeeting.venueType}
                      {data.nextMeeting.venueName
                        ? ` · ${data.nextMeeting.venueName}`
                        : ""}
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2.5 py-1.5 text-[11px] font-bold text-black transition group-hover:bg-zinc-200">
                    Matchday
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </Link>
              )}

              {/* All-Time Record or Crisp Empty State */}
              {data.record.played === 0 ? (
                <div className="rounded-lg border border-white/[0.08] bg-[#050507] px-5 py-10 text-center">
                  <Swords className="mx-auto h-7 w-7 text-zinc-600" />
                  <p className="mt-2.5 text-sm font-bold text-white">
                    First recorded meeting — no past results logged yet
                  </p>
                  <p className="mt-1 text-xs text-zinc-400">
                    Once you complete a match against {opponentName}, your
                    record, scorelines, and top scorers will appear here.
                  </p>
                </div>
              ) : (
                <>
                  {/* All-Time Record */}
                  <div className="rounded-lg border border-white/[0.08] bg-[#050507] p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        All-Time Record
                      </span>
                      <span
                        className={`num text-xs font-bold ${
                          gd > 0
                            ? "text-emerald-400"
                            : gd < 0
                            ? "text-rose-400"
                            : "text-zinc-400"
                        }`}
                      >
                        GD {gd > 0 ? `+${gd}` : gd}
                      </span>
                    </div>

                    <div className="num mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
                      {[
                        { label: "Played", value: data.record.played, cls: "text-white" },
                        { label: "Won", value: data.record.won, cls: "text-emerald-400" },
                        { label: "Drawn", value: data.record.drawn, cls: "text-zinc-300" },
                        { label: "Lost", value: data.record.lost, cls: "text-rose-400" },
                        { label: "GF", value: data.record.goalsFor, cls: "text-white" },
                        { label: "GA", value: data.record.goalsAgainst, cls: "text-zinc-300" },
                      ].map((stat) => (
                        <div
                          key={stat.label}
                          className="rounded-md border border-white/[0.06] bg-[#111114] px-2.5 py-2 text-center"
                        >
                          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                            {stat.label}
                          </div>
                          <div className={`mt-0.5 text-lg font-black ${stat.cls}`}>
                            {stat.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Top Scorers vs Opponent */}
                  {data.topScorers.length > 0 && (
                    <div className="rounded-lg border border-white/[0.08] bg-[#050507] p-4">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        <Target className="h-3.5 w-3.5" />
                        Top Scorers vs {opponentName}
                      </div>
                      <div className="mt-2.5 divide-y divide-white/[0.06]">
                        {data.topScorers.map((scorer, idx) => (
                          <div
                            key={scorer.squadMemberId}
                            className="flex items-center justify-between gap-3 py-2 text-xs first:pt-0 last:pb-0"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <span className="num w-4 text-[11px] font-bold text-zinc-500">
                                {idx + 1}
                              </span>
                              <span className="truncate font-semibold text-white">
                                {scorer.name}
                              </span>
                            </div>
                            <div className="num flex shrink-0 items-center gap-3 text-xs">
                              <span className="font-black text-white">
                                {scorer.goals}{" "}
                                <span className="font-medium text-zinc-400">
                                  {scorer.goals === 1 ? "goal" : "goals"}
                                </span>
                              </span>
                              <span className="text-[11px] text-zinc-500">
                                {scorer.appearances}{" "}
                                {scorer.appearances === 1 ? "app" : "apps"}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Past Results */}
                  <div className="rounded-lg border border-white/[0.08] bg-[#050507] p-4">
                    <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                      <Trophy className="h-3.5 w-3.5" />
                      Past Meetings ({data.pastResults.length})
                    </div>

                    <div className="mt-2.5 divide-y divide-white/[0.06]">
                      {data.pastResults.map((res) => (
                        <Link
                          key={res.id}
                          href={`/teams/${teamSlug}/fixtures/${res.id}`}
                          onClick={onClose}
                          className="group block py-2.5 transition first:pt-0 last:pb-0 hover:opacity-90"
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] text-[10px] font-black ${
                                    res.outcome === "W"
                                      ? "bg-emerald-500 text-black"
                                      : res.outcome === "D"
                                      ? "bg-zinc-600 text-white"
                                      : "bg-[#EF4444] text-white"
                                  }`}
                                >
                                  {res.outcome}
                                </span>
                                <span className="font-semibold text-white">
                                  {res.dateLabel}
                                </span>
                                <span className="rounded border border-white/[0.08] bg-[#111114] px-1.5 py-0.5 text-[10px] font-bold uppercase text-zinc-400">
                                  {res.venueType}
                                </span>
                                <span className="truncate text-[11px] text-zinc-400">
                                  {res.competitionName}
                                </span>
                              </div>

                              {res.goalscorers.length > 0 && (
                                <div className="mt-1 pl-7 text-[11px] text-zinc-400">
                                  Scorers:{" "}
                                  {res.goalscorers
                                    .map((s) =>
                                      s.goals > 1
                                        ? `${s.name} (${s.goals})`
                                        : s.name
                                    )
                                    .join(", ")}
                                </div>
                              )}
                            </div>

                            <div className="num flex shrink-0 items-center gap-1.5">
                              <span className="rounded-md border border-white/[0.08] bg-[#111114] px-2.5 py-1 text-sm font-black text-white">
                                {res.teamGoals} – {res.opponentGoals}
                              </span>
                              <ArrowUpRight className="h-3.5 w-3.5 text-zinc-500 transition group-hover:text-white" />
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
