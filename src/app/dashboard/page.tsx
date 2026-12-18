import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Plus,
  Users,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  Calendar,
  Clock,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { TeamCrestBadge, JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { computeLedgerBalances, formatPence, formatPlayerBalance } from "@/lib/money";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ hub?: string }>;
}) {
  const { hub } = await searchParams;
  const user = await requireUser("/dashboard");
  const navTeams = await getUserAccessibleTeams(user.id);

  if (navTeams.length === 1 && hub !== "1") {
    redirect(`/teams/${navTeams[0].slug}`);
  }

  const now = new Date();

  const detailedTeams = await prisma.team.findMany({
    where: {
      id: { in: navTeams.map((t) => t.id) },
    },
    include: {
      club: true,
      squad: true,
      ledgerEntries: {
        select: {
          squadMemberId: true,
          kind: true,
          category: true,
          status: true,
          amountPence: true,
        },
      },
      seasons: {
        where: { isActive: true },
        include: {
          competitions: {
            include: {
              fixtures: {
                where: {
                  status: { in: ["SCHEDULED", "SQUAD_SELECTED"] },
                  kickoffAt: { gte: now },
                },
                orderBy: { kickoffAt: "asc" },
                take: 1,
              },
            },
          },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const teamCards = detailedTeams.map((team) => {
    const fmt = MATCH_FORMATS[team.format];
    const myMember = team.squad.find((m) => m.userId === user.id);
    const isClubAdmin = team.club.ownerId === user.id;
    const isMyClaimPending =
      !isClubAdmin && myMember?.claimStatus === "PENDING";
    const claimedCount = team.squad.filter(
      (m) =>
        m.memberType === "SQUAD" &&
        m.userId !== null &&
        m.claimStatus === "APPROVED"
    ).length;
    const pendingCount = team.squad.filter(
      (m) => m.userId !== null && m.claimStatus === "PENDING"
    ).length;
    const regularSquadCount = team.squad.filter(
      (m) => m.memberType === "SQUAD"
    ).length;
    const guestCount = team.squad.filter(
      (m) => m.memberType === "GUEST"
    ).length;

    const ledger = computeLedgerBalances(team.ledgerEntries);
    const canSeeClubPot =
      !isMyClaimPending &&
      (isClubAdmin ||
        myMember?.role === "MANAGER" ||
        myMember?.role === "TREASURER" ||
        Boolean(myMember?.isTreasurer));
    const finePotPence = team.ledgerEntries
      .filter((e) => e.status === "POSTED" && e.category === "FINE")
      .reduce((sum, e) => sum + e.amountPence, 0);
    const myBalancePence = myMember
      ? ledger.playerBalancesPence.get(myMember.id) ?? 0
      : 0;
    const myBalInfo = formatPlayerBalance(myBalancePence);

    const nextFixture =
      team.seasons[0]?.competitions
        .flatMap((c) => c.fixtures)
        .sort((a, b) => a.kickoffAt.getTime() - b.kickoffAt.getTime())[0] ??
      null;

    const isSmallSided =
      team.format === "FIVE_A_SIDE" ||
      team.format === "SIX_A_SIDE" ||
      team.format === "SEVEN_A_SIDE";

    return {
      team,
      fmt,
      myMember,
      isClubAdmin,
      isMyClaimPending,
      claimedCount,
      pendingCount,
      regularSquadCount,
      guestCount,
      ledger,
      canSeeClubPot,
      finePotPence,
      myBalInfo,
      nextFixture,
      isSmallSided,
    };
  });

  const manageableTeamCards = teamCards.filter((c) => c.canSeeClubPot);
  const showClubRollup =
    teamCards.length >= 2 && manageableTeamCards.length > 0;
  const combinedPotPence = manageableTeamCards.reduce(
    (sum, c) => sum + c.ledger.teamCashInHandPence,
    0
  );
  const combinedOwedPence = manageableTeamCards.reduce(
    (sum, c) => sum + c.ledger.totalOwedBySquadPence,
    0
  );

  return (
    <AppShell user={user} teams={navTeams}>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Club Hub
          </p>
          <h1 className="mt-1 font-display text-3xl font-bold uppercase leading-none text-white sm:text-4xl">
            Welcome back, {user.name.split(" ")[0]}
          </h1>
        </div>

        <Link
          href="/teams/new"
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold tracking-tight text-black transition hover:bg-zinc-200"
        >
          <Plus className="h-4 w-4" />
          Create Club or Add Team
        </Link>
      </div>

      {showClubRollup && (
        <div className="mt-6 grid grid-cols-3 divide-x divide-white/[0.08] rounded-lg border border-white/[0.08] bg-[#111114]">
          <div className="min-w-0 px-3.5 py-3 sm:px-5">
            <div className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Squads
            </div>
            <div className="mt-1 truncate font-display text-2xl font-bold tabular-nums leading-none text-white">
              {teamCards.length}
            </div>
          </div>

          <div className="min-w-0 px-3.5 py-3 sm:px-5">
            <div className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Combined Pot
            </div>
            <div className="mt-1 truncate font-display text-2xl font-bold tabular-nums leading-none text-white">
              {formatPence(combinedPotPence)}
            </div>
          </div>

          <div className="min-w-0 px-3.5 py-3 sm:px-5">
            <div className="truncate text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              Total Owed
            </div>
            <div className="mt-1 truncate font-display text-2xl font-bold tabular-nums leading-none text-zinc-200">
              {formatPence(combinedOwedPence)}
            </div>
          </div>
        </div>
      )}

      {teamCards.length === 0 ? (
        <div className="mt-10 rounded-lg border border-dashed border-white/[0.12] bg-[#111114] p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border border-white/[0.08] bg-[#050507] text-white">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="mt-4 font-display text-xl font-bold uppercase tracking-tight text-white">
            No teams on your account yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-400">
            Start by creating your 11-a-side (or 5s/7s) team, or open a WhatsApp
            invite link from your manager to claim your squad profile.
          </p>
          <Link
            href="/teams/new"
            className="mt-6 inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold tracking-tight text-black transition hover:bg-zinc-200"
          >
            <Plus className="h-4 w-4" />
            Launch Team Setup Wizard
          </Link>
        </div>
      ) : (
        <div className="mt-6 grid gap-5 lg:grid-cols-2">
          {teamCards.map(
            ({
              team,
              fmt,
              myMember,
              isClubAdmin,
              isMyClaimPending,
              claimedCount,
              pendingCount,
              regularSquadCount,
              guestCount,
              ledger,
              canSeeClubPot,
              finePotPence,
              myBalInfo,
              nextFixture,
              isSmallSided,
            }) => (
              <div
                key={team.id}
                className="flex flex-col justify-between rounded-lg border border-white/[0.08] bg-[#111114] p-4 transition hover:border-white/[0.16] sm:p-5"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="shrink-0">
                        <TeamCrestBadge
                          teamName={team.name}
                          badgeDataUrl={
                            team.badgeDataUrl ?? team.club.badgeDataUrl
                          }
                          primaryHex={team.primaryKitHex}
                          secondaryHex={team.secondaryKitHex}
                          kitPattern={team.kitPattern}
                          size="md"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                          {team.club.name}
                        </div>
                        <h2 className="truncate text-lg font-bold leading-tight text-white sm:text-xl">
                          {team.name}
                        </h2>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <JerseyIcon
                        number={myMember?.shirtNumber ?? fmt.playersOnPitch}
                        primaryHex={team.primaryKitHex}
                        secondaryHex={team.secondaryKitHex}
                        kitPattern={team.kitPattern}
                        size="sm"
                      />
                    </div>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md border border-white/[0.08] bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                      {fmt.label}
                    </span>
                    {(isClubAdmin ||
                      (!isMyClaimPending && myMember?.role === "MANAGER")) && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                        <ShieldCheck className="h-3 w-3 text-zinc-400" />
                        Manager
                      </span>
                    )}
                    {isMyClaimPending && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                        <Clock className="h-3 w-3 text-zinc-400" />
                        Pending Approval
                      </span>
                    )}
                    {myMember &&
                      !isMyClaimPending &&
                      myMember.role !== "MANAGER" &&
                      !isClubAdmin && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-white/[0.08] bg-white/[0.06] px-2 py-0.5 text-[11px] font-semibold text-zinc-300">
                          <UserCheck className="h-3 w-3 text-zinc-400" />
                          #{myMember.shirtNumber ?? "—"} {myMember.preferredSlot}
                        </span>
                      )}
                  </div>

                  {isMyClaimPending ? (
                    <div className="mt-4 rounded-lg border border-white/[0.08] bg-[#050507]/70 p-3.5 text-xs text-zinc-300">
                      Your request to claim{" "}
                      <strong className="text-white">
                        #{myMember?.shirtNumber ?? "—"} {myMember?.displayName}
                      </strong>{" "}
                      is awaiting manager approval.
                    </div>
                  ) : (
                    <>
                      <div className="mt-4 grid grid-cols-3 divide-x divide-white/[0.08] rounded-lg border border-white/[0.08] bg-[#050507]/60">
                        <div className="min-w-0 px-3 py-2.5">
                          <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                            Squad Claimed
                          </div>
                          <div className="mt-1 truncate text-sm font-bold tabular-nums text-white sm:text-base">
                            {claimedCount} / {regularSquadCount}
                          </div>
                          <div className="truncate text-[11px] text-zinc-500">
                            {pendingCount > 0 &&
                            (isClubAdmin || myMember?.role === "MANAGER")
                              ? `${pendingCount} awaiting approval`
                              : guestCount > 0
                              ? `+ ${guestCount} guest${guestCount > 1 ? "s" : ""}`
                              : "0 guests"}
                          </div>
                        </div>

                        {canSeeClubPot ? (
                          <div className="min-w-0 px-3 py-2.5">
                            <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                              Team Pot Cash
                            </div>
                            <div className="mt-1 truncate text-sm font-bold tabular-nums text-white sm:text-base">
                              {formatPence(ledger.teamCashInHandPence)}
                            </div>
                            <div className="truncate text-[11px] text-zinc-500">
                              {formatPence(ledger.totalOwedBySquadPence)} owed
                            </div>
                          </div>
                        ) : (
                          <div className="min-w-0 px-3 py-2.5">
                            <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                              Fine Pot
                            </div>
                            <div className="mt-1 truncate text-sm font-bold tabular-nums text-white sm:text-base">
                              {formatPence(finePotPence)}
                            </div>
                            <div className="truncate text-[11px] text-zinc-500">
                              {formatPence(ledger.totalOwedBySquadPence)} squad
                              debt
                            </div>
                          </div>
                        )}

                        <div className="min-w-0 px-3 py-2.5">
                          <div className="truncate text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                            Your Balance
                          </div>
                          <div
                            className={`mt-1 truncate text-sm font-bold tabular-nums sm:text-base ${
                              myBalInfo.state === "CREDIT"
                                ? "text-emerald-400"
                                : myBalInfo.state === "OWES"
                                ? "text-rose-400"
                                : "text-zinc-200"
                            }`}
                          >
                            {myBalInfo.formatted}
                          </div>
                          <div className="truncate text-[11px] text-zinc-500">
                            {myBalInfo.label}
                          </div>
                        </div>
                      </div>

                      {nextFixture && (
                        <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#050507]/60 px-3 py-2 text-xs">
                          <div className="flex min-w-0 items-center gap-2 text-zinc-300">
                            <Calendar className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                            <span className="truncate">
                              Next:{" "}
                              <strong className="text-white">
                                vs {nextFixture.opponent}
                              </strong>
                              {!isSmallSided ? ` (${nextFixture.venueType})` : ""}
                            </span>
                          </div>
                          <span className="shrink-0 tabular-nums text-zinc-400">
                            {nextFixture.kickoffAt.toLocaleDateString("en-GB", {
                              weekday: "short",
                              day: "numeric",
                              month: "short",
                            })}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-4">
                  <Link
                    href={`/teams/${team.slug}`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white px-4 py-2.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200"
                  >
                    {isMyClaimPending ? "View Claim Status" : "Open Team Hub"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {!isMyClaimPending && (
                    <Link
                      href={`/teams/${team.slug}/squad`}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#111114] px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white/[0.24]"
                    >
                      <Users className="h-3.5 w-3.5" />
                      Squad &amp; Invite
                    </Link>
                  )}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </AppShell>
  );
}
