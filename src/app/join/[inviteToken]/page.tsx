import Link from "next/link";
import { CheckCircle2, Clock, ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatPositionLabel, MATCH_FORMATS } from "@/lib/formats";
import { computeLedgerBalances } from "@/lib/money";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import {
  ClaimProfileClient,
  type UnclaimedMemberOption,
} from "@/components/ClaimProfileClient";

export default async function JoinTeamClaimPage({
  params,
}: {
  params: Promise<{ inviteToken: string }>;
}) {
  const { inviteToken } = await params;
  const currentUser = await getCurrentUser();

  const team = await prisma.team.findUnique({
    where: { inviteToken },
    include: {
      club: true,
      squad: {
        orderBy: [{ memberType: "asc" }, { shirtNumber: "asc" }],
      },
      ledgerEntries: {
        select: {
          squadMemberId: true,
          kind: true,
          status: true,
          amountPence: true,
        },
      },
    },
  });

  if (!team) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#050507] px-4 text-center">
        <div className="max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-8">
          <h1 className="font-display text-xl font-bold uppercase tracking-tight text-white">
            Invite Link Not Found
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            This WhatsApp team invite link may have been rotated by your
            manager. Ask them for the latest link!
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black transition hover:bg-zinc-200"
          >
            Go to Touchline Home
          </Link>
        </div>
      </div>
    );
  }

  const fmt = MATCH_FORMATS[team.format];
  const ledger = computeLedgerBalances(team.ledgerEntries);

  const alreadyClaimedProfile = currentUser
    ? team.squad.find((m) => m.userId === currentUser.id) ?? null
    : null;

  const unclaimedOptions: UnclaimedMemberOption[] = team.squad
    .filter((m) => m.userId === null && m.isActive)
    .map((m) => ({
      id: m.id,
      displayName: m.displayName,
      nickname: m.nickname,
      shirtNumber: m.shirtNumber,
      preferredGroup: m.preferredGroup,
      preferredSlot: m.preferredSlot,
      role: m.role,
      isTreasurer: m.isTreasurer,
      isFineMaster: m.isFineMaster,
      memberType: m.memberType,
      balancePence: ledger.playerBalancesPence.get(m.id) ?? 0,
    }));

  return (
    <div className="min-h-screen bg-[#050507] px-4 py-10">
      <div className="mx-auto max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/touchline-logo.png"
              alt="Touchline"
              className="h-8 w-8 rounded-lg object-cover ring-1 ring-white/15"
            />
            <span className="text-sm font-bold text-white">Touchline</span>
          </Link>
          {currentUser && (
            <span className="text-xs text-zinc-400">
              Signed in as <strong className="text-white">{currentUser.name}</strong>
            </span>
          )}
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-4 border-b border-white/[0.08] pb-6">
            <TeamCrestBadge
              teamName={team.name}
              badgeDataUrl={team.badgeDataUrl}
              primaryHex={team.primaryKitHex}
              secondaryHex={team.secondaryKitHex}
              kitPattern={team.kitPattern}
              size="lg"
            />
            <div>
              <div className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                {team.club.name} · {fmt.label} Squad Invite
              </div>
              <h1 className="mt-0.5 font-display text-2xl font-bold uppercase tracking-tight text-white">
                Join {team.name}
              </h1>
              <p className="mt-0.5 text-xs text-zinc-400">
                Claim your squad profile to RSVP for matches, view lineups, vote
                MOTM &amp; track fees.
              </p>
            </div>
          </div>

          <div className="mt-6">
            {alreadyClaimedProfile ? (
              alreadyClaimedProfile.claimStatus === "PENDING" &&
              team.club.ownerId !== currentUser?.id ? (
                <div className="rounded-lg border border-amber-500/35 bg-[#050507] p-5 text-center">
                  <Clock className="mx-auto h-8 w-8 text-amber-400" />
                  <h2 className="mt-2 text-base font-bold text-white">
                    Claim Pending Manager Approval
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Your request for{" "}
                    <strong className="text-white">
                      {alreadyClaimedProfile.shirtNumber != null
                        ? `#${alreadyClaimedProfile.shirtNumber} `
                        : ""}
                      {alreadyClaimedProfile.displayName}
                    </strong>{" "}
                    is waiting for manager approval.
                  </p>
                  <Link
                    href={`/teams/${team.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black transition hover:bg-zinc-200"
                  >
                    View Claim Status
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ) : (
                <div className="rounded-lg border border-white/[0.12] bg-[#050507] p-5 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-white" />
                  <h2 className="mt-2 text-base font-bold text-white">
                    You&apos;re already on this squad!
                  </h2>
                  <p className="mt-1 text-xs text-zinc-400">
                    Your account is linked to{" "}
                    <strong className="text-white">
                      {alreadyClaimedProfile.shirtNumber != null
                        ? `#${alreadyClaimedProfile.shirtNumber} `
                        : ""}
                      {alreadyClaimedProfile.displayName}
                    </strong>{" "}
                    (
                    {formatPositionLabel(
                      team.format,
                      alreadyClaimedProfile.preferredSlot,
                      alreadyClaimedProfile.preferredGroup
                    )}
                    ).
                  </p>
                  <Link
                    href={`/teams/${team.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-white px-5 py-2.5 text-xs font-bold text-black transition hover:bg-zinc-200"
                  >
                    Open {team.name} Hub
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              )
            ) : (
              <ClaimProfileClient
                inviteToken={team.inviteToken}
                teamName={team.name}
                teamFormat={team.format}
                primaryKitHex={team.primaryKitHex}
                secondaryKitHex={team.secondaryKitHex}
                kitPattern={team.kitPattern}
                unclaimedMembers={unclaimedOptions}
                currentUser={currentUser}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
