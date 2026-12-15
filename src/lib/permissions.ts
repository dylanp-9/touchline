import { cache } from "react";
import { prisma } from "@/lib/prisma";

export const MAX_CREST_BYTES = 350 * 1024; // Strict 350 KB server-side cap for Base64 crest data URLs

export function validateBadgeDataUrl(
  raw: string | null | undefined
): { ok: true; value: string | null } | { ok: false; error: string } {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) {
    return { ok: true, value: null };
  }

  if (
    !/^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i.test(
      trimmed
    )
  ) {
    return {
      ok: false,
      error:
        "Invalid badge format. Uploaded crests must be a Base64 PNG, JPG, WebP, or SVG image.",
    };
  }

  const byteLen = Buffer.byteLength(trimmed, "utf8");
  if (byteLen > MAX_CREST_BYTES) {
    return {
      ok: false,
      error: `Uploaded crest exceeds the 350 KB limit (${Math.ceil(
        byteLen / 1024
      )} KB). Please use a smaller image.`,
    };
  }

  return { ok: true, value: trimmed };
}

export interface TeamAccessContext {
  isClubOwnerOrAdmin: boolean;
  isManager: boolean;
  isTreasurer: boolean;
  isFineMaster: boolean;
  isPlayer: boolean;
  isPendingApproval: boolean;
  memberId: string | null;
}

export const getUserTeamAccess = cache(async function getUserTeamAccess(
  userId: string,
  teamId: string
): Promise<TeamAccessContext | null> {
  if (!userId || !teamId) return null;

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      club: {
        select: {
          ownerId: true,
          memberships: {
            where: { userId },
            select: { isAdmin: true },
          },
        },
      },
      squad: {
        where: { userId },
        select: {
          id: true,
          role: true,
          isTreasurer: true,
          isFineMaster: true,
          claimStatus: true,
        },
      },
    },
  });

  if (!team) return null;

  const isClubOwnerOrAdmin =
    team.club.ownerId === userId ||
    team.club.memberships.some((m) => m.isAdmin);

  const member = team.squad[0] ?? null;

  if (!isClubOwnerOrAdmin && !member) {
    return null;
  }

  const isPendingApproval =
    !isClubOwnerOrAdmin && member?.claimStatus === "PENDING";

  if (isPendingApproval) {
    return {
      isClubOwnerOrAdmin: false,
      isManager: false,
      isTreasurer: false,
      isFineMaster: false,
      isPlayer: false,
      isPendingApproval: true,
      memberId: member?.id ?? null,
    };
  }

  const isManager = isClubOwnerOrAdmin || member?.role === "MANAGER";
  const isTreasurer =
    isManager || member?.role === "TREASURER" || Boolean(member?.isTreasurer);
  const isFineMaster =
    isManager ||
    member?.role === "FINE_MASTER" ||
    Boolean(member?.isFineMaster);

  return {
    isClubOwnerOrAdmin,
    isManager,
    isTreasurer,
    isFineMaster,
    isPlayer: Boolean(member),
    isPendingApproval: false,
    memberId: member?.id ?? null,
  };
});

/**
 * Cross-team IDOR prevention helpers: verify child entities belong strictly to `teamId`
 * before reading or mutating them in Server Actions.
 */
export async function verifyFixtureBelongsToTeam(
  fixtureId: string,
  teamId: string
) {
  if (!fixtureId || !teamId) return null;
  const fixture = await prisma.fixture.findUnique({
    where: { id: fixtureId },
    include: {
      competition: {
        include: {
          season: { select: { teamId: true } },
        },
      },
    },
  });
  if (!fixture || fixture.competition.season.teamId !== teamId) {
    return null;
  }
  return fixture;
}

export async function verifyCompetitionBelongsToTeam(
  competitionId: string,
  teamId: string
) {
  if (!competitionId || !teamId) return null;
  const comp = await prisma.competition.findUnique({
    where: { id: competitionId },
    include: { season: { select: { teamId: true } } },
  });
  if (!comp || comp.season.teamId !== teamId) {
    return null;
  }
  return comp;
}

export async function verifySeasonBelongsToTeam(
  seasonId: string,
  teamId: string
) {
  if (!seasonId || !teamId) return null;
  const season = await prisma.season.findUnique({
    where: { id: seasonId },
    select: { id: true, teamId: true },
  });
  if (!season || season.teamId !== teamId) {
    return null;
  }
  return season;
}

export async function verifySubTierBelongsToTeam(
  tierId: string,
  teamId: string
) {
  if (!tierId || !teamId) return null;
  const tier = await prisma.seasonSubTier.findUnique({
    where: { id: tierId },
    include: { season: { select: { id: true, teamId: true } } },
  });
  if (!tier || tier.season.teamId !== teamId) {
    return null;
  }
  return tier;
}

export async function verifyMemberBelongsToTeam(
  memberId: string,
  teamId: string
) {
  if (!memberId || !teamId) return null;
  const member = await prisma.squadMember.findUnique({
    where: { id: memberId },
    select: {
      id: true,
      teamId: true,
      userId: true,
      role: true,
      displayName: true,
      claimStatus: true,
      isSelfCreatedClaim: true,
    },
  });
  if (!member || member.teamId !== teamId) {
    return null;
  }
  return member;
}

export async function filterMemberIdsBelongingToTeam(
  memberIds: string[],
  teamId: string
): Promise<Set<string>> {
  if (memberIds.length === 0 || !teamId) return new Set();
  const rows = await prisma.squadMember.findMany({
    where: {
      teamId,
      id: { in: memberIds },
    },
    select: { id: true },
  });
  return new Set(rows.map((r) => r.id));
}
