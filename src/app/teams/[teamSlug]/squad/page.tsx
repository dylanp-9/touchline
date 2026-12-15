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
  SquadRosterManager,
  type SquadMemberRow,
} from "@/components/SquadRosterManager";

export default async function TeamSquadPage({
  params,
}: {
  params: Promise<{ teamSlug: string }>;
}) {
  const { teamSlug } = await params;
  const user = await requireUser(`/teams/${teamSlug}/squad`);

  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    include: {
      club: true,
      squad: {
        orderBy: [
          { memberType: "asc" },
          { shirtNumber: "asc" },
          { displayName: "asc" },
        ],
        include: {
          seasonSubTier: true,
          user: {
            select: { email: true, name: true },
          },
        },
      },
      seasons: {
        where: { isActive: true },
        include: {
          subTiers: {
            orderBy: { amountPence: "desc" },
          },
        },
      },
    },
  });

  if (!team) {
    notFound();
  }

  const activeSeason = team.seasons[0] ?? null;

  const [access, navTeams, ledgerGroups, appearanceStats, seasonOffsets] =
    await Promise.all([
      getUserTeamAccess(user.id, team.id),
      getUserAccessibleTeams(user.id),
      prisma.ledgerEntry.groupBy({
        by: ["squadMemberId", "kind"],
        where: {
          teamId: team.id,
          squadMemberId: { not: null },
          status: "POSTED",
          kind: { in: ["CHARGE", "PAYMENT"] },
        },
        _sum: {
          amountPence: true,
        },
      }),
      activeSeason
        ? prisma.appearanceStat.findMany({
            where: {
              appearanceType: { in: ["STARTER", "SUB_PLAYED"] },
              fixture: {
                status: "COMPLETED",
                competition: {
                  seasonId: activeSeason.id,
                },
              },
            },
            select: {
              squadMemberId: true,
              goals: true,
              assists: true,
              isMotm: true,
            },
          })
        : Promise.resolve([]),
      activeSeason
        ? prisma.seasonStatOffset.findMany({
            where: {
              seasonId: activeSeason.id,
            },
            select: {
              squadMemberId: true,
              appearances: true,
              goals: true,
              assists: true,
              motm: true,
            },
          })
        : Promise.resolve([]),
    ]);

  if (!access) {
    redirect("/dashboard");
  }
  if (access.isPendingApproval) {
    redirect(`/teams/${team.slug}?claimed=pending`);
  }

  const fmt = MATCH_FORMATS[team.format];
  const playerBalancesPence = new Map<string, number>();
  for (const row of ledgerGroups) {
    if (!row.squadMemberId) continue;
    const sum = Math.trunc(row._sum.amountPence ?? 0);
    const prev = playerBalancesPence.get(row.squadMemberId) ?? 0;
    if (row.kind === "CHARGE") {
      playerBalancesPence.set(row.squadMemberId, prev - sum);
    } else if (row.kind === "PAYMENT") {
      playerBalancesPence.set(row.squadMemberId, prev + sum);
    }
  }
  const statsByMember = new Map<
    string,
    { apps: number; goals: number; assists: number; motm: number }
  >();
  for (const row of appearanceStats) {
    const cur = statsByMember.get(row.squadMemberId) ?? {
      apps: 0,
      goals: 0,
      assists: 0,
      motm: 0,
    };
    cur.apps += 1;
    cur.goals += row.goals;
    cur.assists += row.assists;
    if (row.isMotm) cur.motm += 1;
    statsByMember.set(row.squadMemberId, cur);
  }
  for (const o of seasonOffsets) {
    const cur = statsByMember.get(o.squadMemberId) ?? {
      apps: 0,
      goals: 0,
      assists: 0,
      motm: 0,
    };
    cur.apps += o.appearances;
    cur.goals += o.goals;
    cur.assists += o.assists;
    cur.motm += o.motm;
    statsByMember.set(o.squadMemberId, cur);
  }

  const statConfig = resolveTeamStatConfig(team.statConfig);

  const memberRows: SquadMemberRow[] = team.squad.map((m) => {
    const rawBal = playerBalancesPence.get(m.id) ?? 0;
    const canSeeFullBal =
      access.isManager || access.isTreasurer || m.userId === user.id;
    const rawStats = statsByMember.get(m.id);
    return {
      id: m.id,
      userId: m.userId,
      claimStatus: m.claimStatus,
      claimedByName: m.user?.name ?? null,
      claimedByEmail: m.user?.email ?? null,
      displayName: m.displayName,
      nickname: m.nickname,
      email: m.email,
      phone: m.phone,
      shirtNumber: m.shirtNumber,
      preferredGroup: m.preferredGroup,
      preferredSlot: m.preferredSlot,
      role: m.role,
      isTreasurer: m.isTreasurer,
      isFineMaster: m.isFineMaster,
      memberType: m.memberType,
      feeExemptionType: m.feeExemptionType,
      seasonSubTierId: m.seasonSubTierId,
      seasonSubTierName: m.seasonSubTier?.name ?? null,
      seasonSubTierAmountPence: m.seasonSubTier?.amountPence ?? null,
      // Everyone can see outstanding amounts owed (< 0); positive prepaid credits stay private to self & Treasurer/Manager
      balancePence: canSeeFullBal ? rawBal : Math.min(0, rawBal),
      stats: {
        apps: Math.max(0, rawStats?.apps ?? 0),
        goals: Math.max(0, rawStats?.goals ?? 0),
        assists: Math.max(0, rawStats?.assists ?? 0),
        motm: Math.max(0, rawStats?.motm ?? 0),
      },
    };
  });

  const unclaimedCount = team.squad.filter(
    (m) => m.memberType === "SQUAD" && m.userId === null
  ).length;

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="squad"
    >
      <div className="mb-4 flex items-center gap-3">
        <TeamCrestBadge
          teamName={team.name}
          badgeDataUrl={team.badgeDataUrl}
          primaryHex={team.primaryKitHex}
          secondaryHex={team.secondaryKitHex}
          kitPattern={team.kitPattern}
          size="md"
        />
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>{team.club.name}</span>
            <span>•</span>
            <span className="text-emerald-400">{fmt.label}</span>
          </div>
          <h1 className="mt-0.5 text-2xl font-extrabold text-white sm:text-3xl">
            Squad
          </h1>
        </div>
      </div>

      <SquadRosterManager
        teamId={team.id}
        teamSlug={team.slug}
        teamName={team.name}
        teamFormat={team.format}
        inviteToken={team.inviteToken}
        unclaimedCount={unclaimedCount}
        primaryKitHex={team.primaryKitHex}
        secondaryKitHex={team.secondaryKitHex}
        kitPattern={team.kitPattern}
        members={memberRows}
        subTiers={activeSeason?.subTiers ?? []}
        statConfig={statConfig}
        canManage={access.isManager}
        canEditFinances={access.isTreasurer}
        currentUserId={user.id}
      />
    </AppShell>
  );
}
