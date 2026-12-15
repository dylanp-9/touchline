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
  type LedgerHistoryItem,
  type SubTierSummary,
} from "@/components/FinancesHubClient";
import type {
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

  for (const e of team.ledgerEntries) {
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
          <div className="text-xs font-bold uppercase tracking-wider text-team-text">
            {team.club.name} • {fmt.label} • Exact Penny Ledger
          </div>
          <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
            Unified Team Pot, Match Fees, Subs & Fines
          </h1>
        </div>
      </div>

      <FinancesHubClient
        teamId={team.id}
        teamSlug={team.slug}
        teamName={team.name}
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
