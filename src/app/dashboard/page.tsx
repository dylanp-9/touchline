import Link from "next/link";
import {
  Plus,
  Users,
  Wallet,
  ArrowRight,
  ShieldCheck,
  UserCheck,
  Calendar,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { TeamCrestBadge, JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import { computeLedgerBalances, formatPence, formatPlayerBalance } from "@/lib/money";

export default async function DashboardPage() {
  const user = await requireUser("/dashboard");
  const navTeams = await getUserAccessibleTeams(user.id);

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
                where: { status: { in: ["SCHEDULED", "SQUAD_SELECTED"] } },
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

  return (
    <AppShell user={user} teams={navTeams}>
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">
            Welcome back, {user.name.split(" ")[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Manage your clubs and switch seamlessly between 11-a-side, 7-a-side,
            and 5-a-side squads.
          </p>
        </div>

        <Link
          href="/teams/new"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-950/50 transition hover:bg-emerald-500"
        >
          <Plus className="h-4 w-4" />
          Create Club or Add Team
        </Link>
      </div>

      {detailedTeams.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-dashed border-slate-800 bg-slate-900/50 p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
            <Users className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-white">
            No teams on your account yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-400">
            Start by creating your 11-a-side (or 5s/7s) team, or open a WhatsApp
            invite link from your manager to claim your squad profile.
          </p>
          <Link
            href="/teams/new"
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-emerald-500"
          >
            <Plus className="h-4 w-4" />
            Launch Team Setup Wizard
          </Link>
        </div>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          {detailedTeams.map((team) => {
            const fmt = MATCH_FORMATS[team.format];
            const myMember = team.squad.find((m) => m.userId === user.id);
            const isClubAdmin = team.club.ownerId === user.id;
            const claimedCount = team.squad.filter(
              (m) => m.memberType === "SQUAD" && m.userId !== null
            ).length;
            const regularSquadCount = team.squad.filter(
              (m) => m.memberType === "SQUAD"
            ).length;
            const guestCount = team.squad.filter(
              (m) => m.memberType === "GUEST"
            ).length;

            const ledger = computeLedgerBalances(team.ledgerEntries);
            const canSeeClubPot =
              isClubAdmin ||
              myMember?.role === "MANAGER" ||
              myMember?.role === "TREASURER" ||
              Boolean(myMember?.isTreasurer);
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
                .sort(
                  (a, b) => a.kickoffAt.getTime() - b.kickoffAt.getTime()
                )[0] ?? null;

            return (
              <div
                key={team.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/80 p-6 transition hover:border-slate-700"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3.5">
                      <TeamCrestBadge
                        teamName={team.name}
                        badgeDataUrl={team.badgeDataUrl}
                        primaryHex={team.primaryKitHex}
                        secondaryHex={team.secondaryKitHex}
                        kitPattern={team.kitPattern}
                        size="md"
                      />
                      <div>
                        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          {team.club.name}
                        </div>
                        <h2 className="text-xl font-bold text-white">
                          {team.name}
                        </h2>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      <JerseyIcon
                        number={myMember?.shirtNumber ?? fmt.playersOnPitch}
                        primaryHex={team.primaryKitHex}
                        secondaryHex={team.secondaryKitHex}
                        kitPattern={team.kitPattern}
                        size="sm"
                      />
                      <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                        {fmt.label}
                      </span>
                      {(isClubAdmin || myMember?.role === "MANAGER") && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Manager
                        </span>
                      )}
                      {myMember &&
                        myMember.role !== "MANAGER" &&
                        !isClubAdmin && (
                          <span className="inline-flex items-center gap-1 rounded-lg bg-sky-500/15 px-2.5 py-1 text-xs font-semibold text-sky-300">
                            <UserCheck className="h-3.5 w-3.5" />
                            #{myMember.shirtNumber ?? "—"} {myMember.preferredSlot}
                          </span>
                        )}
                    </div>
                  </div>

                  <div className="mt-6 grid grid-cols-3 gap-3">
                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] font-medium text-slate-400">
                        Squad Claimed
                      </div>
                      <div className="mt-1 text-base font-bold text-white">
                        {claimedCount} / {regularSquadCount}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {guestCount > 0
                          ? `+ ${guestCount} guest ringer${guestCount > 1 ? "s" : ""}`
                          : "No guests added"}
                      </div>
                    </div>

                    {canSeeClubPot ? (
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                        <div className="text-[11px] font-medium text-slate-400">
                          Team Pot Cash
                        </div>
                        <div className="mt-1 text-base font-bold text-emerald-400">
                          {formatPence(ledger.teamCashInHandPence)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {formatPence(ledger.totalOwedBySquadPence)} owed
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                        <div className="text-[11px] font-medium text-slate-400">
                          Fine Pot
                        </div>
                        <div className="mt-1 text-base font-bold text-purple-300">
                          {formatPence(finePotPence)}
                        </div>
                        <div className="text-[11px] text-rose-400">
                          {formatPence(ledger.totalOwedBySquadPence)} squad debt
                        </div>
                      </div>
                    )}

                    <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                      <div className="text-[11px] font-medium text-slate-400">
                        Your Balance
                      </div>
                      <div
                        className={`mt-1 text-base font-bold ${
                          myBalInfo.state === "CREDIT"
                            ? "text-emerald-400"
                            : myBalInfo.state === "OWES"
                            ? "text-rose-400"
                            : "text-slate-200"
                        }`}
                      >
                        {myBalInfo.formatted}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        {myBalInfo.label}
                      </div>
                    </div>
                  </div>

                  {nextFixture && (
                    <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-800/80 bg-slate-950/50 px-3.5 py-2.5 text-xs">
                      <div className="flex items-center gap-2 text-slate-300">
                        <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                        <span>
                          Next: <strong className="text-white">vs {nextFixture.opponent}</strong> ({nextFixture.venueType})
                        </span>
                      </div>
                      <span className="text-slate-400">
                        {nextFixture.kickoffAt.toLocaleDateString("en-GB", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                        })}
                      </span>
                    </div>
                  )}
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-slate-800 pt-4">
                  <Link
                    href={`/teams/${team.slug}`}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
                  >
                    Open Team Hub
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/teams/${team.slug}/squad`}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
                  >
                    <Users className="h-3.5 w-3.5" />
                    Squad & Invite
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
