"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Trophy,
  Award,
  Flame,
  Shield,
  Gavel,
  Filter,
  ArrowUpDown,
} from "lucide-react";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { formatPence } from "@/lib/money";
import type {
  AppearanceType,
  CompetitionType,
  FixtureVenueType,
  KitPattern,
  PositionGroup,
} from "@prisma/client";

export interface StatsFixtureRecord {
  id: string;
  seasonId: string;
  seasonName: string;
  competitionType: CompetitionType;
  competitionName: string;
  opponent: string;
  venueType: FixtureVenueType;
  kickoffIso: string;
  teamGoals: number;
  opponentGoals: number;
}

export interface StatsAppearanceRecord {
  fixtureId: string;
  seasonId: string;
  competitionType: CompetitionType;
  squadMemberId: string;
  appearanceType: AppearanceType;
  startingSlot: string | null;
  positionGroup: PositionGroup | null;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheet: boolean;
  yellowCards: number;
  redCards: number;
  sinBins: number;
  isMotm: boolean;
}

export interface StatsFineRecord {
  squadMemberId: string;
  seasonId: string | null;
  fixtureId: string | null;
  amountPence: number;
}

export interface StatsSquadPlayer {
  id: string;
  displayName: string;
  shirtNumber: number | null;
  preferredGroup: PositionGroup;
  preferredSlot: string;
}

type SortKey = "goals" | "assists" | "ga" | "apps" | "motm" | "cs" | "fines";

export function StatsHubClient({
  teamSlug,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  seasons,
  defaultSeasonId,
  fixtures,
  appearances,
  fines,
  squad,
  leaguePositionSummary,
}: {
  teamSlug: string;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  seasons: Array<{ id: string; name: string }>;
  defaultSeasonId: string | null;
  fixtures: StatsFixtureRecord[];
  appearances: StatsAppearanceRecord[];
  fines: StatsFineRecord[];
  squad: StatsSquadPlayer[];
  leaguePositionSummary: {
    competitionName: string;
    position: number;
    points: number;
    played: number;
    goalDiff: number;
  } | null;
}) {
  const [seasonFilter, setSeasonFilter] = useState<string>(
    defaultSeasonId ?? "ALL_TIME"
  );
  const [compFilter, setCompFilter] = useState<"ALL" | CompetitionType>("ALL");
  const [posGroupFilter, setPosGroupFilter] = useState<"ALL" | PositionGroup>(
    "ALL"
  );
  const [slotFilter, setSlotFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("goals");

  const filteredFixtures = useMemo(() => {
    return fixtures
      .filter((f) => seasonFilter === "ALL_TIME" || f.seasonId === seasonFilter)
      .filter((f) => compFilter === "ALL" || f.competitionType === compFilter)
      .sort((a, b) => b.kickoffIso.localeCompare(a.kickoffIso));
  }, [fixtures, seasonFilter, compFilter]);

  const filteredFixtureIds = useMemo(
    () => new Set(filteredFixtures.map((f) => f.id)),
    [filteredFixtures]
  );

  // Team Aggregate Metrics
  const teamStats = useMemo(() => {
    let won = 0;
    let drawn = 0;
    let lost = 0;
    let gf = 0;
    let ga = 0;
    let cleanSheets = 0;
    let homeW = 0;
    let homeP = 0;
    let awayW = 0;
    let awayP = 0;

    const form: Array<"W" | "D" | "L"> = [];

    for (const f of filteredFixtures) {
      gf += f.teamGoals;
      ga += f.opponentGoals;
      if (f.opponentGoals === 0) cleanSheets += 1;

      if (f.venueType === "HOME") homeP += 1;
      if (f.venueType === "AWAY") awayP += 1;

      if (f.teamGoals > f.opponentGoals) {
        won += 1;
        form.push("W");
        if (f.venueType === "HOME") homeW += 1;
        if (f.venueType === "AWAY") awayW += 1;
      } else if (f.teamGoals === f.opponentGoals) {
        drawn += 1;
        form.push("D");
      } else {
        lost += 1;
        form.push("L");
      }
    }

    const played = filteredFixtures.length;
    const winPct = played > 0 ? Math.round((won / played) * 100) : 0;

    return {
      played,
      won,
      drawn,
      lost,
      gf,
      ga,
      gd: gf - ga,
      cleanSheets,
      winPct,
      homeW,
      homeP,
      awayW,
      awayP,
      form: form.slice(0, 5),
    };
  }, [filteredFixtures]);

  // Available exact startingSlots in the filtered dataset
  const availableSlots = useMemo(() => {
    const set = new Set<string>();
    for (const a of appearances) {
      if (
        (seasonFilter === "ALL_TIME" || a.seasonId === seasonFilter) &&
        (compFilter === "ALL" || a.competitionType === compFilter) &&
        a.startingSlot
      ) {
        set.add(a.startingSlot);
      }
    }
    return Array.from(set).sort();
  }, [appearances, seasonFilter, compFilter]);

  // Player Leaderboard Aggregation (filtered by Season, Competition, PositionGroup, AND exact startingSlot!)
  const playerRows = useMemo(() => {
    const filteredApps = appearances.filter((a) => {
      if (a.appearanceType === "NO_SHOW" || a.appearanceType === "UNUSED_SUB") {
        return false;
      }
      if (seasonFilter !== "ALL_TIME" && a.seasonId !== seasonFilter) {
        return false;
      }
      if (compFilter !== "ALL" && a.competitionType !== compFilter) {
        return false;
      }
      if (posGroupFilter !== "ALL" && a.positionGroup !== posGroupFilter) {
        return false;
      }
      if (slotFilter !== "ALL" && a.startingSlot !== slotFilter) {
        return false;
      }
      return true;
    });

    const fineTotalsByMember = new Map<string, number>();
    for (const fn of fines) {
      const seasonMatch =
        seasonFilter === "ALL_TIME" ||
        !fn.seasonId ||
        fn.seasonId === seasonFilter;
      const fixtureMatch =
        compFilter === "ALL" ||
        !fn.fixtureId ||
        filteredFixtureIds.has(fn.fixtureId);
      if (seasonMatch && fixtureMatch) {
        fineTotalsByMember.set(
          fn.squadMemberId,
          (fineTotalsByMember.get(fn.squadMemberId) ?? 0) + fn.amountPence
        );
      }
    }

    const agg = squad.map((p) => {
      const myApps = filteredApps.filter((a) => a.squadMemberId === p.id);
      let starts = 0;
      let subs = 0;
      let mins = 0;
      let goals = 0;
      let assists = 0;
      let cs = 0;
      let motm = 0;
      let yellows = 0;
      let sinBins = 0;
      let reds = 0;
      const slotCounts = new Map<string, number>();

      for (const a of myApps) {
        if (a.appearanceType === "STARTER") starts += 1;
        else if (a.appearanceType === "SUB_PLAYED") subs += 1;
        mins += a.minutesPlayed;
        goals += a.goals;
        assists += a.assists;
        if (a.cleanSheet) cs += 1;
        if (a.isMotm) motm += 1;
        yellows += a.yellowCards;
        sinBins += a.sinBins;
        reds += a.redCards;
        if (a.startingSlot) {
          slotCounts.set(
            a.startingSlot,
            (slotCounts.get(a.startingSlot) ?? 0) + 1
          );
        }
      }

      const slotsPlayed = Array.from(slotCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([sl, cnt]) => `${sl} (${cnt})`);

      return {
        ...p,
        apps: starts + subs,
        starts,
        subs,
        mins,
        goals,
        assists,
        ga: goals + assists,
        cs,
        motm,
        yellows,
        sinBins,
        reds,
        finesPence: fineTotalsByMember.get(p.id) ?? 0,
        slotsPlayed,
      };
    });

    // If a position filter is active, hide players with 0 appearances in that position
    const trimmed =
      posGroupFilter !== "ALL" || slotFilter !== "ALL"
        ? agg.filter((r) => r.apps > 0)
        : agg;

    return trimmed.sort((a, b) => {
      if (sortBy === "goals") return b.goals - a.goals || b.ga - a.ga;
      if (sortBy === "assists") return b.assists - a.assists || b.ga - a.ga;
      if (sortBy === "ga") return b.ga - a.ga || b.goals - a.goals;
      if (sortBy === "apps") return b.apps - a.apps || b.mins - a.mins;
      if (sortBy === "motm") return b.motm - a.motm || b.ga - a.ga;
      if (sortBy === "cs") return b.cs - a.cs || b.apps - a.apps;
      return b.finesPence - a.finesPence;
    });
  }, [
    appearances,
    fines,
    squad,
    seasonFilter,
    compFilter,
    posGroupFilter,
    slotFilter,
    filteredFixtureIds,
    sortBy,
  ]);

  const totalDiscipline = useMemo(() => {
    let y = 0;
    let sb = 0;
    let r = 0;
    for (const p of playerRows) {
      y += p.yellows;
      sb += p.sinBins;
      r += p.reds;
    }
    return { y, sb, r };
  }, [playerRows]);

  const topScorer = [...playerRows].sort((a, b) => b.goals - a.goals)[0];
  const topAssister = [...playerRows].sort((a, b) => b.assists - a.assists)[0];
  const topMotm = [...playerRows].sort((a, b) => b.motm - a.motm)[0];
  const fineKing = [...playerRows].sort(
    (a, b) => b.finesPence - a.finesPence
  )[0];

  return (
    <div className="space-y-6">
      {/* Multi-Axis Filter Bar: Season + Competition + Position Group + Exact Slot */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-team-text">
              <Filter className="h-3.5 w-3.5" />
              Filters
            </div>

            <select
              value={seasonFilter}
              onChange={(e) => setSeasonFilter(e.target.value)}
              aria-label="Filter by season"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <option value="ALL_TIME">All-Time Club Records</option>
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>

            <select
              value={compFilter}
              onChange={(e) =>
                setCompFilter(e.target.value as "ALL" | CompetitionType)
              }
              aria-label="Filter by competition"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <option value="ALL">All Competitions</option>
              <option value="LEAGUE">League Only</option>
              <option value="CUP">Cup Only</option>
              <option value="FRIENDLY">Friendlies Only</option>
            </select>

            <select
              value={slotFilter}
              onChange={(e) => setSlotFilter(e.target.value)}
              aria-label="Filter by exact slot played"
              className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white"
            >
              <option value="ALL">All Exact Slots</option>
              {availableSlots.map((sl) => (
                <option key={sl} value={sl}>
                  Slot: {sl}
                </option>
              ))}
            </select>
          </div>

          {/* Position Group Pills (Rule #2!) */}
          <div className="flex flex-wrap items-center gap-1">
            {(["ALL", "GK", "DEF", "MID", "FWD"] as const).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => {
                  setPosGroupFilter(grp);
                  setSlotFilter("ALL");
                }}
                className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                  posGroupFilter === grp
                    ? "bg-team-accent text-team-ink"
                    : "border border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700"
                }`}
              >
                {grp === "ALL" ? "All Pos" : grp}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Team Performance KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-team-accent/30 bg-gradient-to-br from-team-primary/15 via-slate-900 to-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-300">
            <span>Record (P / W / D / L)</span>
            <Trophy className="h-4 w-4 text-team-text" />
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {teamStats.played}P • {teamStats.won}W {teamStats.drawn}D{" "}
            {teamStats.lost}L
          </div>
          <div className="mt-1.5 flex items-center gap-2 text-xs text-slate-400">
            <span className="font-bold text-emerald-400">
              {teamStats.winPct}% Win Rate
            </span>
            {teamStats.form.length > 0 && (
              <div className="flex items-center gap-1">
                {teamStats.form.map((res, i) => (
                  <span
                    key={i}
                    className={`flex h-5 w-5 items-center justify-center rounded text-[10px] font-black ${
                      res === "W"
                        ? "bg-emerald-500 text-slate-950"
                        : res === "D"
                        ? "bg-amber-400 text-slate-950"
                        : "bg-rose-500 text-white"
                    }`}
                  >
                    {res}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Goals & Clean Sheets</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-2 text-2xl font-black text-white">
            {teamStats.gf}{" "}
            <span className="text-sm font-medium text-slate-400">GF</span> /{" "}
            {teamStats.ga}{" "}
            <span className="text-sm font-medium text-slate-400">GA</span>
          </div>
          <div className="mt-1 text-xs text-slate-400">
            GD:{" "}
            <strong
              className={
                teamStats.gd >= 0 ? "text-emerald-400" : "text-rose-400"
              }
            >
              {teamStats.gd >= 0 ? `+${teamStats.gd}` : teamStats.gd}
            </strong>{" "}
            • {teamStats.cleanSheets} Clean Sheet
            {teamStats.cleanSheets === 1 ? "" : "s"}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Home vs Away & Discipline</span>
            <Shield className="h-4 w-4 text-sky-400" />
          </div>
          <div className="mt-2 text-sm font-bold text-white">
            Home: {teamStats.homeW}W / {teamStats.homeP}P • Away:{" "}
            {teamStats.awayW}W / {teamStats.awayP}P
          </div>
          <div className="mt-1.5 flex items-center gap-2.5 text-xs">
            <span className="font-bold text-amber-300">
              🟨 {totalDiscipline.y}
            </span>
            <span className="font-bold text-purple-300">
              ⏱️ {totalDiscipline.sb} Sin-Bin
            </span>
            <span className="font-bold text-rose-400">
              🟥 {totalDiscipline.r}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>League Standing</span>
            <Award className="h-4 w-4 text-team-text" />
          </div>
          {leaguePositionSummary ? (
            <>
              <div className="mt-2 text-2xl font-black text-white">
                #{leaguePositionSummary.position}{" "}
                <span className="text-sm font-semibold text-team-text">
                  ({leaguePositionSummary.points} pts)
                </span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                <span className="truncate">
                  {leaguePositionSummary.competitionName}
                </span>
                <Link
                  href={`/teams/${teamSlug}/league`}
                  className="shrink-0 font-bold text-team-text hover:underline"
                >
                  Table →
                </Link>
              </div>
            </>
          ) : (
            <div className="mt-2">
              <p className="text-xs text-slate-400">No table synced yet.</p>
              <Link
                href={`/teams/${teamSlug}/league`}
                className="mt-2 inline-block text-xs font-bold text-team-text hover:underline"
              >
                Sync FA / Goals / Powerleague Table →
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Top Performers Podium */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
            ⚽ Golden Boot
          </div>
          <div className="mt-1.5 text-base font-extrabold text-white">
            {topScorer && topScorer.goals > 0 ? topScorer.displayName : "—"}
          </div>
          <div className="text-xs text-slate-400">
            {topScorer && topScorer.goals > 0
              ? `${topScorer.goals} goal${topScorer.goals === 1 ? "" : "s"} in ${
                  topScorer.apps
                } apps`
              : "Log match stats to track"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
            🅰️ Playmaker
          </div>
          <div className="mt-1.5 text-base font-extrabold text-white">
            {topAssister && topAssister.assists > 0
              ? topAssister.displayName
              : "—"}
          </div>
          <div className="text-xs text-slate-400">
            {topAssister && topAssister.assists > 0
              ? `${topAssister.assists} assist${
                  topAssister.assists === 1 ? "" : "s"
                }`
              : "Log match stats to track"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
            🏆 Most MOTM Awards
          </div>
          <div className="mt-1.5 text-base font-extrabold text-white">
            {topMotm && topMotm.motm > 0 ? topMotm.displayName : "—"}
          </div>
          <div className="text-xs text-slate-400">
            {topMotm && topMotm.motm > 0
              ? `${topMotm.motm} MOTM award${topMotm.motm === 1 ? "" : "s"}`
              : "Run Squad MOTM polls after games"}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-4">
          <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-purple-400">
            <Gavel className="h-3 w-3" />
            Fine King
          </div>
          <div className="mt-1.5 text-base font-extrabold text-white">
            {fineKing && fineKing.finesPence > 0 ? fineKing.displayName : "—"}
          </div>
          <div className="text-xs text-slate-400">
            {fineKing && fineKing.finesPence > 0
              ? `${formatPence(fineKing.finesPence)} in fines`
              : "Clean squad so far"}
          </div>
        </div>
      </div>

      {/* Sortable Position-Aware Squad Stats Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-800 bg-slate-900/85">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-5 py-4">
          <div>
            <h2 className="text-base font-bold text-white">
              Player Statistics Leaderboard
              {posGroupFilter !== "ALL" && (
                <span className="ml-2 rounded-md bg-team-accent/20 px-2 py-0.5 text-xs font-bold text-team-text">
                  Playing {posGroupFilter}
                </span>
              )}
              {slotFilter !== "ALL" && (
                <span className="ml-2 rounded-md bg-team-accent/20 px-2 py-0.5 text-xs font-bold text-team-text">
                  Slot: {slotFilter}
                </span>
              )}
            </h2>
            <p className="text-xs text-slate-400">
              Click any column header to sort — broken down by exact finalized
              match positions played.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-4 py-3">Player</th>
                <th className="px-3 py-3">Positions Played</th>
                <th className="px-3 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSortBy("apps")}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Apps <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-center">Mins</th>
                <th className="px-3 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSortBy("goals")}
                    className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
                  >
                    G <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSortBy("assists")}
                    className="inline-flex items-center gap-1 text-sky-400 hover:text-sky-300"
                  >
                    A <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSortBy("ga")}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    G+A <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSortBy("cs")}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    CS <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-center">
                  <button
                    type="button"
                    onClick={() => setSortBy("motm")}
                    className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300"
                  >
                    MOTM <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
                <th className="px-3 py-3 text-center">Y / SB / R</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => setSortBy("fines")}
                    className="inline-flex items-center gap-1 text-purple-300 hover:text-purple-200"
                  >
                    Fines <ArrowUpDown className="h-3 w-3" />
                  </button>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {playerRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={11}
                    className="px-4 py-8 text-center text-slate-400"
                  >
                    No appearances recorded for this filter yet.
                  </td>
                </tr>
              ) : (
                playerRows.map((p) => (
                  <tr
                    key={p.id}
                    className="transition hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2.5">
                        <JerseyIcon
                          number={p.shirtNumber ?? "—"}
                          primaryHex={primaryKitHex}
                          secondaryHex={secondaryKitHex}
                          kitPattern={kitPattern}
                          size="sm"
                        />
                        <div>
                          <div className="font-bold text-white">
                            {p.displayName}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            Pref: {p.preferredSlot}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      {p.slotsPlayed.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {p.slotsPlayed.map((sp) => (
                            <span
                              key={sp}
                              className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold text-team-text"
                            >
                              {sp}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center font-bold text-white">
                      {p.apps}
                      {p.subs > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-slate-400">
                          ({p.starts}+{p.subs})
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-center text-slate-300">
                      {p.mins}&apos;
                    </td>
                    <td className="px-3 py-2.5 text-center text-sm font-black text-emerald-400">
                      {p.goals}
                    </td>
                    <td className="px-3 py-2.5 text-center text-sm font-bold text-sky-400">
                      {p.assists}
                    </td>
                    <td className="px-3 py-2.5 text-center font-extrabold text-white">
                      {p.ga}
                    </td>
                    <td className="px-3 py-2.5 text-center text-slate-300">
                      {p.cs}
                    </td>
                    <td className="px-3 py-2.5 text-center font-black text-amber-400">
                      {p.motm}
                    </td>
                    <td className="px-3 py-2.5 text-center text-[11px]">
                      <span className="text-amber-300">{p.yellows}</span> /{" "}
                      <span className="text-purple-300">{p.sinBins}</span> /{" "}
                      <span className="text-rose-400">{p.reds}</span>
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-purple-300">
                      {formatPence(p.finesPence)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
