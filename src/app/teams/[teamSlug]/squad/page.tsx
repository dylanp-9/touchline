import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { InviteShareCard } from "@/components/InviteShareCard";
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

  const [access, navTeams, ledgerGroups] = await Promise.all([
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
  const activeSeason = team.seasons[0] ?? null;

  const memberRows: SquadMemberRow[] = team.squad.map((m) => {
    const rawBal = playerBalancesPence.get(m.id) ?? 0;
    const canSeeFullBal =
      access.isManager || access.isTreasurer || m.userId === user.id;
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
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <span>{team.club.name}</span>
            <span>•</span>
            <span className="text-emerald-400">{fmt.label}</span>
          </div>
          <h1 className="mt-0.5 text-2xl font-extrabold text-white sm:text-3xl">
            {team.name} — Squad, Roles & Ringers
          </h1>
        </div>
      </div>

      <div className="mb-6">
        <InviteShareCard
          teamId={team.id}
          teamSlug={team.slug}
          teamName={team.name}
          inviteToken={team.inviteToken}
          unclaimedCount={unclaimedCount}
          canManage={access.isManager}
        />
      </div>

      <SquadRosterManager
        teamId={team.id}
        teamSlug={team.slug}
        primaryKitHex={team.primaryKitHex}
        secondaryKitHex={team.secondaryKitHex}
        kitPattern={team.kitPattern}
        members={memberRows}
        subTiers={activeSeason?.subTiers ?? []}
        canManage={access.isManager}
        canEditFinances={access.isTreasurer}
        currentUserId={user.id}
      />
    </AppShell>
  );
}
