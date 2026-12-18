"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  getUserTeamAccess,
  verifyCompetitionBelongsToTeam,
} from "@/lib/permissions";
import {
  ensureLeagueSourceWithApiKey,
  executeRemoteSourcePull,
  generateSyncKey,
  persistLeagueSyncBundle,
} from "@/lib/league-ingest-service";
import {
  normalizeName,
  type ParsedDivisionResultRow,
  type ParsedFixtureRow,
  type ParsedStandingRow,
} from "@/lib/league-sync";
import type { LeagueSourceProvider } from "@prisma/client";

function revalidateLeaguePaths(teamSlug: string) {
  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/league`);
  revalidatePath(`/teams/${teamSlug}/stats`);
  revalidatePath(`/teams/${teamSlug}/fixtures`);
}

export async function saveLeagueSourceConfigAction(payload: {
  teamId: string;
  teamSlug: string;
  competitionId: string;
  provider: LeagueSourceProvider;
  sourceUrl: string | null;
  icalFeedUrl: string | null;
  divisionCode: string | null;
  teamAlias: string | null;
  faSnippetCode: string | null;
  autoSyncEnabled: boolean;
  syncIntervalHours: number;
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can configure league connectors." };
  }

  const comp = await verifyCompetitionBelongsToTeam(
    payload.competitionId,
    payload.teamId
  );
  if (!comp) {
    return { error: "Competition does not belong to this team." };
  }

  const existing = await prisma.leagueDataSource.findFirst({
    where: {
      teamId: payload.teamId,
      competitionId: payload.competitionId,
    },
  });

  const safeHours = Math.max(
    1,
    Math.min(168, Math.trunc(payload.syncIntervalHours || 6))
  );

  if (existing) {
    await prisma.leagueDataSource.update({
      where: { id: existing.id },
      data: {
        provider: payload.provider,
        sourceUrl: payload.sourceUrl?.trim() || null,
        icalFeedUrl: payload.icalFeedUrl?.trim() || null,
        divisionCode: payload.divisionCode?.trim() || null,
        teamAlias: payload.teamAlias?.trim() || null,
        faSnippetCode: payload.faSnippetCode?.trim() || null,
        autoSyncEnabled: payload.autoSyncEnabled,
        syncIntervalHours: safeHours,
        syncApiKey: existing.syncApiKey ?? generateSyncKey(),
      },
    });
  } else {
    await prisma.leagueDataSource.create({
      data: {
        teamId: payload.teamId,
        competitionId: payload.competitionId,
        provider: payload.provider,
        sourceUrl: payload.sourceUrl?.trim() || null,
        icalFeedUrl: payload.icalFeedUrl?.trim() || null,
        divisionCode: payload.divisionCode?.trim() || null,
        teamAlias: payload.teamAlias?.trim() || null,
        faSnippetCode: payload.faSnippetCode?.trim() || null,
        autoSyncEnabled: payload.autoSyncEnabled,
        syncIntervalHours: safeHours,
        syncApiKey: generateSyncKey(),
      },
    });
  }

  if (payload.teamAlias?.trim()) {
    await prisma.competition.update({
      where: { id: payload.competitionId },
      data: { externalTeamAlias: payload.teamAlias.trim() },
    });
  }

  revalidateLeaguePaths(payload.teamSlug);
  return { success: "Automated sync & connector configuration saved!" };
}

export async function rotateLeagueSyncApiKeyAction(
  teamId: string,
  teamSlug: string,
  competitionId: string
) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only managers can rotate sync API keys." };
  }

  const comp = await verifyCompetitionBelongsToTeam(competitionId, teamId);
  if (!comp) {
    return { error: "Competition does not belong to this team." };
  }

  const existing = await ensureLeagueSourceWithApiKey(
    teamId,
    competitionId,
    ""
  );
  const nextKey = generateSyncKey();

  await prisma.leagueDataSource.update({
    where: { id: existing.id },
    data: { syncApiKey: nextKey },
  });

  revalidateLeaguePaths(teamSlug);
  return { success: "Rotated Sync API Key!", syncApiKey: nextKey };
}

export async function runAutomatedPullNowAction(payload: {
  teamId: string;
  teamSlug: string;
  competitionId: string;
  provider: LeagueSourceProvider;
  sourceUrl: string | null;
  icalFeedUrl: string | null;
  teamAlias: string | null;
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { ok: false, message: "Only managers can trigger live league syncs." };
  }

  const comp = await verifyCompetitionBelongsToTeam(
    payload.competitionId,
    payload.teamId
  );
  if (!comp) {
    return { ok: false, message: "Competition does not belong to this team." };
  }

  const src = await ensureLeagueSourceWithApiKey(
    payload.teamId,
    payload.competitionId,
    payload.teamAlias ?? ""
  );

  await prisma.leagueDataSource.update({
    where: { id: src.id },
    data: {
      provider: payload.provider,
      sourceUrl: payload.sourceUrl?.trim() || null,
      icalFeedUrl: payload.icalFeedUrl?.trim() || null,
      teamAlias: payload.teamAlias?.trim() || src.teamAlias,
    },
  });

  const triggerType =
    payload.icalFeedUrl?.trim() && !payload.sourceUrl?.trim()
      ? "ICAL_SYNC"
      : "URL_FETCH";

  const result = await executeRemoteSourcePull(src.id, triggerType);
  revalidateLeaguePaths(payload.teamSlug);
  return result;
}

export async function syncParsedLeagueBundleAction(payload: {
  teamId: string;
  teamSlug: string;
  competitionId: string;
  provider: LeagueSourceProvider;
  teamAlias: string | null;
  standings?: ParsedStandingRow[];
  fixtures?: ParsedFixtureRow[];
  results?: ParsedDivisionResultRow[];
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can sync league data." };
  }

  const comp = await verifyCompetitionBelongsToTeam(
    payload.competitionId,
    payload.teamId
  );
  if (!comp) {
    return { error: "Competition does not belong to this team." };
  }

  const saved = await persistLeagueSyncBundle({
    teamId: payload.teamId,
    competitionId: payload.competitionId,
    provider: payload.provider,
    triggerType: "SMART_PASTE",
    teamAlias: payload.teamAlias,
    standings: payload.standings,
    fixtures: payload.fixtures,
    results: payload.results,
  });

  revalidateLeaguePaths(payload.teamSlug);
  return { success: saved.summaryMessage };
}

export async function deleteDivisionResultAction(
  teamId: string,
  teamSlug: string,
  competitionId: string,
  resultId: string
): Promise<{ success?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can delete division results." };
  }

  const comp = await verifyCompetitionBelongsToTeam(competitionId, teamId);
  if (!comp) {
    return { error: "Competition does not belong to this team." };
  }

  const deleted = await prisma.leagueDivisionResult.deleteMany({
    where: {
      id: resultId,
      competitionId,
    },
  });

  if (deleted.count === 0) {
    return { error: "Result not found or already deleted." };
  }

  revalidateLeaguePaths(teamSlug);
  return { success: "Division result deleted." };
}

export interface OpponentH2HTopScorer {
  squadMemberId: string;
  name: string;
  goals: number;
  appearances: number;
}

export interface OpponentH2HPastResult {
  id: string;
  kickoffIso: string;
  dateLabel: string;
  competitionName: string;
  venueType: string;
  teamGoals: number;
  opponentGoals: number;
  outcome: "W" | "D" | "L";
  goalscorers: Array<{ name: string; goals: number }>;
}

export interface OpponentH2HNextMeeting {
  id: string;
  kickoffIso: string;
  dateLabel: string;
  timeLabel: string;
  competitionName: string;
  venueType: string;
  venueName: string | null;
}

export interface OpponentH2HStanding {
  competitionName: string;
  position: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: string | null;
}

export interface OpponentH2HData {
  opponentName: string;
  record: {
    played: number;
    won: number;
    drawn: number;
    lost: number;
    goalsFor: number;
    goalsAgainst: number;
  };
  topScorers: OpponentH2HTopScorer[];
  pastResults: OpponentH2HPastResult[];
  nextMeeting: OpponentH2HNextMeeting | null;
  standing: OpponentH2HStanding | null;
}

function stripClubSuffixes(normalized: string): string {
  return normalized
    .replace(/\b(?:a?fc|cf)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function opponentsMatch(nameA: string, nameB: string): boolean {
  const normA = normalizeName(nameA);
  const normB = normalizeName(nameB);
  if (!normA || !normB) return false;
  if (normA === normB) return true;
  const strippedA = stripClubSuffixes(normA);
  const strippedB = stripClubSuffixes(normB);
  return Boolean(strippedA && strippedB && strippedA === strippedB);
}

export async function getOpponentH2HAction(
  teamId: string,
  opponentName: string
): Promise<{ data?: OpponentH2HData; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access || access.isPendingApproval) {
    return { error: "You do not have access to this team." };
  }

  const cleanOpponent = opponentName.trim();
  if (!cleanOpponent) {
    return { error: "Opponent name is required." };
  }

  const [allFixtures, activeStandings] = await Promise.all([
    prisma.fixture.findMany({
      where: {
        competition: {
          season: {
            teamId,
          },
        },
      },
      include: {
        competition: {
          select: { name: true },
        },
        appearances: {
          include: {
            squadMember: {
              select: {
                id: true,
                displayName: true,
                nickname: true,
              },
            },
          },
        },
      },
      orderBy: { kickoffAt: "asc" },
    }),
    prisma.leagueStandingRow.findMany({
      where: {
        isOurTeam: false,
        competition: {
          season: {
            teamId,
            isActive: true,
          },
        },
      },
      include: {
        competition: {
          select: { name: true, createdAt: true },
        },
      },
      orderBy: [{ competition: { createdAt: "asc" } }, { position: "asc" }],
    }),
  ]);

  const matchedFixtures = allFixtures.filter((fx) =>
    opponentsMatch(fx.opponent, cleanOpponent)
  );

  const completedFixtures = matchedFixtures
    .filter((fx) => fx.status === "COMPLETED")
    .sort((a, b) => b.kickoffAt.getTime() - a.kickoffAt.getTime());

  const now = new Date();
  const nextScheduled =
    matchedFixtures.find(
      (fx) => fx.status === "SCHEDULED" && fx.kickoffAt >= now
    ) ??
    matchedFixtures.find((fx) => fx.status === "SCHEDULED") ??
    null;

  let won = 0;
  let drawn = 0;
  let lost = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;

  const scorerMap = new Map<
    string,
    { squadMemberId: string; name: string; goals: number; appearances: number }
  >();

  const pastResults: OpponentH2HPastResult[] = completedFixtures.map((fx) => {
    const tg = fx.teamGoals ?? 0;
    const og = fx.opponentGoals ?? 0;
    goalsFor += tg;
    goalsAgainst += og;

    let outcome: "W" | "D" | "L" = "D";
    if (tg > og) {
      won += 1;
      outcome = "W";
    } else if (tg < og) {
      lost += 1;
      outcome = "L";
    } else {
      drawn += 1;
    }

    const matchScorers: Array<{ name: string; goals: number }> = [];

    for (const app of fx.appearances) {
      const playerName =
        app.squadMember.nickname?.trim() || app.squadMember.displayName;
      const played =
        app.appearanceType === "STARTER" ||
        app.appearanceType === "SUB_PLAYED" ||
        app.goals > 0;

      if (played) {
        const current = scorerMap.get(app.squadMemberId) ?? {
          squadMemberId: app.squadMemberId,
          name: playerName,
          goals: 0,
          appearances: 0,
        };
        current.appearances += 1;
        current.goals += app.goals;
        scorerMap.set(app.squadMemberId, current);
      }

      if (app.goals > 0) {
        matchScorers.push({ name: playerName, goals: app.goals });
      }
    }

    matchScorers.sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));

    return {
      id: fx.id,
      kickoffIso: fx.kickoffAt.toISOString(),
      dateLabel: fx.kickoffAt.toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      }),
      competitionName: fx.competition.name,
      venueType: fx.venueType,
      teamGoals: tg,
      opponentGoals: og,
      outcome,
      goalscorers: matchScorers,
    };
  });

  const topScorers = Array.from(scorerMap.values())
    .filter((s) => s.goals > 0)
    .sort(
      (a, b) =>
        b.goals - a.goals ||
        a.appearances - b.appearances ||
        a.name.localeCompare(b.name)
    )
    .slice(0, 5);

  const nextMeeting: OpponentH2HNextMeeting | null = nextScheduled
    ? {
        id: nextScheduled.id,
        kickoffIso: nextScheduled.kickoffAt.toISOString(),
        dateLabel: nextScheduled.kickoffAt.toLocaleDateString("en-GB", {
          weekday: "short",
          day: "numeric",
          month: "short",
          year: "numeric",
        }),
        timeLabel: nextScheduled.kickoffAt.toLocaleTimeString("en-GB", {
          hour: "2-digit",
          minute: "2-digit",
        }),
        competitionName: nextScheduled.competition.name,
        venueType: nextScheduled.venueType,
        venueName: nextScheduled.venueName,
      }
    : null;

  const matchedStanding = activeStandings.find((row) =>
    opponentsMatch(row.teamName, cleanOpponent)
  );

  const standing: OpponentH2HStanding | null = matchedStanding
    ? {
        competitionName: matchedStanding.competition.name,
        position: matchedStanding.position,
        played: matchedStanding.played,
        won: matchedStanding.won,
        drawn: matchedStanding.drawn,
        lost: matchedStanding.lost,
        goalsFor: matchedStanding.goalsFor,
        goalsAgainst: matchedStanding.goalsAgainst,
        goalDiff: matchedStanding.goalDiff,
        points: matchedStanding.points,
        form: matchedStanding.form,
      }
    : null;

  return {
    data: {
      opponentName: cleanOpponent,
      record: {
        played: completedFixtures.length,
        won,
        drawn,
        lost,
        goalsFor,
        goalsAgainst,
      },
      topScorers,
      pastResults,
      nextMeeting,
      standing,
    },
  };
}
