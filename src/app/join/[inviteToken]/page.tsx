import Link from "next/link";
import { CheckCircle2, Clock, ArrowRight } from "lucide-react";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MATCH_FORMATS } from "@/lib/formats";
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
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center">
        <div className="max-w-md rounded-lg border border-white/[0.08] bg-[#111114] p-8">
          <h1 className="text-xl font-bold text-white">
            Invite Link Not Found
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            This WhatsApp team invite link may have been rotated by your
            manager. Ask them for the latest link!
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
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
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-slate-950 px-4 py-10">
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
            <span className="text-xs text-slate-400">
              Signed in as <strong className="text-white">{currentUser.name}</strong>
            </span>
          )}
        </div>

        <div className="rounded-lg border border-white/[0.08] bg-[#111114]/90 p-6 shadow-2xl sm:p-8">
          <div className="flex items-center gap-4 border-b border-slate-800 pb-6">
            <TeamCrestBadge
              teamName={team.name}
              badgeDataUrl={team.badgeDataUrl}
              primaryHex={team.primaryKitHex}
              secondaryHex={team.secondaryKitHex}
              kitPattern={team.kitPattern}
              size="lg"
            />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                {team.club.name} • {fmt.label} Squad Invite
              </div>
              <h1 className="mt-0.5 text-2xl font-extrabold text-white">
                Join {team.name}
              </h1>
              <p className="mt-0.5 text-xs text-slate-400">
                Claim your squad profile to RSVP for matches, view lineups, vote
                MOTM & track fees.
              </p>
            </div>
          </div>

          <div className="mt-6">
            {alreadyClaimedProfile ? (
              alreadyClaimedProfile.claimStatus === "PENDING" &&
              team.club.ownerId !== currentUser?.id ? (
                <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-5 text-center">
                  <Clock className="mx-auto h-8 w-8 text-amber-400" />
                  <h2 className="mt-2 text-base font-bold text-white">
                    Claim Pending Manager Approval
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Your request for{" "}
                    <strong>
                      #{alreadyClaimedProfile.shirtNumber ?? "—"}{" "}
                      {alreadyClaimedProfile.displayName}
                    </strong>{" "}
                    is waiting for manager approval.
                  </p>
                  <Link
                    href={`/teams/${team.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-amber-500"
                  >
                    View Claim Status
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
                  <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
                  <h2 className="mt-2 text-base font-bold text-white">
                    You&apos;re already on this squad!
                  </h2>
                  <p className="mt-1 text-xs text-slate-300">
                    Your account is linked to{" "}
                    <strong>
                      #{alreadyClaimedProfile.shirtNumber ?? "—"}{" "}
                      {alreadyClaimedProfile.displayName}
                    </strong>{" "}
                    ({alreadyClaimedProfile.preferredSlot}).
                  </p>
                  <Link
                    href={`/teams/${team.slug}`}
                    className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500"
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
