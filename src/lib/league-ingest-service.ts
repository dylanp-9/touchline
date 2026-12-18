import crypto from "crypto";
import { prisma } from "@/lib/prisma";
import { MATCH_FORMATS } from "@/lib/formats";
import {
  normalizeName,
  parseIcalFixtures,
  parseMultiTableWebPage,
  type ParsedDivisionResultRow,
  type ParsedFixtureRow,
  type ParsedStandingRow,
} from "@/lib/league-sync";
import type { LeagueSourceProvider } from "@prisma/client";

export function generateSyncKey(): string {
  return `lsync_${crypto.randomBytes(12).toString("hex")}`;
}

export async function ensureLeagueSourceWithApiKey(
  teamId: string,
  competitionId: string,
  defaultTeamAlias: string
) {
  let existing = await prisma.leagueDataSource.findFirst({
    where: { teamId, competitionId },
  });

  if (!existing) {
    existing = await prisma.leagueDataSource.create({
      data: {
        teamId,
        competitionId,
        provider: "FA_FULL_TIME",
        teamAlias: defaultTeamAlias,
        syncApiKey: generateSyncKey(),
        autoSyncEnabled: true,
        syncIntervalHours: 6,
      },
    });
  } else if (!existing.syncApiKey) {
    existing = await prisma.leagueDataSource.update({
      where: { id: existing.id },
      data: { syncApiKey: generateSyncKey() },
    });
  }

  return existing;
}

export interface PersistLeagueSyncParams {
  teamId: string;
  competitionId: string;
  provider: LeagueSourceProvider;
  triggerType:
    | "URL_FETCH"
    | "ICAL_SYNC"
    | "BOOKMARKLET"
    | "PARTNER_WEBHOOK"
    | "SMART_PASTE"
    | "AUTO_REFRESH";
  teamAlias?: string | null;
  standings?: ParsedStandingRow[];
  fixtures?: ParsedFixtureRow[];
  results?: ParsedDivisionResultRow[];
}

export async function persistLeagueSyncBundle(
  params: PersistLeagueSyncParams
): Promise<{
  standingsSaved: number;
  fixturesUpserted: number;
  resultsSaved: number;
  summaryMessage: string;
}> {
  const team = await prisma.team.findUnique({
    where: { id: params.teamId },
    select: { format: true, defaultDurationMins: true, name: true },
  });
  if (!team) {
    throw new Error("Team not found for league sync.");
  }

  const formatDef = MATCH_FORMATS[team.format];
  const standings = params.standings ?? [];
  const fixtures = params.fixtures ?? [];
  const results = params.results ?? [];

  let standingsSaved = 0;
  let fixturesUpserted = 0;
  let resultsSaved = 0;

  // 1. Replace Standings snapshot if provided
  if (standings.length > 0) {
    await prisma.$transaction([
      prisma.leagueStandingRow.deleteMany({
        where: { competitionId: params.competitionId },
      }),
      prisma.leagueStandingRow.createMany({
        data: standings.map((r, idx) => ({
          competitionId: params.competitionId,
          position: Math.trunc(r.position) || idx + 1,
          teamName: r.teamName.trim(),
          isOurTeam: Boolean(r.isOurTeam),
          played: Math.trunc(r.played),
          won: Math.trunc(r.won),
          drawn: Math.trunc(r.drawn),
          lost: Math.trunc(r.lost),
          goalsFor: Math.trunc(r.goalsFor),
          goalsAgainst: Math.trunc(r.goalsAgainst),
          goalDiff: Math.trunc(r.goalDiff),
          points: Math.trunc(r.points),
          form: r.form?.trim() || null,
        })),
      }),
    ]);
    standingsSaved = standings.length;
  }

  // 2. Upsert Upcoming Fixtures (updates kickoffAt/venueName if league rescheduled!)
  // If a fixture row includes a competitionName (e.g. from CSV Date,Time,Home,Away,Venue,Competition),
  // match or create that competition inside the same season; otherwise default to params.competitionId.
  let seasonCompetitions: Array<{ id: string; name: string }> | null = null;
  let activeSeasonId: string | null = null;

  const resolveFixtureCompetitionId = async (
    competitionName?: string | null
  ): Promise<string> => {
    const cleanName = competitionName?.trim();
    if (!cleanName) return params.competitionId;

    if (seasonCompetitions === null) {
      const baseComp = await prisma.competition.findUnique({
        where: { id: params.competitionId },
        select: { seasonId: true },
      });
      activeSeasonId = baseComp?.seasonId ?? null;
      if (activeSeasonId) {
        seasonCompetitions = await prisma.competition.findMany({
          where: { seasonId: activeSeasonId },
          select: { id: true, name: true },
        });
      } else {
        seasonCompetitions = [];
      }
    }

    const match = seasonCompetitions.find(
      (c) => c.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (match) return match.id;

    if (!activeSeasonId) return params.competitionId;

    const lower = cleanName.toLowerCase();
    const inferredType =
      lower.includes("cup") ||
      lower.includes("trophy") ||
      lower.includes("shield")
        ? "CUP"
        : lower.includes("friendly")
        ? "FRIENDLY"
        : "LEAGUE";

    const createdComp = await prisma.competition.create({
      data: {
        seasonId: activeSeasonId,
        name: cleanName,
        type: inferredType,
        externalTeamAlias: params.teamAlias ?? team.name,
      },
      select: { id: true, name: true },
    });
    seasonCompetitions.push(createdComp);
    return createdComp.id;
  };

  const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;

  for (const fx of fixtures) {
    const targetCompId = await resolveFixtureCompetitionId(fx.competitionName);
    const fxKickoff = new Date(fx.kickoffIso);

    let existing = await prisma.fixture.findFirst({
      where: {
        competitionId: targetCompId,
        externalFixtureKey: fx.externalFixtureKey,
      },
    });

    let matchedViaFallback = false;

    if (!existing) {
      const fxNormOpp = normalizeName(fx.opponent);
      const fxDay = fxKickoff.toISOString().slice(0, 10);

      if (fxNormOpp) {
        const scheduledCandidates = await prisma.fixture.findMany({
          where: {
            competitionId: targetCompId,
            status: { not: "COMPLETED" },
          },
        });

        const fallbackMatch = scheduledCandidates.find((candidate) => {
          const candNormOpp = normalizeName(candidate.opponent);
          if (!candNormOpp) return false;

          const diffMs = Math.abs(
            candidate.kickoffAt.getTime() - fxKickoff.getTime()
          );
          if (candNormOpp === fxNormOpp && diffMs <= FOURTEEN_DAYS_MS) {
            return true;
          }

          const candDay = candidate.kickoffAt.toISOString().slice(0, 10);
          if (
            candDay === fxDay &&
            (candNormOpp.includes(fxNormOpp) || fxNormOpp.includes(candNormOpp))
          ) {
            return true;
          }

          return false;
        });

        if (fallbackMatch) {
          existing = fallbackMatch;
          matchedViaFallback = true;
        }
      }
    }

    if (existing) {
      if (existing.status !== "COMPLETED") {
        await prisma.fixture.update({
          where: { id: existing.id },
          data: {
            kickoffAt: fxKickoff,
            ...(fx.venueName ? { venueName: fx.venueName } : {}),
            ...(matchedViaFallback
              ? { externalFixtureKey: fx.externalFixtureKey }
              : {}),
          },
        });
        fixturesUpserted += 1;
      }
    } else {
      await prisma.fixture.create({
        data: {
          competitionId: targetCompId,
          opponent: fx.opponent,
          venueType: fx.venueType,
          venueName: fx.venueName,
          kickoffAt: fxKickoff,
          durationMins: team.defaultDurationMins,
          externalFixtureKey: fx.externalFixtureKey,
          lineupPeriods: {
            create: {
              label: `Starting ${formatDef.playersOnPitch}`,
              periodOrder: 0,
              formationCode: formatDef.defaultFormation,
            },
          },
        },
      });
      fixturesUpserted += 1;
    }
  }

  // 3. Upsert Division Rival Results
  for (const res of results) {
    await prisma.leagueDivisionResult.upsert({
      where: {
        competitionId_externalKey: {
          competitionId: params.competitionId,
          externalKey: res.externalKey,
        },
      },
      update: {
        dateLabel: res.dateLabel,
        playedAt: res.playedIso ? new Date(res.playedIso) : null,
        homeGoals: Math.trunc(res.homeGoals),
        awayGoals: Math.trunc(res.awayGoals),
        involvesOurTeam: Boolean(res.involvesOurTeam),
      },
      create: {
        competitionId: params.competitionId,
        dateLabel: res.dateLabel,
        playedAt: res.playedIso ? new Date(res.playedIso) : null,
        homeTeam: res.homeTeam.trim(),
        awayTeam: res.awayTeam.trim(),
        homeGoals: Math.trunc(res.homeGoals),
        awayGoals: Math.trunc(res.awayGoals),
        involvesOurTeam: Boolean(res.involvesOurTeam),
        externalKey: res.externalKey,
      },
    });
    resultsSaved += 1;
  }

  const parts = [];
  if (standingsSaved > 0) parts.push(`${standingsSaved} standings rows`);
  if (fixturesUpserted > 0) parts.push(`${fixturesUpserted} fixtures`);
  if (resultsSaved > 0) parts.push(`${resultsSaved} division results`);
  const summaryMessage =
    parts.length > 0
      ? `Synced ${parts.join(", ")} via ${params.triggerType}.`
      : `Sync completed via ${params.triggerType} (no new changes).`;

  // 4. Update LeagueDataSource & append LeagueSyncLog
  const existingSource = await prisma.leagueDataSource.findFirst({
    where: {
      teamId: params.teamId,
      competitionId: params.competitionId,
    },
  });

  if (existingSource) {
    await prisma.leagueDataSource.update({
      where: { id: existingSource.id },
      data: {
        provider: params.provider,
        ...(params.teamAlias ? { teamAlias: params.teamAlias } : {}),
        lastSyncedAt: new Date(),
        lastSyncStatus: "SUCCESS",
        lastSyncNote: summaryMessage,
      },
    });
  } else {
    await prisma.leagueDataSource.create({
      data: {
        teamId: params.teamId,
        competitionId: params.competitionId,
        provider: params.provider,
        teamAlias: params.teamAlias ?? null,
        lastSyncedAt: new Date(),
        lastSyncStatus: "SUCCESS",
        lastSyncNote: summaryMessage,
      },
    });
  }

  await prisma.leagueSyncLog.create({
    data: {
      teamId: params.teamId,
      competitionId: params.competitionId,
      provider: params.provider,
      triggerType: params.triggerType,
      status: "SUCCESS",
      standingsCount: standingsSaved,
      fixturesCount: fixturesUpserted,
      resultsCount: resultsSaved,
      message: summaryMessage,
    },
  });

  return {
    standingsSaved,
    fixturesUpserted,
    resultsSaved,
    summaryMessage,
  };
}

/**
 * Automated remote pull for a configured LeagueDataSource:
 * - Pulls iCal (.ics / webcal://) fixture feed if configured.
 * - Pulls public HTML URL (Spawtz/Powerleague, open league pages) if configured,
 *   extracting Standings, Fixtures, and Division Results simultaneously while
 *   never attempting to bypass Cloudflare/CAPTCHA blocks.
 */
export async function executeRemoteSourcePull(
  sourceId: string,
  triggerType: "AUTO_REFRESH" | "URL_FETCH" | "ICAL_SYNC"
): Promise<{
  ok: boolean;
  botProtected?: boolean;
  message: string;
}> {
  const src = await prisma.leagueDataSource.findUnique({
    where: { id: sourceId },
    include: {
      team: { include: { club: true } },
      competition: true,
    },
  });
  if (!src) {
    return { ok: false, message: "League data source not found." };
  }

  const aliases = [
    src.teamAlias,
    src.competition.externalTeamAlias,
    src.team.name,
    src.team.club.name,
  ].filter((x): x is string => Boolean(x));

  let standings: ParsedStandingRow[] = [];
  let fixtures: ParsedFixtureRow[] = [];
  let results: ParsedDivisionResultRow[] = [];

  // 1. Fetch iCal (.ics / webcal://) feed if present
  if (src.icalFeedUrl?.trim()) {
    const normalizedIcalUrl = src.icalFeedUrl
      .trim()
      .replace(/^webcal:\/\//i, "https://");
    try {
      const res = await fetch(normalizedIcalUrl, {
        headers: {
          "User-Agent": "Touchline/1.0 (Grassroots Calendar Sync)",
          Accept: "text/calendar,text/plain,*/*",
        },
        signal: AbortSignal.timeout(8000),
      });
      if (res.ok) {
        const icsText = await res.text();
        if (icsText.includes("BEGIN:VCALENDAR")) {
          fixtures.push(...parseIcalFixtures(icsText, aliases));
        }
      }
    } catch {
      // Log note below if nothing else succeeded
    }
  }

  // 2. Fetch public HTML division URL if present
  if (src.sourceUrl?.trim() && /^https?:\/\//i.test(src.sourceUrl.trim())) {
    try {
      const res = await fetch(src.sourceUrl.trim(), {
        headers: {
          "User-Agent": "Touchline/1.0 (Grassroots League Table Sync)",
          Accept: "text/html,application/xhtml+xml,text/plain",
        },
        signal: AbortSignal.timeout(8000),
      });

      if (res.status === 403 || res.status === 429 || res.status === 503) {
        const msg =
          "Target league site returned an anti-bot challenge (HTTP " +
          res.status +
          "). Use the 1-Click Browser Bookmarklet or Smart Paste instead.";
        await prisma.leagueDataSource.update({
          where: { id: src.id },
          data: { lastSyncStatus: "BOT_PROTECTED", lastSyncNote: msg },
        });
        await prisma.leagueSyncLog.create({
          data: {
            teamId: src.teamId,
            competitionId: src.competitionId,
            provider: src.provider,
            triggerType,
            status: "BOT_PROTECTED",
            message: msg,
          },
        });
        return { ok: false, botProtected: true, message: msg };
      }

      const body = await res.text();
      const lower = body.toLowerCase();
      if (
        lower.includes("cf-turnstile") ||
        lower.includes("verify you are human") ||
        lower.includes("captcha")
      ) {
        const msg =
          "Page is gated by human-verification / CAPTCHA. Open the page in your browser and click your '⚽ Push to Touchline' Bookmarklet!";
        await prisma.leagueDataSource.update({
          where: { id: src.id },
          data: { lastSyncStatus: "BOT_PROTECTED", lastSyncNote: msg },
        });
        await prisma.leagueSyncLog.create({
          data: {
            teamId: src.teamId,
            competitionId: src.competitionId,
            provider: src.provider,
            triggerType,
            status: "BOT_PROTECTED",
            message: msg,
          },
        });
        return { ok: false, botProtected: true, message: msg };
      }

      if (body.includes("BEGIN:VCALENDAR")) {
        fixtures.push(...parseIcalFixtures(body, aliases));
      } else {
        const extracted = parseMultiTableWebPage(body, aliases);
        standings = extracted.standings;
        fixtures.push(...extracted.fixtures);
        results.push(...extracted.results);
      }
    } catch {
      if (fixtures.length === 0) {
        const msg =
          "Could not reach source URL from server — check the URL or use the 1-Click Bookmarklet / Smart Paste.";
        await prisma.leagueSyncLog.create({
          data: {
            teamId: src.teamId,
            competitionId: src.competitionId,
            provider: src.provider,
            triggerType,
            status: "ERROR",
            message: msg,
          },
        });
        return { ok: false, message: msg };
      }
    }
  }

  if (
    standings.length === 0 &&
    fixtures.length === 0 &&
    results.length === 0
  ) {
    const msg =
      "Connected cleanly, but no tables/VEVENTs were found in static HTML (site may render via client JS — use the 1-Click Browser Bookmarklet!).";
    await prisma.leagueSyncLog.create({
      data: {
        teamId: src.teamId,
        competitionId: src.competitionId,
        provider: src.provider,
        triggerType,
        status: "EMPTY",
        message: msg,
      },
    });
    return { ok: false, message: msg };
  }

  const saved = await persistLeagueSyncBundle({
    teamId: src.teamId,
    competitionId: src.competitionId,
    provider: src.provider,
    triggerType,
    standings,
    fixtures,
    results,
  });

  return { ok: true, message: saved.summaryMessage };
}
