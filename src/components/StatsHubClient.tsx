"use client";

import React, { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  Trophy,
  Award,
  Flame,
  Shield,
  Gavel,
  Filter,
  Plus,
  X,
  Check,
  SlidersHorizontal,
} from "lucide-react";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { formatPence } from "@/lib/money";
import {
  adjustPlayerStatsAction,
  updateTeamStatConfigAction,
  type StatOffsetDeltas,
} from "@/app/actions/post-match";
import {
  DEFAULT_TEAM_STAT_CONFIG,
  FIVE_A_SIDE_SIMPLE_STAT_CONFIG,
  type TeamStatConfig,
} from "@/lib/stat-config";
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
  motmWinnerMemberId: string | null;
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

export interface StatsSeasonOffsetRecord {
  seasonId: string;
  squadMemberId: string;
  appearances: number;
  goals: number;
  assists: number;
  cleanSheets: number;
  motm: number;
  yellowCards: number;
  redCards: number;
  sinBins: number;
  minutes: number;
}

type SortKey =
  | "name"
  | "apps"
  | "goals"
  | "assists"
  | "ga"
  | "cs"
  | "motm"
  | "minutes"
  | "cards"
  | "fines";

export function StatsHubClient({
  teamId,
  teamSlug,
  teamFormat = "ELEVEN_A_SIDE",
  canManage,
  statConfig,
  statOffsets,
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
  teamId: string;
  teamSlug: string;
  teamFormat?: string;
  canManage: boolean;
  statConfig: TeamStatConfig;
  statOffsets: StatsSeasonOffsetRecord[];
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
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
    goalDiff: number;
    form: string | null;
    hasGfGa: boolean;
  } | null;
}) {
  const isSmallSided =
    teamFormat === "FIVE_A_SIDE" ||
    teamFormat === "SIX_A_SIDE" ||
    teamFormat === "SEVEN_A_SIDE";
  const defaultSeason = defaultSeasonId ?? "ALL_TIME";

  const [seasonFilter, setSeasonFilter] = useState<string>(defaultSeason);
  const [compFilter, setCompFilter] = useState<"ALL" | CompetitionType>("ALL");
  const [posGroupFilter, setPosGroupFilter] = useState<"ALL" | PositionGroup>(
    "ALL"
  );
  const [slotFilter, setSlotFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("goals");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [kpiSource, setKpiSource] = useState<"logged" | "table">(() => {
    const initialLogged = fixtures.filter(
      (f) => defaultSeason === "ALL_TIME" || f.seasonId === defaultSeason
    ).length;
    return initialLogged === 0 &&
      leaguePositionSummary !== null &&
      leaguePositionSummary.played > 0
      ? "table"
      : "logged";
  });
  const [filterOpen, setFilterOpen] = useState(false);
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(key);
      setSortDir(key === "name" ? "asc" : "desc");
    }
  };

  const renderSortIndicator = (key: SortKey) => {
    if (sortBy === key) {
      return (
        <span className="text-white" aria-hidden="true">
          {sortDir === "desc" ? "↓" : "↑"}
        </span>
      );
    }
    return (
      <span className="text-zinc-600" aria-hidden="true">
        ↕
      </span>
    );
  };

  useEffect(() => {
    if (!filterOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (
        filterPopoverRef.current &&
        !filterPopoverRef.current.contains(e.target as Node)
      ) {
        setFilterOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFilterOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [filterOpen]);

  const activeFilterCount =
    (seasonFilter !== defaultSeason ? 1 : 0) +
    (compFilter !== "ALL" ? 1 : 0) +
    (posGroupFilter !== "ALL" ? 1 : 0) +
    (slotFilter !== "ALL" ? 1 : 0);

  const formatPlayerPosition = (slot: string, group: PositionGroup) =>
    isSmallSided ? (slot === "Unassigned" ? "Unassigned" : group) : slot;

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [draftConfig, setDraftConfig] = useState<TeamStatConfig>(statConfig);
  const [configError, setConfigError] = useState<string | null>(null);
  const [isSavingConfig, startSavingConfig] = useTransition();

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustMemberId, setAdjustMemberId] = useState<string>(
    squad[0]?.id ?? ""
  );
  const [deltas, setDeltas] = useState<StatOffsetDeltas>({});
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [isSavingAdjust, startSavingAdjust] = useTransition();

  const openCustomizeModal = () => {
    setDraftConfig(statConfig);
    setConfigError(null);
    setCustomizeOpen(true);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    setConfigError(null);
    startSavingConfig(async () => {
      const res = await updateTeamStatConfigAction({
        teamId,
        teamSlug,
        config: draftConfig,
      });
      if (res.error) {
        setConfigError(res.error);
      } else {
        setCustomizeOpen(false);
      }
    });
  };

  const openAdjustModal = (preselectMemberId?: string) => {
    setAdjustMemberId(preselectMemberId ?? squad[0]?.id ?? "");
    setDeltas({});
    setAdjustError(null);
    setAdjustOpen(true);
  };

  const stepDelta = (
    key: keyof StatOffsetDeltas,
    step: number,
    currentVal: number
  ) => {
    setDeltas((prev) => {
      const next = (prev[key] ?? 0) + step;
      return {
        ...prev,
        [key]: step < 0 ? Math.max(-currentVal, next) : next,
      };
    });
  };

  const handleSaveAdjust = (e: React.FormEvent) => {
    e.preventDefault();
    setAdjustError(null);
    startSavingAdjust(async () => {
      const res = await adjustPlayerStatsAction({
        teamId,
        teamSlug,
        seasonId:
          seasonFilter === "ALL_TIME" ? defaultSeasonId : seasonFilter,
        squadMemberId: adjustMemberId,
        deltas,
      });
      if (res.error) {
        setAdjustError(res.error);
      } else {
        setAdjustOpen(false);
      }
    });
  };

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

  const isLeagueScope =
    (compFilter === "ALL" || compFilter === "LEAGUE") &&
    (seasonFilter === "ALL_TIME" || seasonFilter === defaultSeasonId);
  const loggedPlayed = filteredFixtures.length;
  const canToggleLeagueSource =
    isLeagueScope &&
    leaguePositionSummary !== null &&
    leaguePositionSummary.played > loggedPlayed;
  const effectiveKpiSource: "logged" | "table" = canToggleLeagueSource
    ? kpiSource
    : "logged";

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

    if (effectiveKpiSource === "table" && leaguePositionSummary) {
      const lp = leaguePositionSummary;
      const lpWinPct =
        lp.played > 0 ? Math.round((lp.won / lp.played) * 100) : 0;
      const lpForm = (lp.form ?? "")
        .toUpperCase()
        .split("")
        .filter((c): c is "W" | "D" | "L" => c === "W" || c === "D" || c === "L")
        .slice(0, 5);
      return {
        played: lp.played,
        won: lp.won,
        drawn: lp.drawn,
        lost: lp.lost,
        gf: lp.goalsFor,
        ga: lp.goalsAgainst,
        gd: lp.goalDiff,
        cleanSheets: 0,
        winPct: lpWinPct,
        homeW: 0,
        homeP: 0,
        awayW: 0,
        awayP: 0,
        form: lpForm,
        source: "league" as const,
      };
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
      source: "fixtures" as const,
    };
  }, [filteredFixtures, effectiveKpiSource, leaguePositionSummary]);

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
      let yellows = 0;
      let sinBins = 0;
      let reds = 0;
      const slotCounts = new Map<string, number>();
      const motmFixtureIds = new Set<string>();
      const myAppFixtureIds = new Set<string>();

      for (const a of myApps) {
        myAppFixtureIds.add(a.fixtureId);
        if (a.appearanceType === "STARTER") starts += 1;
        else if (a.appearanceType === "SUB_PLAYED") subs += 1;
        mins += a.minutesPlayed;
        goals += a.goals;
        assists += a.assists;
        if (a.cleanSheet) cs += 1;
        if (a.isMotm) motmFixtureIds.add(a.fixtureId);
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

      for (const f of filteredFixtures) {
        if (f.motmWinnerMemberId !== p.id) continue;
        if (
          (posGroupFilter === "ALL" && slotFilter === "ALL") ||
          myAppFixtureIds.has(f.id)
        ) {
          motmFixtureIds.add(f.id);
        }
      }

      let motm = motmFixtureIds.size;

      const slotsPlayed = Array.from(slotCounts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([sl, cnt]) => `${sl} (${cnt})`);

      let offsetApps = 0;
      if (
        compFilter === "ALL" &&
        posGroupFilter === "ALL" &&
        slotFilter === "ALL"
      ) {
        for (const o of statOffsets) {
          if (
            o.squadMemberId === p.id &&
            (seasonFilter === "ALL_TIME" || o.seasonId === seasonFilter)
          ) {
            offsetApps += o.appearances;
            mins += o.minutes;
            goals += o.goals;
            assists += o.assists;
            cs += o.cleanSheets;
            motm += o.motm;
            yellows += o.yellowCards;
            sinBins += o.sinBins;
            reds += o.redCards;
          }
        }
      }

      const clampedApps = Math.max(0, starts + subs + offsetApps);
      const clampedGoals = Math.max(0, goals);
      const clampedAssists = Math.max(0, assists);

      return {
        ...p,
        apps: clampedApps,
        starts,
        subs,
        mins: Math.max(0, mins),
        goals: clampedGoals,
        assists: clampedAssists,
        ga: clampedGoals + clampedAssists,
        cs: Math.max(0, cs),
        motm: Math.max(0, motm),
        yellows: Math.max(0, yellows),
        sinBins: Math.max(0, sinBins),
        reds: Math.max(0, reds),
        finesPence: fineTotalsByMember.get(p.id) ?? 0,
        slotsPlayed,
      };
    });

    // If a position filter is active, hide players with 0 appearances in that position
    const trimmed =
      posGroupFilter !== "ALL" || slotFilter !== "ALL"
        ? agg.filter((r) => r.apps > 0)
        : agg;

    const dir = sortDir === "asc" ? 1 : -1;
    return trimmed.sort((a, b) => {
      if (sortBy === "name") {
        return a.displayName.localeCompare(b.displayName) * dir;
      }
      if (sortBy === "goals") {
        return (
          (a.goals - b.goals) * dir ||
          b.ga - a.ga ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      if (sortBy === "assists") {
        return (
          (a.assists - b.assists) * dir ||
          b.ga - a.ga ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      if (sortBy === "ga") {
        return (
          (a.ga - b.ga) * dir ||
          b.goals - a.goals ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      if (sortBy === "apps") {
        return (
          (a.apps - b.apps) * dir ||
          b.mins - a.mins ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      if (sortBy === "minutes") {
        return (
          (a.mins - b.mins) * dir ||
          b.apps - a.apps ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      if (sortBy === "motm") {
        return (
          (a.motm - b.motm) * dir ||
          b.ga - a.ga ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      if (sortBy === "cs") {
        return (
          (a.cs - b.cs) * dir ||
          b.apps - a.apps ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      if (sortBy === "cards") {
        const aTotal = a.yellows + a.sinBins + a.reds;
        const bTotal = b.yellows + b.sinBins + b.reds;
        return (
          (aTotal - bTotal) * dir ||
          (a.reds - b.reds) * dir ||
          (a.sinBins - b.sinBins) * dir ||
          a.displayName.localeCompare(b.displayName)
        );
      }
      return (
        (a.finesPence - b.finesPence) * dir ||
        a.displayName.localeCompare(b.displayName)
      );
    });
  }, [
    appearances,
    filteredFixtures,
    statOffsets,
    fines,
    squad,
    seasonFilter,
    compFilter,
    posGroupFilter,
    slotFilter,
    filteredFixtureIds,
    sortBy,
    sortDir,
  ]);

  const adjustCurrentTotals = useMemo((): Record<
    keyof StatOffsetDeltas,
    number
  > => {
    const targetSeasonId =
      seasonFilter === "ALL_TIME" ? defaultSeasonId : seasonFilter;
    let apps = 0;
    let goals = 0;
    let assists = 0;
    let cleanSheets = 0;
    let yellowCards = 0;
    let redCards = 0;
    let sinBins = 0;
    let minutes = 0;
    const motmFixtureIds = new Set<string>();

    for (const a of appearances) {
      if (a.squadMemberId !== adjustMemberId) continue;
      if (a.appearanceType === "NO_SHOW" || a.appearanceType === "UNUSED_SUB") {
        continue;
      }
      if (targetSeasonId && a.seasonId !== targetSeasonId) continue;
      apps += 1;
      goals += a.goals;
      assists += a.assists;
      if (a.cleanSheet) cleanSheets += 1;
      if (a.isMotm) motmFixtureIds.add(a.fixtureId);
      yellowCards += a.yellowCards;
      redCards += a.redCards;
      sinBins += a.sinBins;
      minutes += a.minutesPlayed;
    }

    for (const f of fixtures) {
      if (f.motmWinnerMemberId !== adjustMemberId) continue;
      if (targetSeasonId && f.seasonId !== targetSeasonId) continue;
      motmFixtureIds.add(f.id);
    }

    let motm = motmFixtureIds.size;

    for (const o of statOffsets) {
      if (o.squadMemberId !== adjustMemberId) continue;
      if (targetSeasonId && o.seasonId !== targetSeasonId) continue;
      apps += o.appearances;
      goals += o.goals;
      assists += o.assists;
      cleanSheets += o.cleanSheets;
      motm += o.motm;
      yellowCards += o.yellowCards;
      redCards += o.redCards;
      sinBins += o.sinBins;
      minutes += o.minutes;
    }

    return {
      appearances: Math.max(0, apps),
      goals: Math.max(0, goals),
      assists: Math.max(0, assists),
      cleanSheets: Math.max(0, cleanSheets),
      motm: Math.max(0, motm),
      yellowCards: Math.max(0, yellowCards),
      redCards: Math.max(0, redCards),
      sinBins: Math.max(0, sinBins),
      minutes: Math.max(0, minutes),
    };
  }, [
    adjustMemberId,
    appearances,
    fixtures,
    statOffsets,
    seasonFilter,
    defaultSeasonId,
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
  const topCleanSheets = [...playerRows].sort((a, b) => b.cs - a.cs)[0];
  const topMotm = [...playerRows].sort((a, b) => b.motm - a.motm)[0];
  const fineKing = [...playerRows].sort(
    (a, b) => b.finesPence - a.finesPence
  )[0];

  const hideGfGa =
    teamStats.source === "league" &&
    leaguePositionSummary !== null &&
    !leaguePositionSummary.hasGfGa;

  const onlyGdTracked =
    hideGfGa ||
    (teamStats.gf === 0 &&
      teamStats.ga === 0 &&
      teamStats.played > 0 &&
      teamStats.gd !== 0);

  const baseAwardCount =
    (statConfig.goals ? 1 : 0) +
    (statConfig.assists ? 1 : 0) +
    (statConfig.motm ? 1 : 0) +
    1;
  const includeCleanSheetsCard =
    statConfig.cleanSheets && (!statConfig.assists || baseAwardCount < 4);

  const awardCards: Array<{
    key: string;
    label: string;
    name: string;
    subtext: string;
    isFineKing?: boolean;
  }> = [];

  if (statConfig.goals) {
    awardCards.push({
      key: "golden-boot",
      label: "Golden Boot",
      name: topScorer && topScorer.goals > 0 ? topScorer.displayName : "—",
      subtext:
        topScorer && topScorer.goals > 0
          ? `${topScorer.goals} goal${topScorer.goals === 1 ? "" : "s"} in ${
              topScorer.apps
            } app${topScorer.apps === 1 ? "" : "s"}`
          : "Log match stats to track",
    });
  }

  if (statConfig.assists) {
    awardCards.push({
      key: "playmaker",
      label: "Playmaker",
      name:
        topAssister && topAssister.assists > 0 ? topAssister.displayName : "—",
      subtext:
        topAssister && topAssister.assists > 0
          ? `${topAssister.assists} assist${
              topAssister.assists === 1 ? "" : "s"
            }`
          : "Log match stats to track",
    });
  }

  if (includeCleanSheetsCard) {
    awardCards.push({
      key: "clean-sheets",
      label: "Clean Sheets",
      name:
        topCleanSheets && topCleanSheets.cs > 0
          ? topCleanSheets.displayName
          : "—",
      subtext:
        topCleanSheets && topCleanSheets.cs > 0
          ? `${topCleanSheets.cs} clean sheet${
              topCleanSheets.cs === 1 ? "" : "s"
            }`
          : "Log match stats to track",
    });
  }

  if (statConfig.motm) {
    awardCards.push({
      key: "most-motm",
      label: "Most MOTM Awards",
      name: topMotm && topMotm.motm > 0 ? topMotm.displayName : "—",
      subtext:
        topMotm && topMotm.motm > 0
          ? `${topMotm.motm} MOTM award${topMotm.motm === 1 ? "" : "s"}`
          : "Run Squad MOTM polls after games",
    });
  }

  awardCards.push({
    key: "fine-king",
    label: "Fine King",
    name: fineKing && fineKing.finesPence > 0 ? fineKing.displayName : "—",
    subtext:
      fineKing && fineKing.finesPence > 0
        ? `${formatPence(fineKing.finesPence)} in fines`
        : "Clean squad so far",
    isFineKing: true,
  });

  return (
    <div className="space-y-6">
      {/* Compact Action Row: Collapsible Filter Popover + Customize + Adjust Stats */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div ref={filterPopoverRef} className="relative">
          <button
            type="button"
            onClick={() => setFilterOpen((o) => !o)}
            aria-expanded={filterOpen}
            aria-haspopup="true"
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-bold tracking-tight transition ${
              activeFilterCount > 0
                ? "border-white/[0.24] bg-[#111114] text-white"
                : "border-white/[0.12] bg-[#111114] text-zinc-300 hover:border-white/[0.24] hover:text-white"
            }`}
          >
            <Filter className="h-3.5 w-3.5" />
            <span>Filter</span>
            {activeFilterCount > 0 && (
              <span className="num rounded-sm bg-white px-1.5 py-0.5 text-[10px] font-extrabold leading-none text-black">
                {activeFilterCount}
              </span>
            )}
          </button>

          {filterOpen && (
            <div className="absolute left-0 top-full z-[60] mt-2 w-72 rounded-lg border border-white/[0.1] bg-[#111114] p-3.5 shadow-2xl sm:w-80">
              <div className="flex items-center justify-between border-b border-white/[0.08] pb-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  Filter Stats
                </span>
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSeasonFilter(defaultSeason);
                      setCompFilter("ALL");
                      setPosGroupFilter("ALL");
                      setSlotFilter("ALL");
                    }}
                    className="text-[11px] font-semibold text-zinc-400 transition hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>

              <div className="mt-3 space-y-3">
                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Season
                  </label>
                  <select
                    value={seasonFilter}
                    onChange={(e) => setSeasonFilter(e.target.value)}
                    aria-label="Filter by season"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <option value="ALL_TIME">All-Time Club Records</option>
                    {seasons.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Competition
                  </label>
                  <select
                    value={compFilter}
                    onChange={(e) =>
                      setCompFilter(e.target.value as "ALL" | CompetitionType)
                    }
                    aria-label="Filter by competition"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <option value="ALL">All Competitions</option>
                    <option value="LEAGUE">League Only</option>
                    <option value="CUP">Cup Only</option>
                    <option value="FRIENDLY">Friendlies Only</option>
                  </select>
                </div>

                {teamFormat !== "FIVE_A_SIDE" && availableSlots.length > 0 && (
                  <div>
                    <label className="block text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                      Exact Slot
                    </label>
                    <select
                      value={slotFilter}
                      onChange={(e) => setSlotFilter(e.target.value)}
                      aria-label="Filter by exact slot played"
                      className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white"
                    >
                      <option value="ALL">All Exact Slots</option>
                      {availableSlots.map((sl) => (
                        <option key={sl} value={sl}>
                          Slot: {sl}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Position
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    {(["ALL", "GK", "DEF", "MID", "FWD"] as const).map(
                      (grp) => (
                        <button
                          key={grp}
                          type="button"
                          onClick={() => {
                            setPosGroupFilter(grp);
                            setSlotFilter("ALL");
                          }}
                          className={`rounded-md px-2.5 py-1 text-xs font-bold tracking-tight transition ${
                            posGroupFilter === grp
                              ? "bg-white text-black"
                              : "border border-white/[0.12] bg-[#050507] text-zinc-400 hover:text-white"
                          }`}
                        >
                          {grp === "ALL" ? "All Pos" : grp}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openCustomizeModal}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#111114] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-white/[0.24]"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Customize
            </button>
            {squad.length > 0 && (
              <button
                type="button"
                onClick={() => openAdjustModal()}
                className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200"
              >
                <Plus className="h-3.5 w-3.5" />
                Adjust Stats
              </button>
            )}
          </div>
        )}
      </div>

      {/* Team Performance KPI Cards */}
      <div>
        {canToggleLeagueSource && leaguePositionSummary && (
          <div className="mb-2 flex items-center justify-end">
            <div
              className="inline-flex rounded-md border border-white/[0.08] bg-[#111114] p-0.5 text-[11px] font-bold"
              role="group"
              aria-label="Stats data source"
            >
              <button
                type="button"
                onClick={() => setKpiSource("logged")}
                className={`rounded px-2.5 py-1 transition ${
                  effectiveKpiSource === "logged"
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Logged ({loggedPlayed})
              </button>
              <button
                type="button"
                onClick={() => setKpiSource("table")}
                className={`rounded px-2.5 py-1 transition ${
                  effectiveKpiSource === "table"
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:text-white"
                }`}
              >
                Table ({leaguePositionSummary.played})
              </button>
            </div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.08] lg:grid-cols-4">
          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>Record</span>
              <Trophy className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="mt-2 whitespace-nowrap font-sans text-xl font-black tabular-nums text-white sm:text-2xl">
              {teamStats.won}W · {teamStats.drawn}D · {teamStats.lost}L
            </div>
            <div className="mt-1.5 font-sans text-xs tabular-nums text-zinc-400">
              {teamStats.played} Played ·{" "}
              <span className="font-bold text-white">
                {teamStats.winPct}% Win
              </span>
            </div>
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>Goals & Clean Sheets</span>
              <Flame className="h-4 w-4 text-zinc-400" />
            </div>
            {hideGfGa ? (
              <>
                <div className="mt-2 font-sans text-xl font-black tabular-nums text-zinc-500 sm:text-2xl">
                  — / —
                </div>
                <div className="mt-1.5 font-sans text-xs tabular-nums text-zinc-400">
                  GD:{" "}
                  <strong
                    className={
                      teamStats.gd < 0 ? "text-[#EF4444]" : "text-white"
                    }
                  >
                    {teamStats.gd > 0 ? `+${teamStats.gd}` : teamStats.gd}
                  </strong>
                </div>
              </>
            ) : onlyGdTracked ? (
              <>
                <div className="mt-2 font-sans text-xl font-black tabular-nums text-white sm:text-2xl">
                  GD:{" "}
                  <span
                    className={
                      teamStats.gd < 0 ? "text-[#EF4444]" : "text-white"
                    }
                  >
                    {teamStats.gd > 0 ? `+${teamStats.gd}` : teamStats.gd}
                  </span>
                </div>
                <div className="mt-1.5 font-sans text-xs tabular-nums text-zinc-400">
                  {teamStats.cleanSheets} Clean Sheet
                  {teamStats.cleanSheets === 1 ? "" : "s"}
                </div>
              </>
            ) : (
              <>
                <div className="mt-2 font-sans text-xl font-black tabular-nums text-white sm:text-2xl">
                  {teamStats.gf}{" "}
                  <span className="text-sm font-medium text-zinc-400">GF</span>{" "}
                  / {teamStats.ga}{" "}
                  <span className="text-sm font-medium text-zinc-400">GA</span>
                </div>
                <div className="mt-1.5 font-sans text-xs tabular-nums text-zinc-400">
                  GD:{" "}
                  <strong
                    className={
                      teamStats.gd < 0 ? "text-[#EF4444]" : "text-white"
                    }
                  >
                    {teamStats.gd > 0 ? `+${teamStats.gd}` : teamStats.gd}
                  </strong>{" "}
                  · {teamStats.cleanSheets} Clean Sheet
                  {teamStats.cleanSheets === 1 ? "" : "s"}
                </div>
              </>
            )}
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>
                {isSmallSided ? "Goals/Game & Form" : "Home vs Away & Discipline"}
              </span>
              <Shield className="h-4 w-4 text-zinc-400" />
            </div>
            {isSmallSided ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="font-sans text-sm font-bold tabular-nums text-white">
                  {teamStats.played > 0
                    ? onlyGdTracked
                      ? `${
                          teamStats.gd / teamStats.played > 0 ? "+" : ""
                        }${(teamStats.gd / teamStats.played).toFixed(1)} GD/g`
                      : `${(teamStats.gf / teamStats.played).toFixed(1)} GF/g`
                    : "0.0 GF/g"}
                </span>
                {teamStats.form.length > 0 && (
                  <div className="flex items-center gap-1" aria-label="Recent form">
                    {teamStats.form.map((res, i) => (
                      <span
                        key={i}
                        className={`flex h-4 w-4 items-center justify-center rounded-[2px] text-[9px] font-black ${
                          res === "W"
                            ? "bg-emerald-500 text-black"
                            : res === "D"
                            ? "bg-amber-400 text-black"
                            : "bg-[#EF4444] text-white"
                        }`}
                      >
                        {res}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 font-sans text-sm font-bold tabular-nums text-white">
                Home: {teamStats.homeW}W / {teamStats.homeP}P · Away:{" "}
                {teamStats.awayW}W / {teamStats.awayP}P
              </div>
            )}
            <div className="mt-1.5 flex items-center gap-2.5 font-sans text-xs tabular-nums">
              <span className="inline-flex items-center gap-1 font-bold text-zinc-200">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-amber-400" />
                {totalDiscipline.y} YC
              </span>
              {statConfig.cards &&
                (teamFormat !== "FIVE_A_SIDE" || totalDiscipline.sb > 0) && (
                  <span className="font-bold text-zinc-400">
                    {totalDiscipline.sb} Sin-Bin
                  </span>
                )}
              <span className="inline-flex items-center gap-1 font-bold text-[#EF4444]">
                <span className="inline-block h-2.5 w-2 rounded-[1px] bg-[#EF4444]" />
                {totalDiscipline.r} RC
              </span>
            </div>
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>League Standing</span>
              <Award className="h-4 w-4 text-zinc-400" />
            </div>
            {leaguePositionSummary ? (
              <>
                <div className="mt-2 font-sans text-2xl font-black tabular-nums text-white">
                  #{leaguePositionSummary.position}{" "}
                  <span className="text-sm font-semibold text-zinc-400">
                    ({leaguePositionSummary.points} pts)
                  </span>
                </div>
                <div className="mt-1 flex items-center justify-between gap-2 text-xs text-zinc-400">
                  <span className="truncate">
                    {leaguePositionSummary.played}P ·{" "}
                    {leaguePositionSummary.goalDiff > 0
                      ? `+${leaguePositionSummary.goalDiff}`
                      : leaguePositionSummary.goalDiff}{" "}
                    GD · {leaguePositionSummary.competitionName}
                  </span>
                  <Link
                    href={`/teams/${teamSlug}/league`}
                    className="shrink-0 font-bold text-white hover:underline"
                  >
                    Table →
                  </Link>
                </div>
              </>
            ) : (
              <div className="mt-2">
                <p className="text-xs text-zinc-400">No table synced yet.</p>
                <Link
                  href={`/teams/${teamSlug}/league`}
                  className="mt-2 inline-block text-xs font-bold text-white hover:underline"
                >
                  Sync FA / Goals / Powerleague Table →
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Top Performers Podium */}
      <div
        className={`grid gap-px overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.08] ${
          awardCards.length === 1
            ? "grid-cols-1"
            : awardCards.length === 2
            ? "grid-cols-2"
            : awardCards.length === 3
            ? "grid-cols-2 lg:grid-cols-3"
            : "grid-cols-2 lg:grid-cols-4"
        }`}
      >
        {awardCards.map((card, idx) => {
          const isOddLast =
            awardCards.length > 1 &&
            awardCards.length % 2 === 1 &&
            idx === awardCards.length - 1;
          return (
            <div
              key={card.key}
              className={`bg-[#111114] p-4 ${
                isOddLast ? "col-span-2 lg:col-span-1" : ""
              }`}
            >
              <div className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                {card.isFineKing && (
                  <Gavel className="h-3 w-3 text-[#EF4444]" />
                )}
                {card.label}
              </div>
              <div className="mt-1.5 text-base font-extrabold text-white">
                {card.name}
              </div>
              <div className="font-sans text-xs tabular-nums text-zinc-400">
                {card.subtext}
              </div>
            </div>
          );
        })}
      </div>

      {/* Sortable Position-Aware Squad Stats Table */}
      <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111114]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-bold uppercase tracking-tight text-white">
              Player Statistics Leaderboard
              {posGroupFilter !== "ALL" && (
                <span className="ml-2 font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  · Playing {posGroupFilter}
                </span>
              )}
              {slotFilter !== "ALL" && (
                <span className="ml-2 font-sans text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                  · Slot: {slotFilter}
                </span>
              )}
            </h2>
          </div>
        </div>

        <div className="overflow-x-auto">
          {(() => {
            const showPositionsColumn =
              teamFormat !== "FIVE_A_SIDE" &&
              playerRows.some((p) => p.slotsPlayed.length > 0);
            return (
              <table
                className={`w-full text-left text-xs tabular-nums ${
                  showPositionsColumn ? "min-w-[540px]" : ""
                }`}
              >
                <thead className="border-b border-white/[0.08] bg-[#050507] text-[11px] uppercase tracking-wider text-zinc-400">
                  <tr>
                    <th className="sticky left-0 z-10 border-r border-white/[0.06] bg-[#050507] px-4 py-3">
                      <button
                        type="button"
                        onClick={() => handleSort("name")}
                        className={`inline-flex items-center gap-1 transition hover:text-white ${
                          sortBy === "name" ? "text-white" : "text-zinc-400"
                        }`}
                      >
                        Player {renderSortIndicator("name")}
                      </button>
                    </th>
                    {showPositionsColumn && (
                      <th className="px-3 py-3">Positions Played</th>
                    )}
                    {statConfig.appearances && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("apps")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "apps" ? "text-white" : "text-zinc-400"
                          }`}
                        >
                          Apps {renderSortIndicator("apps")}
                        </button>
                      </th>
                    )}
                    {statConfig.minutes && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("minutes")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "minutes"
                              ? "text-white"
                              : "text-zinc-400"
                          }`}
                        >
                          Mins {renderSortIndicator("minutes")}
                        </button>
                      </th>
                    )}
                    {statConfig.goals && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("goals")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "goals" ? "text-white" : "text-zinc-400"
                          }`}
                        >
                          G {renderSortIndicator("goals")}
                        </button>
                      </th>
                    )}
                    {statConfig.assists && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("assists")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "assists"
                              ? "text-white"
                              : "text-zinc-400"
                          }`}
                        >
                          A {renderSortIndicator("assists")}
                        </button>
                      </th>
                    )}
                    {statConfig.goals && statConfig.assists && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("ga")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "ga" ? "text-white" : "text-zinc-400"
                          }`}
                        >
                          G+A {renderSortIndicator("ga")}
                        </button>
                      </th>
                    )}
                    {statConfig.cleanSheets && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("cs")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "cs" ? "text-white" : "text-zinc-400"
                          }`}
                        >
                          CS {renderSortIndicator("cs")}
                        </button>
                      </th>
                    )}
                    {statConfig.motm && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("motm")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "motm" ? "text-white" : "text-zinc-400"
                          }`}
                        >
                          MOTM {renderSortIndicator("motm")}
                        </button>
                      </th>
                    )}
                    {statConfig.cards && (
                      <th className="px-3 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => handleSort("cards")}
                          className={`inline-flex items-center gap-1 transition hover:text-white ${
                            sortBy === "cards" ? "text-white" : "text-zinc-400"
                          }`}
                        >
                          Y / SB / R {renderSortIndicator("cards")}
                        </button>
                      </th>
                    )}
                    <th className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleSort("fines")}
                        className={`inline-flex items-center gap-1 transition hover:text-white ${
                          sortBy === "fines" ? "text-white" : "text-zinc-400"
                        }`}
                      >
                        Fines {renderSortIndicator("fines")}
                      </button>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.08]">
                  {playerRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={
                          (showPositionsColumn ? 3 : 2) +
                          (statConfig.appearances ? 1 : 0) +
                          (statConfig.minutes ? 1 : 0) +
                          (statConfig.goals ? 1 : 0) +
                          (statConfig.assists ? 1 : 0) +
                          (statConfig.goals && statConfig.assists ? 1 : 0) +
                          (statConfig.cleanSheets ? 1 : 0) +
                          (statConfig.motm ? 1 : 0) +
                          (statConfig.cards ? 1 : 0)
                        }
                        className="px-4 py-8 text-center text-zinc-500"
                      >
                        No appearances recorded for this filter yet.
                      </td>
                    </tr>
                  ) : (
                    playerRows.map((p) => (
                      <tr
                        key={p.id}
                        className="group transition hover:bg-white/[0.03]"
                      >
                        <td className="sticky left-0 z-10 border-r border-white/[0.06] bg-[#111114] px-4 py-2.5 group-hover:bg-[#16161a]">
                          <div className="flex items-center gap-2.5">
                            <JerseyIcon
                              number={p.shirtNumber ?? "—"}
                              primaryHex={primaryKitHex}
                              secondaryHex={secondaryKitHex}
                              kitPattern={kitPattern}
                              size="sm"
                            />
                            <div>
                              <div className="whitespace-nowrap font-bold text-white">
                                {p.displayName}
                              </div>
                              <div className="whitespace-nowrap text-[10px] text-zinc-500">
                                Pref:{" "}
                                {formatPlayerPosition(
                                  p.preferredSlot,
                                  p.preferredGroup
                                )}
                              </div>
                            </div>
                          </div>
                        </td>
                        {showPositionsColumn && (
                          <td className="px-3 py-2.5">
                            {p.slotsPlayed.length > 0 ? (
                              <div className="flex flex-wrap gap-1">
                                {p.slotsPlayed.map((sp) => (
                                  <span
                                    key={sp}
                                    className="rounded-sm border border-white/[0.08] bg-[#050507] px-1.5 py-0.5 text-[10px] font-bold text-zinc-300"
                                  >
                                    {sp}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-zinc-600">—</span>
                            )}
                          </td>
                        )}
                        {statConfig.appearances && (
                          <td
                            className={`px-3 py-2.5 text-center ${
                              p.apps === 0
                                ? "text-zinc-600"
                                : "font-semibold text-white"
                            }`}
                          >
                            {p.apps}
                            {statConfig.starterSub && p.subs > 0 && (
                              <span className="ml-1 text-[10px] font-normal text-zinc-400">
                                ({p.starts}+{p.subs})
                              </span>
                            )}
                          </td>
                        )}
                        {statConfig.minutes && (
                          <td
                            className={`px-3 py-2.5 text-center ${
                              p.mins === 0
                                ? "text-zinc-600"
                                : "font-semibold text-white"
                            }`}
                          >
                            {p.mins}&apos;
                          </td>
                        )}
                        {statConfig.goals && (
                          <td
                            className={`px-3 py-2.5 text-center text-sm ${
                              p.goals === 0
                                ? "text-zinc-600"
                                : "font-semibold text-white"
                            }`}
                          >
                            {p.goals}
                          </td>
                        )}
                        {statConfig.assists && (
                          <td
                            className={`px-3 py-2.5 text-center text-sm ${
                              p.assists === 0
                                ? "text-zinc-600"
                                : "font-semibold text-white"
                            }`}
                          >
                            {p.assists}
                          </td>
                        )}
                        {statConfig.goals && statConfig.assists && (
                          <td
                            className={`px-3 py-2.5 text-center ${
                              p.ga === 0
                                ? "text-zinc-600"
                                : "font-semibold text-white"
                            }`}
                          >
                            {p.ga}
                          </td>
                        )}
                        {statConfig.cleanSheets && (
                          <td
                            className={`px-3 py-2.5 text-center ${
                              p.cs === 0
                                ? "text-zinc-600"
                                : "font-semibold text-white"
                            }`}
                          >
                            {p.cs}
                          </td>
                        )}
                        {statConfig.motm && (
                          <td
                            className={`px-3 py-2.5 text-center ${
                              p.motm === 0
                                ? "text-zinc-600"
                                : "font-semibold text-white"
                            }`}
                          >
                            {p.motm}
                          </td>
                        )}
                        {statConfig.cards && (
                          <td className="px-3 py-2.5 text-center text-[11px] text-zinc-600">
                            <span
                              className={
                                p.yellows === 0
                                  ? "text-zinc-600"
                                  : "font-semibold text-white"
                              }
                            >
                              {p.yellows}
                            </span>{" "}
                            /{" "}
                            <span
                              className={
                                p.sinBins === 0
                                  ? "text-zinc-600"
                                  : "font-semibold text-zinc-300"
                              }
                            >
                              {p.sinBins}
                            </span>{" "}
                            /{" "}
                            <span
                              className={
                                p.reds === 0
                                  ? "text-zinc-600"
                                  : "font-semibold text-[#EF4444]"
                              }
                            >
                              {p.reds}
                            </span>
                          </td>
                        )}
                        <td
                          className={`px-4 py-2.5 text-right ${
                            p.finesPence === 0
                              ? "text-zinc-600"
                              : "font-semibold text-white"
                          }`}
                        >
                          {formatPence(p.finesPence)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
          </table>
            );
          })()}
        </div>
      </div>

      {/* Customize Stats Modal (Manager Only) */}
      {customizeOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setCustomizeOpen(false)}
        >
          <div
            className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111114] sm:max-w-md sm:rounded-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-lg font-bold uppercase tracking-tight text-white">
                  Customize Tracked Stats
                </h2>
                <p className="text-xs text-zinc-400">
                  Choose which stat columns appear on your leaderboard
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCustomizeOpen(false)}
                className="rounded-md border border-white/[0.12] bg-[#050507] p-2 text-zinc-400 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveConfig}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
                {configError && (
                  <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    {configError}
                  </div>
                )}

                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Quick Presets
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig({ ...FIVE_A_SIDE_SIMPLE_STAT_CONFIG })
                      }
                      className="rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-left text-xs font-bold text-white transition hover:border-white/[0.28]"
                    >
                      <div>5-a-side Simple</div>
                      <div className="mt-0.5 text-[10px] font-normal text-zinc-400">
                        Apps, Goals, MOTM
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftConfig({ ...DEFAULT_TEAM_STAT_CONFIG })
                      }
                      className="rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-left text-xs font-bold text-white transition hover:border-white/[0.28]"
                    >
                      <div>11-a-side Full</div>
                      <div className="mt-0.5 text-[10px] font-normal text-zinc-400">
                        All stats enabled
                      </div>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["appearances", "Appearances"],
                      ["goals", "Goals"],
                      ["assists", "Assists"],
                      ["cleanSheets", "Clean Sheets"],
                      ["motm", "MOTM Awards"],
                      ["minutes", "Minutes"],
                      ["starterSub", "Starter / Sub"],
                      ["cards", "Cards & Sin Bins"],
                    ] as const
                  ).map(([key, label]) => (
                    <label
                      key={key}
                      className="flex cursor-pointer items-center justify-between rounded-md border border-white/[0.08] bg-[#050507] px-3 py-2.5 text-xs font-semibold text-zinc-200"
                    >
                      <span>{label}</span>
                      <input
                        type="checkbox"
                        checked={draftConfig[key]}
                        onChange={(e) =>
                          setDraftConfig((prev) => ({
                            ...prev,
                            [key]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 rounded accent-white"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.08] bg-[#111114] px-5 py-3.5 sm:px-6">
                <button
                  type="button"
                  onClick={() => setCustomizeOpen(false)}
                  className="rounded-md border border-white/[0.12] bg-[#111114] px-4 py-2.5 text-xs font-semibold text-white hover:border-white/[0.24]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingConfig}
                  className="inline-flex items-center gap-1.5 rounded-md bg-white px-5 py-2.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:cursor-wait disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  {isSavingConfig ? "Saving…" : "Save Preferences"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Simple Adjust Player Stats Modal (No Match Required) */}
      {adjustOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setAdjustOpen(false)}
        >
          <div
            className="flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111114] sm:max-w-md sm:rounded-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div>
                <h2 className="font-display text-lg font-bold uppercase tracking-tight text-white">
                  Adjust Player Stats
                </h2>
                <p className="text-xs text-zinc-400">
                  Add or subtract season totals directly — no match needed
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustOpen(false)}
                className="rounded-md border border-white/[0.12] bg-[#050507] p-2 text-zinc-400 hover:text-white"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              onSubmit={handleSaveAdjust}
              className="flex min-h-0 flex-1 flex-col"
            >
              <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
                {adjustError && (
                  <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400">
                    {adjustError}
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Player
                  </label>
                  <select
                    value={adjustMemberId}
                    onChange={(e) => {
                      setAdjustMemberId(e.target.value);
                      setDeltas({});
                    }}
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2.5 text-xs font-semibold text-white"
                  >
                    {squad.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.shirtNumber ? `#${m.shirtNumber} ` : ""}
                        {m.displayName} (
                        {formatPlayerPosition(
                          m.preferredSlot,
                          m.preferredGroup
                        )}
                        )
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {(
                    [
                      statConfig.appearances
                        ? (["appearances", "Appearances", 1] as const)
                        : null,
                      statConfig.goals ? (["goals", "Goals", 1] as const) : null,
                      statConfig.assists
                        ? (["assists", "Assists", 1] as const)
                        : null,
                      statConfig.cleanSheets
                        ? (["cleanSheets", "Clean Sheets", 1] as const)
                        : null,
                      statConfig.motm ? (["motm", "MOTM", 1] as const) : null,
                      statConfig.minutes
                        ? (["minutes", "Minutes", 10] as const)
                        : null,
                      statConfig.cards
                        ? (["yellowCards", "Yellows", 1] as const)
                        : null,
                      statConfig.cards
                        ? (["sinBins", "Sin Bins", 1] as const)
                        : null,
                      statConfig.cards
                        ? (["redCards", "Reds", 1] as const)
                        : null,
                    ].filter(Boolean) as Array<
                      readonly [keyof StatOffsetDeltas, string, number]
                    >
                  ).map(([key, label, step]) => {
                    const currentVal = adjustCurrentTotals[key] ?? 0;
                    const delta = deltas[key] ?? 0;
                    const projected = Math.max(0, currentVal + delta);
                    const atFloor = currentVal + delta <= 0;
                    return (
                      <div
                        key={key}
                        className="rounded-md border border-white/[0.08] bg-[#050507] p-2.5"
                      >
                        <div className="flex items-baseline justify-between gap-1">
                          <span className="text-[11px] font-semibold text-zinc-300">
                            {label}
                          </span>
                          <span className="font-sans text-[10px] tabular-nums text-zinc-500">
                            {delta !== 0 ? (
                              <>
                                Current: {currentVal} →{" "}
                                <span className="font-bold text-white">
                                  {projected}
                                </span>
                              </>
                            ) : (
                              <>Current: {currentVal}</>
                            )}
                          </span>
                        </div>
                        <div className="mt-1.5 flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            disabled={atFloor}
                            onClick={() => stepDelta(key, -step, currentVal)}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.12] bg-[#111114] text-sm font-bold text-zinc-300 transition hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
                          >
                            -{step > 1 ? step : ""}
                          </button>
                          <span
                            className={`min-w-[2.2rem] text-center font-sans text-sm font-black tabular-nums ${
                              delta > 0
                                ? "text-white"
                                : delta < 0
                                ? "text-[#EF4444]"
                                : "text-zinc-500"
                            }`}
                          >
                            {delta > 0 ? `+${delta}` : delta}
                          </span>
                          <button
                            type="button"
                            onClick={() => stepDelta(key, step, currentVal)}
                            className="flex h-8 w-8 items-center justify-center rounded-md border border-white/[0.12] bg-[#111114] text-sm font-bold text-zinc-300 transition hover:text-white"
                          >
                            +{step > 1 ? step : ""}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.08] bg-[#111114] px-5 py-3.5 sm:px-6">
                <button
                  type="button"
                  onClick={() => setAdjustOpen(false)}
                  className="rounded-md border border-white/[0.12] bg-[#111114] px-4 py-2.5 text-xs font-semibold text-white hover:border-white/[0.24]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingAdjust}
                  className="inline-flex items-center gap-1.5 rounded-md bg-white px-5 py-2.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:cursor-wait disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  {isSavingAdjust ? "Applying…" : "Apply Adjustments"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
