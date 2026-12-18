import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import { formatPositionLabel } from "@/lib/formats";
import { getPrimaryPlayerName } from "@/lib/names";
import {
  MotmPublicPollClient,
  type PublicMotmCandidate,
} from "@/app/poll/motm/[token]/MotmPublicPollClient";

export const dynamic = "force-dynamic";

export default async function PublicMotmPollPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;

  const fixture = await prisma.fixture.findUnique({
    where: { motmPollToken: token },
    include: {
      competition: {
        include: {
          season: {
            include: {
              team: {
                include: {
                  club: true,
                },
              },
            },
          },
        },
      },
      appearances: {
        where: { appearanceType: { in: ["STARTER", "SUB_PLAYED"] } },
        include: {
          squadMember: {
            select: {
              id: true,
              displayName: true,
              nickname: true,
              shirtNumber: true,
              preferredSlot: true,
              preferredGroup: true,
            },
          },
        },
      },
      selections: {
        where: { isSelected: true },
        include: {
          squadMember: {
            select: {
              id: true,
              displayName: true,
              nickname: true,
              shirtNumber: true,
              preferredSlot: true,
              preferredGroup: true,
            },
          },
        },
      },
      motmVotes: {
        select: {
          anonymousVoterId: true,
          candidateMemberId: true,
        },
      },
    },
  });

  if (!fixture) {
    notFound();
  }

  const team = fixture.competition.season.team;
  const cookieStore = await cookies();
  const voterId = cookieStore.get("touchline_motm_voter")?.value ?? null;
  const myVote = voterId
    ? fixture.motmVotes.find((v) => v.anonymousVoterId === voterId) ?? null
    : null;

  const isEffectivelyOpen =
    fixture.motmPollOpen &&
    (!fixture.motmPollClosesAt || fixture.motmPollClosesAt >= new Date());

  const candidates: PublicMotmCandidate[] =
    fixture.appearances.length > 0
      ? fixture.appearances
          .map((a) => ({
            squadMemberId: a.squadMember.id,
            displayName: getPrimaryPlayerName(
              a.squadMember.displayName,
              a.squadMember.nickname
            ),
            shirtNumber: a.squadMember.shirtNumber,
            positionLabel: formatPositionLabel(
              team.format,
              a.startingSlot ?? a.squadMember.preferredSlot,
              a.positionGroup ?? a.squadMember.preferredGroup
            ),
            goals: a.goals,
            assists: a.assists,
          }))
          .sort((a, b) => (a.shirtNumber ?? 999) - (b.shirtNumber ?? 999))
      : fixture.selections
          .map((s) => ({
            squadMemberId: s.squadMember.id,
            displayName: getPrimaryPlayerName(
              s.squadMember.displayName,
              s.squadMember.nickname
            ),
            shirtNumber: s.squadMember.shirtNumber,
            positionLabel: formatPositionLabel(
              team.format,
              s.squadMember.preferredSlot,
              s.squadMember.preferredGroup
            ),
            goals: 0,
            assists: 0,
          }))
          .sort((a, b) => (a.shirtNumber ?? 999) - (b.shirtNumber ?? 999));

  const winnerCandidate = fixture.motmWinnerMemberId
    ? candidates.find((c) => c.squadMemberId === fixture.motmWinnerMemberId)
    : null;

  const kickoffDateStr = fixture.kickoffAt.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });

  const hasScore =
    fixture.teamGoals !== null && fixture.opponentGoals !== null;

  return (
    <main className="min-h-screen bg-[#050507] px-4 py-8 text-white sm:py-12">
      <div className="mx-auto max-w-2xl space-y-6">
        {/* Header Card */}
        <header className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              <TeamCrestBadge
                teamName={team.name}
                badgeDataUrl={team.badgeDataUrl}
                primaryHex={team.primaryKitHex}
                secondaryHex={team.secondaryKitHex}
                kitPattern={team.kitPattern}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                  Man of the Match Poll
                </p>
                <h1 className="mt-1 truncate font-display text-2xl font-extrabold uppercase leading-tight text-white sm:text-3xl">
                  {team.name} vs {fixture.opponent}
                </h1>
                <p className="mt-1 text-xs text-zinc-400">
                  {fixture.competition.name} · {kickoffDateStr}
                </p>
              </div>
            </div>

            {hasScore && (
              <div className="shrink-0 rounded-lg border border-white/[0.08] bg-[#050507] px-3.5 py-2 text-center">
                <div className="text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
                  FT
                </div>
                <div className="num font-display text-2xl font-extrabold text-white">
                  {fixture.teamGoals}–{fixture.opponentGoals}
                </div>
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider ${
                isEffectivelyOpen ? "text-white" : "text-zinc-400"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  isEffectivelyOpen ? "bg-white" : "bg-zinc-600"
                }`}
              />
              {isEffectivelyOpen ? "Poll Open" : "Poll Closed"}
            </span>
            {isEffectivelyOpen && fixture.motmPollClosesAt && (
              <span className="text-zinc-500">
                Closes{" "}
                {fixture.motmPollClosesAt.toLocaleDateString("en-GB", {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })}{" "}
                {fixture.motmPollClosesAt.toLocaleTimeString("en-GB", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            )}
          </div>
        </header>

        {/* Voting Section */}
        <MotmPublicPollClient
          token={token}
          isOpen={isEffectivelyOpen}
          initialVotedId={myVote?.candidateMemberId ?? null}
          initialTotalVotes={fixture.motmVotes.length}
          winnerName={winnerCandidate?.displayName ?? null}
          primaryKitHex={team.primaryKitHex}
          secondaryKitHex={team.secondaryKitHex}
          kitPattern={team.kitPattern}
          candidates={candidates}
        />

        <footer className="pt-2 text-center text-[11px] text-zinc-600">
          Powered by Touchline · One vote per device
        </footer>
      </div>
    </main>
  );
}
