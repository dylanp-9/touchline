import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CheckCircle2, Clock, MapPin, ChevronRight } from "lucide-react";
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
import { RsvpQuickButtons } from "@/components/RsvpQuickButtons";
import { AnnounceFixtureButton } from "@/components/AnnounceFixtureButton";
import { ChaseUnrepliedButton } from "@/components/ChaseUnrepliedButton";
import { getPrimaryPlayerName } from "@/lib/names";

export default async function TeamOverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ teamSlug: string }>;
  searchParams: Promise<{ claimed?: string; alreadyClaimed?: string }>;
}) {
  const [{ teamSlug }, { claimed, alreadyClaimed }] = await Promise.all([
    params,
    searchParams,
  ]);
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

  const activeSeason = team.seasons[0] ?? null;
  const competitionIds = activeSeason?.competitions.map((c) => c.id) ?? [];
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const [access, navTeams, upcoming] = await Promise.all([
    getUserTeamAccess(user.id, team.id),
    getUserAccessibleTeams(user.id),
    competitionIds.length
      ? prisma.fixture.findMany({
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
      : Promise.resolve([]),
  ]);
  if (!access) {
    redirect("/dashboard");
  }

  const fmt = MATCH_FORMATS[team.format];
  const ledger = computeLedgerBalances(team.ledgerEntries);
  const canSeeClubFinances = access.isManager || access.isTreasurer;

  const myProfile = team.squad.find((m) => m.userId === user.id) ?? null;

  if (access.isPendingApproval) {
    return (
      <AppShell
        user={user}
        teams={navTeams}
      >
        <div className="mx-auto max-w-lg rounded-lg border border-amber-500/35 bg-[#111114] p-6 text-center shadow-2xl sm:p-8">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-lg bg-amber-500/15 text-amber-300">
            <Clock className="h-6 w-6" />
          </div>
          <div className="mt-4 flex items-center justify-center gap-2.5">
            <TeamCrestBadge
              teamName={team.name}
              badgeDataUrl={team.badgeDataUrl}
              primaryHex={team.primaryKitHex}
              secondaryHex={team.secondaryKitHex}
              kitPattern={team.kitPattern}
              size="sm"
            />
            <span className="font-display text-2xl font-bold uppercase text-white">
              {team.name}
            </span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-extrabold uppercase tracking-tight text-white">
            Claim Pending Manager Approval
          </h1>
          <p className="mt-2 text-sm text-zinc-300">
            Your request to claim{" "}
            <strong className="text-white">
              #{myProfile?.shirtNumber ?? "—"}{" "}
              {myProfile
                ? getPrimaryPlayerName(myProfile.displayName, myProfile.nickname)
                : user.name}
            </strong>{" "}
            has been sent to your team manager. Full access to fixtures,
            lineups, RSVPs, and squad fees will unlock automatically as soon as
            they approve it.
          </p>
          <Link
            href="/dashboard"
            className="press mt-6 inline-flex items-center justify-center rounded-full border border-white/10 bg-white/[0.06] px-5 py-2.5 text-xs font-bold text-white hover:bg-white/10"
          >
            Back to Dashboard
          </Link>
        </div>
      </AppShell>
    );
  }

  const myBalancePence = myProfile
    ? ledger.playerBalancesPence.get(myProfile.id) ?? 0
    : 0;
  const myBalance = formatPlayerBalance(myBalancePence);

  const regularSquad = team.squad.filter((m) => m.memberType === "SQUAD");
  const unclaimedSquad = regularSquad.filter((m) => m.userId === null);
  const pendingClaims = team.squad.filter(
    (m) => m.userId !== null && m.claimStatus === "PENDING"
  );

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
  const unrepliedMembers = nextMatch
    ? regularSquad.filter((m) => !repliedIds.has(m.id))
    : [];
  const missingRsvps = unrepliedMembers.length;
  const nextMatchInNames = nextMatch
    ? team.squad
        .filter((m) =>
          nextMatch.availabilities.some(
            (a) => a.squadMemberId === m.id && a.status === "AVAILABLE"
          )
        )
        .map((m) => getPrimaryPlayerName(m.displayName, m.nickname))
    : [];
  const nextMatchMaybeNames = nextMatch
    ? team.squad
        .filter((m) =>
          nextMatch.availabilities.some(
            (a) => a.squadMemberId === m.id && a.status === "MAYBE"
          )
        )
        .map((m) => getPrimaryPlayerName(m.displayName, m.nickname))
    : [];
  const nextMatchUnrepliedNames = unrepliedMembers.map((m) =>
    getPrimaryPlayerName(m.displayName, m.nickname)
  );
  const playersOwing = regularSquad.filter(
    (m) => (ledger.playerBalancesPence.get(m.id) ?? 0) < 0
  ).length;

  const todo: { label: string; href: string }[] = [];
  if (access.isManager && pendingClaims.length > 0) {
    todo.push({
      label: `${pendingClaims.length} claim${
        pendingClaims.length === 1 ? "" : "s"
      } awaiting approval`,
      href: `/teams/${team.slug}/squad`,
    });
  }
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
        <div className="mb-5 flex items-center gap-2.5 text-sm text-zinc-200">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-team-text" />
          You&apos;re in as #{myProfile.shirtNumber ?? "—"}{" "}
          {getPrimaryPlayerName(myProfile.displayName, myProfile.nickname)}.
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
          <p className="mt-1 text-xs text-zinc-400">
            {fmt.label}
            {activeSeason ? ` · ${activeSeason.name}` : ""}
          </p>
        </div>
        {myProfile && (
          <Link
            href={`/teams/${team.slug}/finances`}
            className={`press ml-auto shrink-0 rounded-sm px-3 py-1.5 text-sm font-bold num ${
              myBalance.state === "OWES"
                ? "bg-red-500 text-white"
                : "border border-white/[0.08] bg-[#111114] text-zinc-200"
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
      {(todo.length > 0 || (nextMatch && missingRsvps > 0)) && (
        <div className="no-scrollbar -mx-4 mt-5 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <span className="shrink-0 self-center text-[11px] font-semibold uppercase tracking-widest text-zinc-500">
            To do
          </span>
          {nextMatch && missingRsvps > 0 && (
            <ChaseUnrepliedButton
              label={`Chase Unreplied (${missingRsvps})`}
              payload={{
                teamName: team.name,
                teamSlug: team.slug,
                fixtureId: nextMatch.id,
                opponent: nextMatch.opponent,
                kickoffLabel: `${fmtDate(nextMatch.kickoffAt)} · ${fmtTime(
                  nextMatch.kickoffAt
                )}`,
                rsvpCutoffLabel: nextMatch.rsvpCutoffAt
                  ? `${fmtDate(nextMatch.rsvpCutoffAt)} ${fmtTime(
                      nextMatch.rsvpCutoffAt
                    )}`
                  : null,
                inNames: nextMatchInNames,
                maybeNames: nextMatchMaybeNames,
                unrepliedNames: nextMatchUnrepliedNames,
              }}
            />
          )}
          {todo.map((t) => (
            <Link
              key={t.label}
              href={t.href}
              className="press inline-flex shrink-0 items-center gap-1 rounded-full border border-white/10 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/5"
            >
              {t.label}
              <ChevronRight className="h-3.5 w-3.5 text-zinc-500" />
            </Link>
          ))}
        </div>
      )}

      {/* Next match hero */}
      {nextMatch ? (
        <section className="relative mt-5 overflow-hidden rounded-lg border border-white/[0.1] bg-[#0E0E11] p-5 sm:p-7">
          <div
            className="absolute inset-x-0 top-0 h-[2px] bg-[#EF4444]"
            aria-hidden="true"
          />
          <Link
            href={`/teams/${team.slug}/fixtures/${nextMatch.id}`}
            className="block"
          >
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
              Next match · {nextMatch.competition.name}
            </p>
            <div className="mt-3 flex items-end justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-sm font-semibold uppercase tracking-widest text-zinc-500">
                  {nextMatch.venueType === "HOME" ? "vs" : "@"}
                </p>
                <h2 className="truncate font-display text-4xl font-extrabold uppercase leading-[0.95] tracking-tight text-white sm:text-6xl">
                  {nextMatch.opponent}
                </h2>
              </div>
              <div className="shrink-0 text-right">
                <p className="num font-display text-5xl font-extrabold leading-none text-white sm:text-6xl">
                  {inCount}
                </p>
                <p className="mt-1 text-[11px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                  in
                </p>
              </div>
            </div>
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-300">
              <span className="num text-base font-semibold text-white">
                {fmtDate(nextMatch.kickoffAt)} · {fmtTime(nextMatch.kickoffAt)}
              </span>
              {(nextMatch.venueName || team.homeVenue) && (
                <span className="inline-flex items-center gap-1 text-zinc-400">
                  <MapPin className="h-3.5 w-3.5" />
                  {nextMatch.venueName ??
                    (nextMatch.venueType === "HOME" ? team.homeVenue : "Away")}
                </span>
              )}
            </p>
          </Link>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            {myProfile && (
              <RsvpQuickButtons
                teamId={team.id}
                teamSlug={team.slug}
                fixtureId={nextMatch.id}
                squadMemberId={myProfile.id}
                current={myRsvp}
              />
            )}
            <AnnounceFixtureButton
              teamName={team.name}
              teamSlug={team.slug}
              fixtureId={nextMatch.id}
              opponent={nextMatch.opponent}
              competitionName={nextMatch.competition.name}
              format={team.format}
              venueType={nextMatch.venueType}
              venueName={nextMatch.venueName}
              fallbackHomeVenue={team.homeVenue}
              kickoffIso={nextMatch.kickoffAt.toISOString()}
              notes={nextMatch.notes}
              variant="hero"
            />
          </div>
        </section>
      ) : (
        <section className="mt-5 rounded-lg border border-dashed border-white/[0.12] bg-[#111114] p-6 text-center">
          <p className="font-display text-2xl font-bold uppercase text-white">
            No match booked
          </p>
          {access.isManager && (
            <Link
              href={`/teams/${team.slug}/fixtures`}
              className="press mt-3 inline-flex rounded-md bg-white px-4 py-2 text-sm font-bold tracking-tight text-black hover:bg-zinc-200"
            >
              Add a fixture
            </Link>
          )}
        </section>
      )}

      {/* Later fixtures as plain hairline rows */}
      {laterMatches.length > 0 && (
        <section className="mt-8">
          <h3 className="mb-1 border-b border-white/[0.08] pb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Coming up
          </h3>
          <ul>
            {laterMatches.map((fix) => (
              <li
                key={fix.id}
                className="flex items-center justify-between gap-2 border-b border-white/[0.08] py-3"
              >
                <Link
                  href={`/teams/${team.slug}/fixtures/${fix.id}`}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <div className="w-14 shrink-0 num text-sm font-semibold uppercase text-zinc-400">
                    {fmtDate(fix.kickoffAt).split(" ").slice(1).join(" ")}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-white">
                      vs {fix.opponent}
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {fix.competition.name} · {fmtTime(fix.kickoffAt)}
                    </p>
                  </div>
                </Link>
                <div className="flex shrink-0 items-center gap-2">
                  <AnnounceFixtureButton
                    teamName={team.name}
                    teamSlug={team.slug}
                    fixtureId={fix.id}
                    opponent={fix.opponent}
                    competitionName={fix.competition.name}
                    format={team.format}
                    venueType={fix.venueType}
                    venueName={fix.venueName}
                    fallbackHomeVenue={team.homeVenue}
                    kickoffIso={fix.kickoffAt.toISOString()}
                    notes={fix.notes}
                    variant="icon"
                  />
                  <Link
                    href={`/teams/${team.slug}/fixtures/${fix.id}`}
                    aria-label={`Open ${fix.opponent} fixture`}
                    className="p-1 text-zinc-600 hover:text-zinc-300"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Kitty / Owed hairline rows (managers / treasurers) */}
      {canSeeClubFinances && (
        <section className="mt-8">
          <h3 className="mb-1 border-b border-white/[0.08] pb-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Money
          </h3>
          <Link
            href={`/teams/${team.slug}/finances`}
            className="flex items-center justify-between gap-4 border-b border-white/[0.08] py-3.5 transition-colors hover:bg-white/[0.02]"
          >
            <span className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
              Kitty
            </span>
            <span className="flex items-center gap-2">
              <span className="num font-display text-2xl font-bold text-white">
                {formatPence(ledger.teamCashInHandPence)}
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-600" />
            </span>
          </Link>
          <Link
            href={`/teams/${team.slug}/finances`}
            className="flex items-center justify-between gap-4 border-b border-white/[0.08] py-3.5 transition-colors hover:bg-white/[0.02]"
          >
            <span className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
              Owed to team
            </span>
            <span className="flex items-center gap-2">
              <span className="num font-display text-2xl font-bold text-[#EF4444]">
                {formatPence(ledger.totalOwedBySquadPence)}
              </span>
              <ChevronRight className="h-4 w-4 text-zinc-600" />
            </span>
          </Link>
        </section>
      )}
    </AppShell>
  );
}
