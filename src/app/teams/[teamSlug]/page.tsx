import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  Users,
  Wallet,
  ShieldCheck,
  Coins,
  Gavel,
  Calendar,
  Share2,
  CheckCircle2,
  MapPin,
  ArrowRight,
  Palette,
} from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { TeamCrestBadge, JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import {
  computeLedgerBalances,
  formatPence,
  formatPlayerBalance,
} from "@/lib/money";
import { InviteShareCard } from "@/components/InviteShareCard";

export default async function TeamOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamSlug: string }>;
  searchParams: Promise<{ claimed?: string; alreadyClaimed?: string }>;
}) {
  const { teamSlug } = await params;
  const { claimed, alreadyClaimed } = await searchParams;
  const user = await requireUser(`/teams/${teamSlug}`);

  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    include: {
      club: true,
      squad: {
        orderBy: [{ memberType: "asc" }, { shirtNumber: "asc" }],
        include: {
          seasonSubTier: true,
        },
      },
      fineTariffs: {
        orderBy: { sortOrder: "asc" },
      },
      ledgerEntries: {
        orderBy: { occurredAt: "desc" },
        include: {
          squadMember: { select: { displayName: true } },
        },
      },
      seasons: {
        where: { isActive: true },
        include: {
          subTiers: { orderBy: { amountPence: "desc" } },
          competitions: {
            include: {
              fixtures: {
                orderBy: { kickoffAt: "asc" },
                take: 3,
              },
            },
          },
        },
      },
    },
  });

  if (!team) {
    notFound();
  }

  const access = await getUserTeamAccess(user.id, team.id);
  if (!access) {
    redirect("/dashboard");
  }

  const navTeams = await getUserAccessibleTeams(user.id);
  const fmt = MATCH_FORMATS[team.format];
  const ledger = computeLedgerBalances(team.ledgerEntries);
  const canSeeClubFinances = access.isManager || access.isTreasurer;
  const finePotPence = team.ledgerEntries
    .filter((e) => e.status === "POSTED" && e.category === "FINE")
    .reduce((sum, e) => sum + e.amountPence, 0);

  const myProfile = team.squad.find((m) => m.userId === user.id) ?? null;
  const myBalancePence = myProfile
    ? ledger.playerBalancesPence.get(myProfile.id) ?? 0
    : 0;
  const myBalance = formatPlayerBalance(myBalancePence);

  const regularSquad = team.squad.filter((m) => m.memberType === "SQUAD");
  const claimedSquad = regularSquad.filter((m) => m.userId !== null);
  const unclaimedSquad = regularSquad.filter((m) => m.userId === null);
  const guestSquad = team.squad.filter((m) => m.memberType === "GUEST");

  const activeSeason = team.seasons[0] ?? null;
  const upcomingFixtures =
    activeSeason?.competitions.flatMap((c) =>
      c.fixtures.map((f) => ({ ...f, competitionName: c.name }))
    ) ?? [];

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="overview"
    >
      {(claimed === "1" || alreadyClaimed === "1") && myProfile && (
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3.5 text-sm text-emerald-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <div>
            <strong>Profile active!</strong> You are linked to{" "}
            <strong>
              #{myProfile.shirtNumber ?? "—"} {myProfile.displayName}
            </strong>{" "}
            ({myProfile.preferredSlot}) on {team.name}.
          </div>
        </div>
      )}

      {/* Team Hero Card */}
      <div className="rounded-2xl border border-team-accent/30 bg-gradient-to-br from-team-primary/15 via-slate-900/85 to-slate-900/90 p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="flex items-start gap-4">
            <TeamCrestBadge
              teamName={team.name}
              badgeDataUrl={team.badgeDataUrl}
              primaryHex={team.primaryKitHex}
              secondaryHex={team.secondaryKitHex}
              kitPattern={team.kitPattern}
              size="lg"
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {team.club.name}
                </span>
                <span className="rounded-md bg-team-accent/15 px-2 py-0.5 text-[11px] font-semibold text-team-text ring-1 ring-team-accent/30">
                  {fmt.label} • {fmt.defaultDurationMins} mins
                </span>
                {activeSeason && (
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-slate-300">
                    {activeSeason.name}
                  </span>
                )}
              </div>
              <h1 className="mt-1 text-2xl font-extrabold text-white sm:text-3xl">
                {team.name}
              </h1>
              {team.homeVenue && (
                <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
                  <MapPin className="h-3.5 w-3.5 text-slate-500" />
                  {team.homeVenue}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <JerseyIcon
              number={myProfile?.shirtNumber ?? fmt.playersOnPitch}
              primaryHex={team.primaryKitHex}
              secondaryHex={team.secondaryKitHex}
              kitPattern={team.kitPattern}
              size="md"
            />
            {access.isManager && (
              <Link
                href={`/teams/${team.slug}/settings`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/40 hover:text-white"
              >
                <Palette className="h-3.5 w-3.5 text-emerald-400" />
                Edit Badge & Kit
              </Link>
            )}
            {access.isManager && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 ring-1 ring-amber-500/30">
                <ShieldCheck className="h-3.5 w-3.5" />
                Manager Access
              </span>
            )}
            {access.isTreasurer && !access.isManager && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                <Coins className="h-3.5 w-3.5" />
                Treasurer
              </span>
            )}
            {access.isFineMaster && !access.isManager && (
              <span className="inline-flex items-center gap-1 rounded-xl bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-300 ring-1 ring-purple-500/30">
                <Gavel className="h-3.5 w-3.5" />
                Fine Master
              </span>
            )}

            <Link
              href={`/teams/${team.slug}/fixtures`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow-sm transition hover:opacity-90"
            >
              <Calendar className="h-3.5 w-3.5" />
              Fixtures & Lineups
            </Link>
            <Link
              href={`/teams/${team.slug}/finances`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-team-accent/40 bg-team-accent/15 px-4 py-2 text-xs font-bold text-white transition hover:bg-team-accent/25"
            >
              <Wallet className="h-3.5 w-3.5 text-team-text" />
              Pot, Fees & Fines
            </Link>
          </div>
        </div>

        {/* KPI Metrics */}
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Squad Claimed</span>
              <Users className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-extrabold text-white">
              {claimedSquad.length}{" "}
              <span className="text-sm font-medium text-slate-400">
                / {regularSquad.length}
              </span>
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {unclaimedSquad.length} waiting to claim • {guestSquad.length}{" "}
              guest{guestSquad.length === 1 ? "" : "s"}
            </div>
          </div>

          {canSeeClubFinances ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Unified Team Pot (Cash)</span>
                <Wallet className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-emerald-400">
                {formatPence(ledger.teamCashInHandPence)}
              </div>
              <div className="mt-1 text-xs text-slate-500">
                {formatPence(ledger.totalOwedBySquadPence)} outstanding from
                squad
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>Team Fine Pot</span>
                <Gavel className="h-4 w-4 text-purple-400" />
              </div>
              <div className="mt-2 text-2xl font-extrabold text-purple-300">
                {formatPence(finePotPence)}
              </div>
              <div className="mt-1 text-xs font-semibold text-rose-400">
                {formatPence(ledger.totalOwedBySquadPence)} owed by squad
              </div>
            </div>
          )}

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Active Match Fee Rule</span>
              <Coins className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 text-base font-bold text-white">
              {team.matchFeeMode === "FLAT_MATCH_FEE"
                ? `${formatPence(team.starterFeePence)} Flat Match Fee`
                : team.matchFeeMode === "TIERED_APPEARANCE"
                ? `${formatPence(team.starterFeePence)} Start / ${formatPence(
                    team.subPlayedFeePence
                  )} Sub`
                : `${formatPence(team.defaultPitchCostPence)} Pitch Split`}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {team.matchFeeMode === "PITCH_COST_SPLIT"
                ? `Rounds up to nearest ${formatPence(
                    team.pitchSplitRoundUpPence
                  )}`
                : `Guest ${formatPence(team.guestFeePence)} • Concession ${formatPence(
                    team.concessionFeePence
                  )}`}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                {myProfile
                  ? `Your Balance (#${myProfile.shirtNumber ?? "—"})`
                  : "Your Player Profile"}
              </span>
              <Share2 className="h-4 w-4 text-sky-400" />
            </div>
            <div
              className={`mt-2 text-2xl font-extrabold ${
                myBalance.state === "CREDIT"
                  ? "text-emerald-400"
                  : myBalance.state === "OWES"
                  ? "text-rose-400"
                  : "text-white"
              }`}
            >
              {myProfile ? myBalance.formatted : "Not Linked"}
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {myProfile
                ? `${myBalance.label} • ${
                    myProfile.seasonSubTier?.name ?? "No sub tier"
                  }`
                : "Admin-only view"}
            </div>
          </div>
        </div>
      </div>

      {/* Invite Share Card + Upcoming / Setup Overview */}
      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <InviteShareCard
            teamId={team.id}
            teamSlug={team.slug}
            teamName={team.name}
            inviteToken={team.inviteToken}
            unclaimedCount={unclaimedSquad.length}
            canManage={access.isManager}
          />

          {/* Recent Penny-Exact Ledger Preview (Managers & Treasurers only) */}
          {canSeeClubFinances && (
            <div className="mt-6 rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">
                    Recent Unified Team Pot Activity
                  </h2>
                  <p className="text-xs text-slate-400">
                    Stored strictly in integer pence — match fees, season subs,
                    fines, wallet credits & team expenses
                  </p>
                </div>
              </div>

              {team.ledgerEntries.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No ledger transactions recorded yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-800/80">
                  {team.ledgerEntries.slice(0, 6).map((entry) => {
                    const isInflow =
                      entry.kind === "PAYMENT" || entry.kind === "TEAM_INCOME";
                    const isExpense = entry.kind === "EXPENSE";
                    return (
                      <div
                        key={entry.id}
                        className="flex items-center justify-between gap-3 py-2.5 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-slate-200">
                            {entry.title}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {entry.squadMember
                              ? entry.squadMember.displayName
                              : "Team Expense / Club Pot"}{" "}
                            • {entry.category.replace(/_/g, " ")}
                          </div>
                        </div>
                        <div
                          className={`font-bold ${
                            isInflow
                              ? "text-emerald-400"
                              : isExpense
                              ? "text-rose-400"
                              : "text-amber-300"
                          }`}
                        >
                          {isInflow ? "+" : isExpense ? "-" : ""}
                          {formatPence(entry.amountPence)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="space-y-6">
          {/* Season Signing-On Sub Tiers */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-bold text-white">
                Season Signing-On Tiers
              </h2>
              {access.isTreasurer && (
                <Link
                  href={`/teams/${team.slug}/finances?tab=season-subs`}
                  className="text-xs font-semibold text-team-text hover:underline"
                >
                  Edit tiers →
                </Link>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Fully editable per season — assign players on the Squad page
            </p>
            <div className="mt-4 space-y-2.5">
              {(activeSeason?.subTiers ?? []).map((tier) => {
                const assignedCount = team.squad.filter(
                  (m) => m.seasonSubTierId === tier.id
                ).length;
                return (
                  <div
                    key={tier.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-2.5"
                  >
                    <div>
                      <div className="text-xs font-bold text-white">
                        {tier.name}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {assignedCount} player{assignedCount === 1 ? "" : "s"}
                        {tier.exemptWeeklyMatchFee
                          ? " • Weekly fee exempt"
                          : ""}
                      </div>
                    </div>
                    <div className="text-sm font-extrabold text-emerald-400">
                      {formatPence(tier.amountPence)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Upcoming Fixtures Snapshot */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                Upcoming Fixtures
              </h2>
              <Calendar className="h-4 w-4 text-emerald-400" />
            </div>

            {upcomingFixtures.length === 0 ? (
              <p className="mt-3 text-xs text-slate-400">
                Fixtures & interactive visual pitch lineups unlock in Phase 3.
              </p>
            ) : (
              <div className="mt-3 space-y-2.5">
                {upcomingFixtures.map((fix) => (
                  <Link
                    key={fix.id}
                    href={`/teams/${team.slug}/fixtures/${fix.id}`}
                    className="block rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs transition hover:border-team-accent/50"
                  >
                    <div className="text-[11px] font-semibold text-team-text">
                      {fix.competitionName}
                    </div>
                    <div className="mt-0.5 font-bold text-white">
                      vs {fix.opponent} ({fix.venueType})
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      {fix.kickoffAt.toLocaleDateString("en-GB", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}{" "}
                      •{" "}
                      {fix.kickoffAt.toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                  </Link>
                ))}
              </div>
            )}

            <Link
              href={`/teams/${team.slug}/squad`}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
            >
              View Full Squad Roster
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
