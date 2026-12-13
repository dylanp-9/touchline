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
import type {
  ParsedDivisionResultRow,
  ParsedFixtureRow,
  ParsedStandingRow,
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
