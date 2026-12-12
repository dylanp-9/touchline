import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, MapPin, ChevronRight } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { MATCH_FORMATS } from "@/lib/formats";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import {
  computeLedgerBalances,
  formatPence,
  formatPlayerBalance,
} from "@/lib/money";
import { InviteShareCard } from "@/components/InviteShareCard";
import { RsvpQuickButtons } from "@/components/RsvpQuickButtons";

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
      },
      ledgerEntries: {
        orderBy: { occurredAt: "desc" },
      },
      seasons: {
        where: { isActive: true },
        include: { competitions: { select: { id: true, name: true } } },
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

  const myProfile = team.squad.find((m) => m.userId === user.id) ?? null;
  const myBalancePence = myProfile
    ? ledger.playerBalancesPence.get(myProfile.id) ?? 0
    : 0;
  const myBalance = formatPlayerBalance(myBalancePence);

  const regularSquad = team.squad.filter((m) => m.memberType === "SQUAD");
  const unclaimedSquad = regularSquad.filter((m) => m.userId === null);

  const activeSeason = team.seasons[0] ?? null;
  const competitionIds = activeSeason?.competitions.map((c) => c.id) ?? [];
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const upcoming = competitionIds.length
    ? await prisma.fixture.findMany({
        where: {
          competitionId: { in: competitionIds },
          kickoffAt: { gte: startOfToday },
          status: { not: "COMPLETED" },
        },
        orderBy: { kickoffAt: "asc" },
        take: 4,
        include: {
          competition: { select: { name: true } },
          availabilities: { select: { squadMemberId: true, status: true } },
        },
      })
    : [];
  const nextMatch = upcoming[0] ?? null;
  const laterMatches = upcoming.slice(1);

  const myRsvp =
    nextMatch && myProfile
      ? nextMatch.availabilities.find((a) => a.squadMemberId === myProfile.id)
          ?.status ?? null
      : null;
  const inCount =
    nextMatch?.availabilities.filter((a) => a.status === "AVAILABLE").length ??
    0;
  const repliedIds = new Set(
    nextMatch?.availabilities.map((a) => a.squadMemberId) ?? []
  );
  const missingRsvps = nextMatch
    ? regularSquad.filter((m) => !repliedIds.has(m.id)).length
    : 0;
  const playersOwing = regularSquad.filter(
    (m) => (ledger.playerBalancesPence.get(m.id) ?? 0) < 0
  ).length;

  const todo: { label: string; href: string }[] = [];
  if (access.isManager && nextMatch && missingRsvps > 0) {
    todo.push({
      label: `${missingRsvps} haven't replied`,
      href: `/teams/${team.slug}/fixtures/${nextMatch.id}`,
    });
  }
  if (canSeeClubFinances && playersOwing > 0) {
    todo.push({
      label: `${playersOwing} owe money`,
      href: `/teams/${team.slug}/finances`,
    });
  }
  if (access.isManager && unclaimedSquad.length > 0) {
    todo.push({
      label: `${unclaimedSquad.length} not joined yet`,
      href: `/teams/${team.slug}/squad`,
    });
  }

  const fmtDate = (d: Date) =>
    d.toLocaleDateString("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
    });
  const fmtTime = (d: Date) =>
    d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="overview"
    >
      {(claimed === "1" || alreadyClaimed === "1") && myProfile && (
        <div className="mb-5 flex items-center gap-2.5 text-sm text-slate-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-team-text" />
          You&apos;re in as #{myProfile.shirtNumber ?? "—"}{" "}
          {myProfile.displayName}.
        </div>
      )}

      {/* Team header */}
      <div className="flex items-center gap-3">
        <TeamCrestBadge
          teamName={team.name}
          badgeDataUrl={team.badgeDataUrl}
          primaryHex={team.primaryKitHex}
          secondaryHex={team.secondaryKitHex}
          kitPattern={team.kitPattern}
          size="md"
        />
        <div className="min-w-0">
          <h1 className="truncate font-display text-3xl font-bold uppercase leading-none text-white">
            {team.name}
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            {fmt.label}
            {activeSeason ? ` · ${activeSeason.name}` : ""}
          </p>
        </div>
        {myProfile && (
          <Link
            href={`/teams/${team.slug}/finances`}
            className={`press ml-auto shrink-0 rounded-full px-3.5 py-1.5 text-sm font-bold num ${
              myBalance.state === "OWES"
                ? "bg-rose-500 text-white"
                : "bg-white/[0.06] text-slate-200"
            }`}
          >
            {myBalance.state === "OWES"
              ? `You owe ${formatPence(Math.abs(myBalancePence))}`
              : myBalance.state === "CREDIT"
              ? `${myBalance.formatted} credit`
              : "All paid"}
          </Link>
        )}
      </div>

      {/* Manager to-do strip */}
      {todo.length > 0 && (
        <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <span className="shrink-0 self-center text-[11px] font-semibold uppercase tracking-widest text-slate-500">
            To do
          </span>
          {todo.map((t) => (
            <Link
              key={t.label}
              href={t.href}
              className="press inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/5"
            >
              {t.label}
              <ChevronRight className="h-3.5 w-3.5 text-slate-500" />
            </Link>
          ))}
        </div>
      )}

      {/* Next match hero */}
      {nextMatch ? (
        <section className="kit-hero relative mt-5 overflow-hidden rounded-3xl p-5 shadow-2xl shadow-black/50 sm:p-7">
          <Link
            href={`/teams/${team.slug}/fixtures/${nextMatch.id}`}
            className="block"
          >
            <p className="text-[11px] font-semibold uppercase tracking-widest text-white/70">
              Next match · {nextMatch.competition.name}
            </p>
            <div className="mt-3 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold uppercase text-white/60">
                  {nextMatch.venueType === "HOME" ? "vs" : "@"}
                </p>
                <h2 className="truncate font-display text-4xl font-extrabold uppercase leading-none text-white sm:text-5xl">
                  {nextMatch.opponent}
                </h2>
              </div>
              <div className="shrink-0 text-right">
                <p className="num text-5xl font-extrabold leading-none text-white">
                  {inCount}
                </p>
                <p className="text-[11px] font-semibold uppercase tracking-wide text-white/60">
                  in
                </p>
              </div>
            </div>
            <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/80">
              <span className="num text-base font-semibold">
                {fmtDate(nextMatch.kickoffAt)} · {fmtTime(nextMatch.kickoffAt)}
              </span>
              {(nextMatch.venueName || team.homeVenue) && (
                <span className="inline-flex items-center gap-1 text-white/60">
                  <MapPin className="h-3.5 w-3.5" />
                  {nextMatch.venueName ??
                    (nextMatch.venueType === "HOME" ? team.homeVenue : "Away")}
                </span>
              )}
            </p>
          </Link>
          {myProfile && (
            <div className="mt-5">
              <RsvpQuickButtons
                teamId={team.id}
                teamSlug={team.slug}
                fixtureId={nextMatch.id}
                squadMemberId={myProfile.id}
                current={myRsvp}
              />
            </div>
          )}
        </section>
      ) : (
        <section className="mt-5 rounded-3xl border border-dashed border-white/10 p-6 text-center">
          <p className="font-display text-2xl font-bold uppercase text-white">
            No match booked
          </p>
          {access.isManager && (
            <Link
              href={`/teams/${team.slug}/fixtures`}
              className="press mt-3 inline-flex rounded-full bg-team-accent px-4 py-2 text-sm font-bold text-team-ink"
            >
              Add a fixture
            </Link>
          )}
        </section>
      )}

      {/* Later fixtures as plain rows */}
      {laterMatches.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-1 text-[11px] font-semibold uppercase tracking-widest text-slate-500">
            Coming up
          </h3>
          <ul className="divide-y divide-white/[0.06]">
            {laterMatches.map((fix) => (
              <li key={fix.id}>
                <Link
                  href={`/teams/${team.slug}/fixtures/${fix.id}`}
                  className="flex items-center gap-3 py-3"
                >
                  <div className="w-14 shrink-0 num text-sm font-semibold uppercase text-slate-400">
                    {fmtDate(fix.kickoffAt).split(" ").slice(1).join(" ")}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-white">
                      {fix.venueType === "HOME" ? "vs" : "@"} {fix.opponent}
                    </p>
                    <p className="truncate text-xs text-slate-500">
                      {fix.competition.name} · {fmtTime(fix.kickoffAt)}
                    </p>
                  </div>
                  <ChevronRight className="h-4 w-4 text-slate-600" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Stat tiles (managers / treasurers) */}
      {canSeeClubFinances && (
        <section className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-white/[0.06]">
          <Link
            href={`/teams/${team.slug}/finances`}
            className="bg-ink-950 p-4"
          >
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              Kitty
            </p>
            <p className="num mt-1 text-3xl font-bold text-white">
              {formatPence(ledger.teamCashInHandPence)}
            </p>
          </Link>
          <Link
            href={`/teams/${team.slug}/finances`}
            className="bg-ink-950 p-4"
          >
            <p className="text-[11px] font-semibold uppercase tracking-widest text-slate-500">
              Owed to team
            </p>
            <p className="num mt-1 text-3xl font-bold text-rose-400">
              {formatPence(ledger.totalOwedBySquadPence)}
            </p>
          </Link>
        </section>
      )}

      {access.isManager && unclaimedSquad.length > 0 && (
        <div className="mt-8">
          <InviteShareCard
            teamId={team.id}
            teamSlug={team.slug}
            teamName={team.name}
            inviteToken={team.inviteToken}
            unclaimedCount={unclaimedSquad.length}
            canManage={access.isManager}
          />
        </div>
      )}
    </AppShell>
  );
}
