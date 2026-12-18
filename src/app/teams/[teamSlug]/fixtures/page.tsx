import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { resolveTeamStatConfig } from "@/lib/stat-config";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import {
  FixturesListManager,
  type FixtureSummaryCard,
} from "@/components/FixturesListManager";

export default async function TeamFixturesPage({
  params,
}: {
  params: Promise<{ teamSlug: string }>;
}) {
  const { teamSlug } = await params;
  const user = await requireUser(`/teams/${teamSlug}/fixtures`);

  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    include: {
      club: true,
      squad: {
        where: { isActive: true },
        select: {
          id: true,
          userId: true,
          memberType: true,
          displayName: true,
          shirtNumber: true,
        },
        orderBy: { displayName: "asc" },
      },
      seasons: {
        where: { isActive: true },
        include: {
          competitions: {
            include: {
              fixtures: {
                include: {
                  availabilities: true,
                  selections: true,
                  appearances: {
                    select: {
                      squadMemberId: true,
                      appearanceType: true,
                      minutesPlayed: true,
                      goals: true,
                      assists: true,
                      cleanSheet: true,
                      yellowCards: true,
                      redCards: true,
                      sinBins: true,
                      isMotm: true,
                    },
                  },
                },
                orderBy: { kickoffAt: "asc" },
              },
            },
          },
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
  const activeSeason = team.seasons[0] ?? null;

  const competitions = (activeSeason?.competitions ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    type: c.type,
  }));

  const regularSquadIds = new Set(
    team.squad.filter((m) => m.memberType === "SQUAD").map((m) => m.id)
  );

  const fixtureCards: FixtureSummaryCard[] = (
    activeSeason?.competitions ?? []
  )
    .flatMap((comp) =>
      comp.fixtures.map((fix) => {
        const availCount = fix.availabilities.filter(
          (a) => a.status === "AVAILABLE"
        ).length;
        const maybeCount = fix.availabilities.filter(
          (a) => a.status === "MAYBE"
        ).length;
        const outCount = fix.availabilities.filter(
          (a) => a.status === "UNAVAILABLE"
        ).length;
        const repliedRegularCount = fix.availabilities.filter((a) =>
          regularSquadIds.has(a.squadMemberId)
        ).length;
        const unrepliedCount = Math.max(
          0,
          regularSquadIds.size - repliedRegularCount
        );
        const myRsvp = access.memberId
          ? fix.availabilities.find(
              (a) => a.squadMemberId === access.memberId
            )?.status ?? null
          : null;

        return {
          id: fix.id,
          competitionName: comp.name,
          competitionType: comp.type,
          opponent: fix.opponent,
          venueType: fix.venueType,
          venueName: fix.venueName,
          kickoffIso: fix.kickoffAt.toISOString(),
          rsvpCutoffIso: fix.rsvpCutoffAt?.toISOString() ?? null,
          status: fix.status,
          lineupVisibility: fix.lineupVisibility,
          teamGoals: fix.teamGoals,
          opponentGoals: fix.opponentGoals,
          availableCount: availCount,
          maybeCount,
          unavailableCount: outCount,
          unrepliedCount,
          selectedCount: fix.selections.filter((s) => s.isSelected).length,
          myRsvp,
          appearances: fix.appearances,
        };
      })
    )
    .sort((a, b) => a.kickoffIso.localeCompare(b.kickoffIso));

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="fixtures"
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
          <div className="text-xs font-bold uppercase tracking-wider text-team-text">
            {team.club.name} • {fmt.label}
          </div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
            Fixtures
          </h1>
        </div>
      </div>

      <FixturesListManager
        teamId={team.id}
        teamSlug={team.slug}
        teamName={team.name}
        teamFormat={team.format}
        calendarToken={team.calendarToken}
        defaultRsvpCutoffHours={team.defaultRsvpCutoffHours}
        defaultVenue={team.homeVenue}
        defaultDurationMins={team.defaultDurationMins}
        competitions={competitions}
        fixtures={fixtureCards}
        squadMembers={team.squad.map((m) => ({
          id: m.id,
          displayName: m.displayName,
          shirtNumber: m.shirtNumber,
        }))}
        statConfig={resolveTeamStatConfig(team.statConfig)}
        canManage={access.isManager}
      />
    </AppShell>
  );
}
