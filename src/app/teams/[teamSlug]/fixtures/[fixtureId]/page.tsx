import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { computeLedgerBalances } from "@/lib/money";
import { FixtureMatchdayHub } from "@/components/FixtureMatchdayHub";
import type { MatchdaySquadPerson } from "@/components/AvailabilityAndSelectionTab";
import type { SerializedLineupPeriod } from "@/components/PitchLineupBuilder";
import type {
  MotmPollStateData,
  PostMatchInitialRow,
} from "@/components/PostMatchWizardTab";

export default async function FixtureDetailPage({
  params,
}: {
  params: Promise<{ teamSlug: string; fixtureId: string }>;
}) {
  const { teamSlug, fixtureId } = await params;
  const user = await requireUser(`/teams/${teamSlug}/fixtures/${fixtureId}`);

  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    include: {
      club: true,
      squad: {
        where: { isActive: true },
        orderBy: [
          { memberType: "asc" },
          { shirtNumber: "asc" },
          { displayName: "asc" },
        ],
      },
      ledgerEntries: {
        select: {
          squadMemberId: true,
          kind: true,
          status: true,
          amountPence: true,
        },
      },
      fineTariffs: {
        where: { isNoShowDefault: true },
        take: 1,
      },
    },
  });

  if (!team) notFound();

  const [access, navTeams, fixture] = await Promise.all([
    getUserTeamAccess(user.id, team.id),
    getUserAccessibleTeams(user.id),
    prisma.fixture.findUnique({
      where: { id: fixtureId },
      include: {
        competition: {
          include: {
            season: true,
          },
        },
        availabilities: true,
        selections: true,
        appearances: true,
        motmVotes: true,
        lineupPeriods: {
          include: {
            slots: true,
          },
          orderBy: { periodOrder: "asc" },
        },
      },
    }),
  ]);
  if (!access) redirect("/dashboard");
  if (access.isPendingApproval) redirect(`/teams/${team.slug}?claimed=pending`);

  if (!fixture || fixture.competition.season.teamId !== team.id) {
    notFound();
  }

  const fmtDef = MATCH_FORMATS[team.format];

  // Ensure at least one default LineupPeriod exists
  let periodsRaw = fixture.lineupPeriods;
  if (periodsRaw.length === 0) {
    const createdPeriod = await prisma.lineupPeriod.create({
      data: {
        fixtureId: fixture.id,
        label: `Starting ${fmtDef.playersOnPitch}`,
        periodOrder: 0,
        formationCode: fmtDef.defaultFormation,
      },
      include: { slots: true },
    });
    periodsRaw = [createdPeriod];
  }

  const ledger = computeLedgerBalances(team.ledgerEntries);

  const rsvpByMember = new Map(
    fixture.availabilities.map((a) => [a.squadMemberId, a])
  );
  const selectedByMember = new Set(
    fixture.selections.filter((s) => s.isSelected).map((s) => s.squadMemberId)
  );

  const squadPeople: MatchdaySquadPerson[] = team.squad.map((m) => {
    const rsvp = rsvpByMember.get(m.id);
    return {
      id: m.id,
      displayName: m.displayName,
      nickname: m.nickname,
      shirtNumber: m.shirtNumber,
      preferredGroup: m.preferredGroup,
      preferredSlot: m.preferredSlot,
      memberType: m.memberType,
      rsvpStatus: rsvp?.status ?? null,
      rsvpNote: rsvp?.note ?? null,
      rsvpUpdatedIso: rsvp?.updatedAt.toISOString() ?? null,
      isSelected: selectedByMember.has(m.id),
      balancePence: ledger.playerBalancesPence.get(m.id) ?? 0,
    };
  });

  const serializedPeriods: SerializedLineupPeriod[] = periodsRaw.map((p) => ({
    id: p.id,
    label: p.label,
    periodOrder: p.periodOrder,
    formationCode: p.formationCode,
    rotationNotes: p.rotationNotes,
    slots: p.slots.map((s) => ({
      squadMemberId: s.squadMemberId,
      isBench: s.isBench,
      benchOrder: s.benchOrder,
      slotCode: s.slotCode,
      pitchXPermille: s.pitchXPermille,
      pitchYPermille: s.pitchYPermille,
      shirtNumber: s.shirtNumber,
      isCaptain: s.isCaptain,
      isGoalkeeper: s.isGoalkeeper,
      isPenaltyTaker: s.isPenaltyTaker,
      isLeftCorner: s.isLeftCorner,
      isRightCorner: s.isRightCorner,
      isFreeKickTaker: s.isFreeKickTaker,
      tacticalNote: s.tacticalNote,
    })),
  }));

  // Build Post-Match initial rows from existing AppearanceStat OR Starting LineupPeriod
  const appearanceByMember = new Map(
    fixture.appearances.map((a) => [a.squadMemberId, a])
  );
  const startingSlotByMember = new Map(
    (periodsRaw[0]?.slots ?? []).map((s) => [s.squadMemberId, s])
  );

  const postMatchRows: PostMatchInitialRow[] = team.squad.map((m) => {
    const app = appearanceByMember.get(m.id);
    const lineupSlot = startingSlotByMember.get(m.id);
    const defaultType = app
      ? app.appearanceType
      : lineupSlot
      ? lineupSlot.isBench
        ? "SUB_PLAYED"
        : "STARTER"
      : "NONE";

    return {
      squadMemberId: m.id,
      displayName: m.displayName,
      nickname: m.nickname,
      shirtNumber: lineupSlot?.shirtNumber ?? m.shirtNumber,
      preferredSlot: m.preferredSlot,
      appearanceType: defaultType,
      startingSlot: app?.startingSlot ?? lineupSlot?.slotCode ?? m.preferredSlot,
      minutesPlayed:
        app?.minutesPlayed ??
        (defaultType === "STARTER"
          ? fixture.durationMins
          : defaultType === "SUB_PLAYED"
          ? Math.round(fixture.durationMins / 3)
          : 0),
      goals: app?.goals ?? 0,
      assists: app?.assists ?? 0,
      cleanSheet: app?.cleanSheet ?? false,
      yellowCards: app?.yellowCards ?? 0,
      redCards: app?.redCards ?? 0,
      sinBins: app?.sinBins ?? 0,
      isMotm:
        app?.isMotm ?? fixture.motmWinnerMemberId === m.id,
    };
  });

  const voteCountsByMemberId: Record<string, number> = {};
  let myVotedCandidateId: string | null = null;
  for (const v of fixture.motmVotes) {
    voteCountsByMemberId[v.candidateMemberId] =
      (voteCountsByMemberId[v.candidateMemberId] ?? 0) + 1;
    if (v.voterUserId === user.id) {
      myVotedCandidateId = v.candidateMemberId;
    }
  }

  const appearedIds = fixture.appearances
    .filter(
      (a) => a.appearanceType === "STARTER" || a.appearanceType === "SUB_PLAYED"
    )
    .map((a) => a.squadMemberId);
  const eligibleCandidateIds =
    appearedIds.length > 0
      ? appearedIds
      : fixture.selections
          .filter((s) => s.isSelected)
          .map((s) => s.squadMemberId);

  const motmState: MotmPollStateData = {
    pollOpen: fixture.motmPollOpen,
    pollClosesIso: fixture.motmPollClosesAt?.toISOString() ?? null,
    motmPollToken: fixture.motmPollToken,
    winnerMemberId: fixture.motmWinnerMemberId,
    myVotedCandidateId,
    voteCountsByMemberId,
    totalVotes: fixture.motmVotes.length,
    eligibleCandidateIds,
  };

  const kickoffLabel = `${fixture.kickoffAt.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  })} • ${fixture.kickoffAt.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  })}`;

  const rsvpCutoffLabel = fixture.rsvpCutoffAt
    ? `${fixture.rsvpCutoffAt.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })} ${fixture.rsvpCutoffAt.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      })}`
    : null;

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="fixtures"
    >
      <FixtureMatchdayHub
        teamId={team.id}
        teamSlug={team.slug}
        teamName={team.name}
        clubName={team.club.name}
        format={team.format}
        primaryKitHex={team.primaryKitHex}
        secondaryKitHex={team.secondaryKitHex}
        kitPattern={team.kitPattern}
        badgeDataUrl={team.badgeDataUrl}
        debtAlertThresholdPence={team.debtAlertThresholdPence}
        fixtureId={fixture.id}
        fixtureStatus={fixture.status}
        durationMins={fixture.durationMins}
        teamGoals={fixture.teamGoals}
        opponentGoals={fixture.opponentGoals}
        defaultFeeMode={fixture.matchFeeModeOverride ?? team.matchFeeMode}
        defaultNoShowFinePence={team.fineTariffs[0]?.amountPence ?? null}
        opponent={fixture.opponent}
        competitionName={fixture.competition.name}
        venueType={fixture.venueType}
        venueName={fixture.venueName}
        fallbackHomeVenue={team.homeVenue}
        kickoffIso={fixture.kickoffAt.toISOString()}
        kickoffLabel={kickoffLabel}
        rsvpCutoffIso={fixture.rsvpCutoffAt?.toISOString() ?? null}
        rsvpCutoffLabel={rsvpCutoffLabel}
        notes={fixture.notes}
        initialVisibility={fixture.lineupVisibility}
        initialPeriods={serializedPeriods}
        squadPeople={squadPeople}
        postMatchRows={postMatchRows}
        motmState={motmState}
        myMemberId={access.memberId}
        canManage={access.isManager}
        canSeeDebtAlerts={access.isManager || access.isTreasurer}
      />
    </AppShell>
  );
}
