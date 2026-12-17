import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import {
  ensureLeagueSourceWithApiKey,
  executeRemoteSourcePull,
} from "@/lib/league-ingest-service";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import {
  LeagueHubClient,
  type CompetitionLeagueData,
} from "@/components/LeagueHubClient";

export default async function TeamLeaguePage({
  params,
}: {
  params: Promise<{ teamSlug: string }>;
}) {
  const { teamSlug } = await params;
  const user = await requireUser(`/teams/${teamSlug}/league`);

  const teamCheck = await prisma.team.findUnique({
    where: { slug: teamSlug },
    include: {
      club: true,
      seasons: {
        where: { isActive: true },
        take: 1,
        include: { competitions: { orderBy: { createdAt: "asc" } } },
      },
    },
  });

  if (!teamCheck) notFound();

  const [access, navTeams] = await Promise.all([
    getUserTeamAccess(user.id, teamCheck.id),
    getUserAccessibleTeams(user.id),
  ]);
  if (!access) redirect("/dashboard");
  if (access.isPendingApproval)
    redirect(`/teams/${teamCheck.slug}?claimed=pending`);

  // Ensure active season + default competition exist
  let activeSeasonId = teamCheck.seasons[0]?.id;
  if (!activeSeasonId) {
    const createdSeason = await prisma.season.create({
      data: {
        teamId: teamCheck.id,
        name: "2026/27 Season",
        isActive: true,
        startDate: new Date(),
        competitions: {
          create: {
            name: "League Division",
            type: "LEAGUE",
            externalTeamAlias: teamCheck.name,
          },
        },
      },
    });
    activeSeasonId = createdSeason.id;
  } else if (teamCheck.seasons[0].competitions.length === 0) {
    await prisma.competition.create({
      data: {
        seasonId: activeSeasonId,
        name: "League Division",
        type: "LEAGUE",
        externalTeamAlias: teamCheck.name,
      },
    });
  }

  // Ensure every competition has a LeagueDataSource with a syncApiKey, and trigger background auto-refresh if stale!
  const initialComps = await prisma.competition.findMany({
    where: { seasonId: activeSeasonId },
    orderBy: { createdAt: "asc" },
  });

  await Promise.all(
    initialComps.map(async (comp) => {
      const src = await ensureLeagueSourceWithApiKey(
        teamCheck.id,
        comp.id,
        comp.externalTeamAlias ?? teamCheck.name
      );

      if (
        src.autoSyncEnabled &&
        (src.sourceUrl?.trim() || src.icalFeedUrl?.trim())
      ) {
        const intervalMs = Math.max(1, src.syncIntervalHours) * 60 * 60 * 1000;
        const isStale =
          !src.lastSyncedAt ||
          Date.now() - src.lastSyncedAt.getTime() >= intervalMs;
        if (isStale) {
          await executeRemoteSourcePull(src.id, "AUTO_REFRESH");
        }
      }
    })
  );

  // Reload competitions with fresh standings, division results, source config & sync logs
  const compsWithData = await prisma.competition.findMany({
    where: { seasonId: activeSeasonId },
    include: {
      standings: { orderBy: { position: "asc" } },
      divisionResults: { orderBy: { createdAt: "desc" }, take: 12 },
      leagueSources: { take: 1 },
      syncLogs: { orderBy: { createdAt: "desc" }, take: 8 },
    },
    orderBy: { createdAt: "asc" },
  });

  const fmt = MATCH_FORMATS[teamCheck.format];

  const competitionsData: CompetitionLeagueData[] = compsWithData.map((c) => {
    const src = c.leagueSources[0]!;
    return {
      id: c.id,
      name: c.name,
      externalTeamAlias: c.externalTeamAlias,
      source: {
        provider: src.provider,
        sourceUrl: src.sourceUrl,
        icalFeedUrl: src.icalFeedUrl,
        divisionCode: src.divisionCode,
        teamAlias: src.teamAlias,
        faSnippetCode: src.faSnippetCode,
        syncApiKey: src.syncApiKey ?? "",
        autoSyncEnabled: src.autoSyncEnabled,
        syncIntervalHours: src.syncIntervalHours,
        lastSyncedIso: src.lastSyncedAt?.toISOString() ?? null,
        lastSyncStatus: src.lastSyncStatus,
        lastSyncNote: src.lastSyncNote,
      },
      standings: c.standings.map((r) => ({
        position: r.position,
        teamName: r.teamName,
        isOurTeam: r.isOurTeam,
        played: r.played,
        won: r.won,
        drawn: r.drawn,
        lost: r.lost,
        goalsFor: r.goalsFor,
        goalsAgainst: r.goalsAgainst,
        goalDiff: r.goalDiff,
        points: r.points,
        form: r.form,
      })),
      divisionResults: c.divisionResults.map((dr) => ({
        id: dr.id,
        dateLabel: dr.dateLabel,
        playedIso: dr.playedAt?.toISOString() ?? null,
        homeTeam: dr.homeTeam,
        awayTeam: dr.awayTeam,
        homeGoals: dr.homeGoals,
        awayGoals: dr.awayGoals,
        involvesOurTeam: dr.involvesOurTeam,
        externalKey: dr.externalKey,
      })),
      syncLogs: c.syncLogs.map((l) => ({
        id: l.id,
        provider: l.provider,
        triggerType: l.triggerType,
        status: l.status,
        standingsCount: l.standingsCount,
        fixturesCount: l.fixturesCount,
        resultsCount: l.resultsCount,
        message: l.message,
        createdIso: l.createdAt.toISOString(),
      })),
    };
  });

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={teamCheck.slug}
      activeTab="league"
    >
      <div className="mb-6 flex items-center gap-4">
        <TeamCrestBadge
          teamName={teamCheck.name}
          badgeDataUrl={teamCheck.badgeDataUrl}
          primaryHex={teamCheck.primaryKitHex}
          secondaryHex={teamCheck.secondaryKitHex}
          kitPattern={teamCheck.kitPattern}
          size="md"
        />
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-widest text-team-text">
            {teamCheck.club.name} · {fmt.label}
          </div>
          <h1 className="mt-0.5 font-display text-3xl font-bold uppercase leading-none text-white sm:text-4xl">
            League Table
          </h1>
        </div>
      </div>

      <LeagueHubClient
        teamId={teamCheck.id}
        teamSlug={teamCheck.slug}
        teamName={teamCheck.name}
        clubName={teamCheck.club.name}
        competitions={competitionsData}
        canManage={access.isManager}
      />
    </AppShell>
  );
}
