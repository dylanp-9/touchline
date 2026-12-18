import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { getPrimaryPlayerName } from "@/lib/names";
import { resolveTeamStatConfig } from "@/lib/stat-config";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import {
  StatsHubClient,
  type StatsAppearanceRecord,
  type StatsFineRecord,
  type StatsFixtureRecord,
  type StatsSeasonOffsetRecord,
} from "@/components/StatsHubClient";

export default async function TeamStatsPage({
  params,
}: {
  params: Promise<{ teamSlug: string }>;
}) {
  const { teamSlug } = await params;
  const user = await requireUser(`/teams/${teamSlug}/stats`);

  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    include: {
      club: true,
      squad: {
        where: { isActive: true },
        orderBy: [{ shirtNumber: "asc" }, { displayName: "asc" }],
      },
      seasons: {
        orderBy: { startDate: "desc" },
        include: {
          statOffsets: true,
          competitions: {
            include: {
              standings: {
                select: {
                  isOurTeam: true,
                  position: true,
                  points: true,
                  played: true,
                  won: true,
                  drawn: true,
                  lost: true,
                  goalsFor: true,
                  goalsAgainst: true,
                  goalDiff: true,
                  form: true,
                },
              },
              fixtures: {
                where: { status: "COMPLETED" },
                include: {
                  appearances: true,
                },
                orderBy: { kickoffAt: "desc" },
              },
            },
          },
        },
      },
      ledgerEntries: {
        where: {
          category: "FINE",
          status: "POSTED",
          squadMemberId: { not: null },
        },
        select: {
          squadMemberId: true,
          seasonId: true,
          fixtureId: true,
          amountPence: true,
        },
      },
    },
  });

  if (!team) notFound();

  const [access, navTeams] = await Promise.all([
    getUserTeamAccess(user.id, team.id),
    getUserAccessibleTeams(user.id),
  ]);
  if (!access) redirect("/dashboard");
  if (access.isPendingApproval) redirect(`/teams/${team.slug}?claimed=pending`);

  const fmt = MATCH_FORMATS[team.format];
  const activeSeason = team.seasons.find((s) => s.isActive) ?? team.seasons[0];

  const fixtureRecords: StatsFixtureRecord[] = [];
  const appearanceRecords: StatsAppearanceRecord[] = [];
  const statOffsetRecords: StatsSeasonOffsetRecord[] = [];
  let leaguePositionSummary: {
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
  } | null = null;

  for (const s of team.seasons) {
    for (const o of s.statOffsets) {
      statOffsetRecords.push({
        seasonId: o.seasonId,
        squadMemberId: o.squadMemberId,
        appearances: o.appearances,
        goals: o.goals,
        assists: o.assists,
        cleanSheets: o.cleanSheets,
        motm: o.motm,
        yellowCards: o.yellowCards,
        redCards: o.redCards,
        sinBins: o.sinBins,
        minutes: o.minutes,
      });
    }
    for (const c of s.competitions) {
      const ourStanding = c.standings.find((row) => row.isOurTeam);
      if (s.id === activeSeason?.id && ourStanding) {
        const hasMoreData =
          !leaguePositionSummary ||
          (leaguePositionSummary.points === 0 &&
            leaguePositionSummary.played === 0 &&
            (ourStanding.points > 0 || ourStanding.played > 0));
        if (hasMoreData) {
          const allZeroGfGa =
            c.standings.length > 0 &&
            c.standings.every((r) => r.goalsFor === 0 && r.goalsAgainst === 0);
          const anyPlayedWithGd = c.standings.some(
            (r) => r.played > 0 && r.goalDiff !== 0
          );
          leaguePositionSummary = {
            competitionName: c.name,
            position: ourStanding.position,
            points: ourStanding.points,
            played: ourStanding.played,
            won: ourStanding.won,
            drawn: ourStanding.drawn,
            lost: ourStanding.lost,
            goalsFor: ourStanding.goalsFor,
            goalsAgainst: ourStanding.goalsAgainst,
            goalDiff: ourStanding.goalDiff,
            form: ourStanding.form ?? null,
            hasGfGa: !(allZeroGfGa && anyPlayedWithGd),
          };
        }
      }

      for (const f of c.fixtures) {
        fixtureRecords.push({
          id: f.id,
          seasonId: s.id,
          seasonName: s.name,
          competitionType: c.type,
          competitionName: c.name,
          opponent: f.opponent,
          venueType: f.venueType,
          kickoffIso: f.kickoffAt.toISOString(),
          teamGoals: f.teamGoals ?? 0,
          opponentGoals: f.opponentGoals ?? 0,
          motmWinnerMemberId: f.motmWinnerMemberId ?? null,
        });

        for (const a of f.appearances) {
          appearanceRecords.push({
            fixtureId: f.id,
            seasonId: s.id,
            competitionType: c.type,
            squadMemberId: a.squadMemberId,
            appearanceType: a.appearanceType,
            startingSlot: a.startingSlot,
            positionGroup: a.positionGroup,
            minutesPlayed: a.minutesPlayed,
            goals: a.goals,
            assists: a.assists,
            cleanSheet: a.cleanSheet,
            yellowCards: a.yellowCards,
            redCards: a.redCards,
            sinBins: a.sinBins,
            isMotm: a.isMotm,
          });
        }
      }
    }
  }

  const fineRecords: StatsFineRecord[] = team.ledgerEntries.map((e) => ({
    squadMemberId: e.squadMemberId!,
    seasonId: e.seasonId,
    fixtureId: e.fixtureId,
    amountPence: e.amountPence,
  }));

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="stats"
    >
      <div className="mb-6 flex items-center gap-4">
        <TeamCrestBadge
          teamName={team.name}
          badgeDataUrl={team.badgeDataUrl}
          primaryHex={team.primaryKitHex}
          secondaryHex={team.secondaryKitHex}
          kitPattern={team.kitPattern}
          size="md"
        />
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-widest text-team-text">
            {team.club.name} · {fmt.label}
          </div>
          <h1 className="mt-0.5 font-display text-3xl font-bold uppercase leading-none text-white sm:text-4xl">
            Team & Player Stats Hub
          </h1>
        </div>
      </div>

      <StatsHubClient
        teamId={team.id}
        teamSlug={team.slug}
        teamFormat={team.format}
        canManage={access.isManager}
        statConfig={resolveTeamStatConfig(team.statConfig)}
        statOffsets={statOffsetRecords}
        primaryKitHex={team.primaryKitHex}
        secondaryKitHex={team.secondaryKitHex}
        kitPattern={team.kitPattern}
        seasons={team.seasons.map((s) => ({ id: s.id, name: s.name }))}
        defaultSeasonId={activeSeason?.id ?? null}
        fixtures={fixtureRecords}
        appearances={appearanceRecords}
        fines={fineRecords}
        squad={team.squad.map((m) => ({
          id: m.id,
          displayName: getPrimaryPlayerName(m.displayName, m.nickname),
          shirtNumber: m.shirtNumber,
          preferredGroup: m.preferredGroup,
          preferredSlot: m.preferredSlot,
        }))}
        leaguePositionSummary={leaguePositionSummary}
      />
    </AppShell>
  );
}
