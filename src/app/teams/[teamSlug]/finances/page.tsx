import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { computeLedgerBalances } from "@/lib/money";
import { getPrimaryPlayerName } from "@/lib/names";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import {
  FinancesHubClient,
  type ClubFinancialRollup,
  type LedgerHistoryItem,
  type SubTierSummary,
} from "@/components/FinancesHubClient";
import type {
  LateDropoutInfo,
  MatchFeeFixtureData,
  MatchFeeSquadMemberInfo,
} from "@/components/MatchFeeSheetPanel";

export default async function TeamFinancesPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamSlug: string }>;
  searchParams: Promise<{ fixtureId?: string; tab?: string }>;
}) {
  const [{ teamSlug }, { fixtureId, tab }] = await Promise.all([
    params,
    searchParams,
  ]);
  const user = await requireUser(`/teams/${teamSlug}/finances`);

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
        include: {
          seasonSubTier: true,
        },
      },
      fineTariffs: {
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      },
      ledgerEntries: {
        orderBy: { occurredAt: "desc" },
        include: {
          squadMember: { select: { displayName: true, nickname: true } },
        },
      },
      seasons: {
        where: { isActive: true },
        include: {
          subTiers: { orderBy: { amountPence: "desc" } },
          competitions: {
            include: {
              fixtures: {
                include: {
                  appearances: true,
                  lineupPeriods: {
                    orderBy: { periodOrder: "asc" },
                    take: 1,
                    include: { slots: true },
                  },
                },
                orderBy: { kickoffAt: "desc" },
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
  const ledger = computeLedgerBalances(team.ledgerEntries);
  const activeSeason = team.seasons[0] ?? null;

  // Category totals across POSTED entries (strictly Int pence)
  let matchFeesBilled = 0;
  let seasonSubsBilled = 0;
  let finesBilled = 0;
  let expensesSpent = 0;

  const billedSeasonSubMemberIds = new Set<string>();
  const postedMatchFeeCountByFixture = new Map<string, number>();
  const finedFixtureMemberKeys = new Set<string>();

  for (const e of team.ledgerEntries) {
    if (
      e.status !== "VOIDED" &&
      e.category === "FINE" &&
      e.fixtureId &&
      e.squadMemberId
    ) {
      finedFixtureMemberKeys.add(`${e.fixtureId}:${e.squadMemberId}`);
    }
    if (e.status !== "POSTED") continue;
    if (e.category === "MATCH_FEE") {
      matchFeesBilled += e.amountPence;
      if (e.fixtureId) {
        postedMatchFeeCountByFixture.set(
          e.fixtureId,
          (postedMatchFeeCountByFixture.get(e.fixtureId) ?? 0) + 1
        );
      }
    } else if (e.category === "SEASON_SUB") {
      seasonSubsBilled += e.amountPence;
      if (
        e.squadMemberId &&
        (!activeSeason || e.seasonId === activeSeason.id)
      ) {
        billedSeasonSubMemberIds.add(e.squadMemberId);
      }
    } else if (e.category === "FINE") {
      finesBilled += e.amountPence;
    } else if (e.kind === "EXPENSE") {
      expensesSpent += e.amountPence;
    }
  }

  // Late-dropout detection: Availability status === "OUT" updated after fixture.rsvpCutoffAt
  const lateDropoutsByFixture: Record<string, LateDropoutInfo[]> = {};
  if (access.isTreasurer || access.isFineMaster) {
    const cutoffFixtureMap = new Map<string, Date>();
    for (const comp of activeSeason?.competitions ?? []) {
      for (const fix of comp.fixtures) {
        if (fix.rsvpCutoffAt) {
          cutoffFixtureMap.set(fix.id, fix.rsvpCutoffAt);
        }
      }
    }

    if (cutoffFixtureMap.size > 0) {
      const outAvailabilities = await prisma.availability.findMany({
        where: {
          fixtureId: { in: Array.from(cutoffFixtureMap.keys()) },
          status: "UNAVAILABLE",
        },
        include: {
          squadMember: {
            select: {
              id: true,
              displayName: true,
              nickname: true,
              shirtNumber: true,
              isActive: true,
            },
          },
        },
        orderBy: { updatedAt: "desc" },
      });

      for (const av of outAvailabilities) {
        const cutoff = cutoffFixtureMap.get(av.fixtureId);
        if (!cutoff || !av.squadMember.isActive) continue;
        if (av.updatedAt > cutoff) {
          const list = lateDropoutsByFixture[av.fixtureId] ?? [];
          list.push({
            squadMemberId: av.squadMember.id,
            displayName: getPrimaryPlayerName(
              av.squadMember.displayName,
              av.squadMember.nickname
            ),
            shirtNumber: av.squadMember.shirtNumber,
            droppedAtIso: av.updatedAt.toISOString(),
            rsvpCutoffIso: cutoff.toISOString(),
            alreadyFined: finedFixtureMemberKeys.has(
              `${av.fixtureId}:${av.squadMember.id}`
            ),
          });
          lateDropoutsByFixture[av.fixtureId] = list;
        }
      }
    }
  }

  // Multi-team Club Financial Rollup (only when user has treasurer/owner access to 2+ squads in the same Club)
  let clubRollup: ClubFinancialRollup | null = null;
  if (access.isTreasurer) {
    const clubTeams = await prisma.team.findMany({
      where: { clubId: team.clubId },
      select: { id: true, name: true, slug: true, format: true },
      orderBy: { name: "asc" },
    });

    if (clubTeams.length >= 2) {
      let treasurerClubTeams = clubTeams;
      if (!access.isClubOwnerOrAdmin) {
        const siblingChecks = await Promise.all(
          clubTeams.map(async (t) => ({
            team: t,
            access:
              t.id === team.id
                ? access
                : await getUserTeamAccess(user.id, t.id),
          }))
        );
        treasurerClubTeams = siblingChecks
          .filter(
            (s) =>
              s.access && !s.access.isPendingApproval && s.access.isTreasurer
          )
          .map((s) => s.team);
      }

      if (treasurerClubTeams.length >= 2) {
        const allClubEntries = await prisma.ledgerEntry.findMany({
          where: { teamId: { in: treasurerClubTeams.map((t) => t.id) } },
          select: {
            teamId: true,
            squadMemberId: true,
            kind: true,
            status: true,
            amountPence: true,
          },
        });

        const entriesByTeamId = new Map<string, typeof allClubEntries>();
        for (const entry of allClubEntries) {
          const bucket = entriesByTeamId.get(entry.teamId) ?? [];
          bucket.push(entry);
          entriesByTeamId.set(entry.teamId, bucket);
        }

        let totalPotCashPence = 0;
        let totalOwedPence = 0;
        let totalCreditsPence = 0;

        const teamsBreakdown = treasurerClubTeams.map((t) => {
          const teamEntries = entriesByTeamId.get(t.id) ?? [];
          const computed = computeLedgerBalances(teamEntries);
          let owingCount = 0;
          for (const bal of computed.playerBalancesPence.values()) {
            if (bal < 0) owingCount += 1;
          }
          totalPotCashPence += computed.teamCashInHandPence;
          totalOwedPence += computed.totalOwedBySquadPence;
          totalCreditsPence += computed.totalPrepaidCreditPence;

          return {
            teamId: t.id,
            teamName: t.name,
            teamSlug: t.slug,
            format: MATCH_FORMATS[t.format].shortBadge,
            potCashPence: computed.teamCashInHandPence,
            owedPence: computed.totalOwedBySquadPence,
            owingCount,
          };
        });

        clubRollup = {
          clubName: team.club.name,
          totalPotCashPence,
          totalOwedPence,
          totalCreditsPence,
          teams: teamsBreakdown,
        };
      }
    }
  }

  const squadInfo: MatchFeeSquadMemberInfo[] = team.squad.map((m) => {
    const rawBal = ledger.playerBalancesPence.get(m.id) ?? 0;
    const canSeeFullBal = access.isTreasurer || m.id === access.memberId;
    return {
      id: m.id,
      displayName: getPrimaryPlayerName(m.displayName, m.nickname),
      shirtNumber: m.shirtNumber,
      preferredSlot: m.preferredSlot,
      feeExemptionType: m.feeExemptionType,
      seasonTierExemptWeekly: Boolean(m.seasonSubTier?.exemptWeeklyMatchFee),
      // Everyone on the squad can see outstanding balances owed (< 0); positive wallet credits stay private to self & Treasurer/Manager
      balancePence: canSeeFullBal ? rawBal : Math.min(0, rawBal),
    };
  });

  const fixturesData: MatchFeeFixtureData[] = (
    activeSeason?.competitions ?? []
  )
    .flatMap((comp) =>
      comp.fixtures.map((fix) => {
        // Prefer finalized AppearanceStats if saved; otherwise pull from Starting LineupPeriod!
        const presetPlayers =
          fix.appearances.length > 0
            ? fix.appearances.map((a) => ({
                squadMemberId: a.squadMemberId,
                appearanceType: a.appearanceType,
                startingSlot: a.startingSlot ?? "CM",
              }))
            : (fix.lineupPeriods[0]?.slots ?? []).map((s) => ({
                squadMemberId: s.squadMemberId,
                appearanceType: s.isBench
                  ? ("SUB_PLAYED" as const)
                  : ("STARTER" as const),
                startingSlot: s.slotCode,
              }));

        return {
          id: fix.id,
          opponent: fix.opponent,
          competitionName: comp.name,
          kickoffLabel: fix.kickoffAt.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
          }),
          matchFeeModeOverride: fix.matchFeeModeOverride,
          pitchCostOverridePence: fix.pitchCostOverridePence,
          presetPlayers,
          alreadyPostedCount: postedMatchFeeCountByFixture.get(fix.id) ?? 0,
        };
      })
    );

  const subTiersSummary: SubTierSummary[] = (activeSeason?.subTiers ?? []).map(
    (tier) => {
      const assigned = team.squad.filter(
        (m) => m.memberType === "SQUAD" && m.seasonSubTierId === tier.id
      );
      const unbilled = assigned.filter(
        (m) => !billedSeasonSubMemberIds.has(m.id)
      );
      return {
        id: tier.id,
        name: tier.name,
        description: tier.description,
        amountPence: tier.amountPence,
        exemptWeeklyMatchFee: tier.exemptWeeklyMatchFee,
        assignedCount: assigned.length,
        unbilledCount: unbilled.length,
      };
    }
  );

  // Privacy: non-managers/non-treasurers only receive their own personal ledger history
  const visibleLedgerEntries = access.isTreasurer
    ? team.ledgerEntries
    : team.ledgerEntries.filter((e) => e.squadMemberId === access.memberId);

  const ledgerHistory: LedgerHistoryItem[] = visibleLedgerEntries.map((e) => ({
    id: e.id,
    squadMemberId: e.squadMemberId,
    memberName: e.squadMember
      ? getPrimaryPlayerName(e.squadMember.displayName, e.squadMember.nickname)
      : null,
    kind: e.kind,
    category: e.category,
    status: e.status,
    amountPence: e.amountPence,
    title: e.title,
    note: e.note,
    paymentProvider: e.paymentProvider,
    paymentReference: e.paymentReference,
    occurredIso: e.occurredAt.toISOString(),
  }));

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="finances"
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
            Finances
          </h1>
        </div>
      </div>

      <FinancesHubClient
        teamId={team.id}
        teamSlug={team.slug}
        teamName={team.name}
        starterCount={fmt.playersOnPitch}
        primaryKitHex={team.primaryKitHex}
        secondaryKitHex={team.secondaryKitHex}
        kitPattern={team.kitPattern}
        activeSeasonId={activeSeason?.id ?? null}
        activeSeasonName={activeSeason?.name ?? null}
        bankDetails={{
          bankAccountName: team.bankAccountName,
          bankSortCode: team.bankSortCode,
          bankAccountNumber: team.bankAccountNumber,
          paymentLinkUrl: team.paymentLinkUrl,
        }}
        policy={{
          matchFeeMode: team.matchFeeMode,
          starterFeePence: team.starterFeePence,
          subPlayedFeePence: team.subPlayedFeePence,
          unusedSubFeePence: team.unusedSubFeePence,
          concessionFeePence: team.concessionFeePence,
          guestFeePence: team.guestFeePence,
          defaultPitchCostPence: team.defaultPitchCostPence,
          pitchSplitRoundUpPence: team.pitchSplitRoundUpPence,
        }}
        debtAlertThresholdPence={team.debtAlertThresholdPence}
        potSummary={
          access.isTreasurer
            ? {
                teamCashInHandPence: ledger.teamCashInHandPence,
                totalOwedBySquadPence: ledger.totalOwedBySquadPence,
                totalPrepaidCreditPence: ledger.totalPrepaidCreditPence,
                pendingVerificationPence: ledger.pendingVerificationPence,
              }
            : {
                teamCashInHandPence: 0,
                totalOwedBySquadPence: ledger.totalOwedBySquadPence,
                totalPrepaidCreditPence: 0,
                pendingVerificationPence: 0,
              }
        }
        categorySummaryPence={{
          matchFeesBilled: access.isTreasurer ? matchFeesBilled : 0,
          seasonSubsBilled: access.isTreasurer ? seasonSubsBilled : 0,
          finesBilled,
          expensesSpent: access.isTreasurer ? expensesSpent : 0,
        }}
        squad={squadInfo}
        fixtures={fixturesData}
        lateDropoutsByFixture={lateDropoutsByFixture}
        clubRollup={clubRollup}
        initialFixtureId={fixtureId ?? null}
        initialTab={tab ?? null}
        fineTariffs={team.fineTariffs.map((f) => ({
          id: f.id,
          title: f.title,
          description: f.description,
          amountPence: f.amountPence,
          isNoShowDefault: f.isNoShowDefault,
        }))}
        subTiers={subTiersSummary}
        ledgerHistory={ledgerHistory}
        myMemberId={access.memberId}
        isTreasurer={access.isTreasurer}
        isFineMaster={access.isFineMaster}
      />
    </AppShell>
  );
}
