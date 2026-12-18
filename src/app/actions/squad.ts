"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import {
  createSessionCookie,
  getCurrentUser,
  hashPassword,
  normalizeEmail,
  requireUser,
  verifyPassword,
} from "@/lib/auth";
import {
  getUserTeamAccess,
  verifyMemberBelongsToTeam,
  verifySubTierBelongsToTeam,
} from "@/lib/permissions";
import { derivePositionGroup, isSmallSidedFormat } from "@/lib/formats";
import { normalizeNickname } from "@/lib/names";
import { generateClaimCode, generateInviteToken } from "@/lib/tokens";
import type {
  FeeExemptionType,
  MatchFormat,
  MemberType,
  PositionGroup,
  SquadRole,
} from "@prisma/client";

export interface CreatedSquadMemberPayload {
  id: string;
  userId: string | null;
  claimStatus: "UNCLAIMED" | "PENDING" | "APPROVED";
  claimedByName: string | null;
  claimedByEmail: string | null;
  displayName: string;
  nickname: string | null;
  email: string | null;
  phone: string | null;
  shirtNumber: number | null;
  preferredGroup: PositionGroup;
  preferredSlot: string;
  role: SquadRole;
  isTreasurer: boolean;
  isFineMaster: boolean;
  memberType: MemberType;
  feeExemptionType: FeeExemptionType;
  seasonSubTierId: string | null;
  seasonSubTierName: string | null;
  seasonSubTierAmountPence: number | null;
  balancePence: number;
  gkTurnsCount: number;
  lastGkAt: string | null;
  gkRotationExcluded: boolean;
}

export async function addSquadMemberAction(
  _prevState: {
    error?: string;
    success?: string;
    player?: CreatedSquadMemberPayload;
  } | null,
  formData: FormData
): Promise<{
  error?: string;
  success?: string;
  player?: CreatedSquadMemberPayload;
}> {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");

  const displayName = String(formData.get("displayName") ?? "").trim();
  if (!displayName) {
    return { error: "Player name is required." };
  }

  const memberType = (String(formData.get("memberType") ?? "SQUAD") ||
    "SQUAD") as MemberType;
  const rawSubTierId =
    memberType === "SQUAD"
      ? String(formData.get("seasonSubTierId") ?? "").trim() || null
      : null;

  const [access, verifiedSubTier] = await Promise.all([
    getUserTeamAccess(user.id, teamId),
    rawSubTierId
      ? verifySubTierBelongsToTeam(rawSubTierId, teamId)
      : Promise.resolve(null),
  ]);

  if (!access?.isManager) {
    return { error: "Only team managers can add squad players or ringers." };
  }

  if (rawSubTierId && !verifiedSubTier) {
    return { error: "Selected signing-on tier does not belong to this team." };
  }

  const seasonSubTierId = verifiedSubTier ? verifiedSubTier.id : null;
  const nickname = normalizeNickname(formData.get("nickname"));

  const rawShirt = String(formData.get("shirtNumber") ?? "").trim();
  const shirtNumber = rawShirt ? parseInt(rawShirt, 10) : null;
  const preferredSlot =
    String(formData.get("preferredSlot") ?? "CM").trim() || "CM";
  const preferredGroup = derivePositionGroup(preferredSlot);

  const isTreasurer = formData.get("isTreasurer") === "on";
  const isFineMaster = formData.get("isFineMaster") === "on";
  const isCoManager = formData.get("isCoManager") === "on";

  const role: SquadRole = isCoManager
    ? "MANAGER"
    : isTreasurer
    ? "TREASURER"
    : isFineMaster
    ? "FINE_MASTER"
    : "PLAYER";

  const defaultExemption: FeeExemptionType =
    memberType === "GUEST" ? "GUEST_RATE" : "STANDARD";
  const feeExemptionType = (String(
    formData.get("feeExemptionType") ?? defaultExemption
  ) || defaultExemption) as FeeExemptionType;

  const postSeasonSubNow =
    memberType === "SQUAD" && formData.get("postSeasonSubNow") === "on";
  const shouldPostSeasonSub =
    postSeasonSubNow &&
    verifiedSubTier !== null &&
    verifiedSubTier.amountPence > 0;

  const emailRaw = String(formData.get("email") ?? "").trim();
  const email = emailRaw ? normalizeEmail(emailRaw) : null;
  const phone = String(formData.get("phone") ?? "").trim() || null;

  const created = await prisma.squadMember.create({
    data: {
      teamId,
      displayName,
      nickname,
      email,
      phone,
      shirtNumber: Number.isNaN(shirtNumber ?? NaN) ? null : shirtNumber,
      preferredSlot,
      preferredGroup,
      memberType,
      role,
      isTreasurer,
      isFineMaster,
      feeExemptionType,
      seasonSubTierId,
      claimCode: generateClaimCode(),
      claimStatus: "UNCLAIMED",
      ...(shouldPostSeasonSub && verifiedSubTier
        ? {
            ledgerEntries: {
              create: {
                teamId,
                seasonId: verifiedSubTier.seasonId,
                kind: "CHARGE",
                category: "SEASON_SUB",
                status: "POSTED",
                amountPence: verifiedSubTier.amountPence,
                title: `Signing-On Sub (${verifiedSubTier.name})`,
              },
            },
          }
        : {}),
    },
  });

  revalidatePath(`/teams/${teamSlug}/squad`);

  return {
    success:
      memberType === "GUEST"
        ? `Added guest ringer "${displayName}".`
        : `Added "${displayName}" to squad roster.`,
    player: {
      id: created.id,
      userId: created.userId,
      claimStatus: created.claimStatus,
      claimedByName: null,
      claimedByEmail: null,
      displayName: created.displayName,
      nickname: created.nickname,
      email: created.email,
      phone: created.phone,
      shirtNumber: created.shirtNumber,
      preferredGroup: created.preferredGroup,
      preferredSlot: created.preferredSlot,
      role: created.role,
      isTreasurer: created.isTreasurer,
      isFineMaster: created.isFineMaster,
      memberType: created.memberType,
      feeExemptionType: created.feeExemptionType,
      seasonSubTierId: created.seasonSubTierId,
      seasonSubTierName: verifiedSubTier?.name ?? null,
      seasonSubTierAmountPence: verifiedSubTier?.amountPence ?? null,
      balancePence:
        shouldPostSeasonSub && verifiedSubTier
          ? -verifiedSubTier.amountPence
          : 0,
      gkTurnsCount: created.gkTurnsCount,
      lastGkAt: created.lastGkAt ? created.lastGkAt.toISOString() : null,
      gkRotationExcluded: created.gkRotationExcluded,
    },
  };
}

export async function updateSquadMemberAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const memberId = String(formData.get("memberId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access || access.isPendingApproval) {
    throw new Error("Insufficient permissions to update squad member.");
  }

  const existing = await prisma.squadMember.findUnique({
    where: { id: memberId },
  });
  if (!existing || existing.teamId !== teamId) {
    throw new Error("Squad member not found.");
  }

  const isSelf = existing.userId === user.id;
  if (!access.isManager && !access.isTreasurer && !isSelf) {
    throw new Error("Insufficient permissions to update squad member.");
  }

  const hasNicknameField = formData.has("nickname");
  const nextNickname = hasNicknameField
    ? normalizeNickname(formData.get("nickname"))
    : existing.nickname;

  // Regular player editing their own profile: nickname only
  if (!access.isManager && !access.isTreasurer && isSelf) {
    await prisma.$transaction([
      prisma.squadMember.update({
        where: { id: memberId },
        data: { nickname: nextNickname },
      }),
      prisma.user.update({
        where: { id: user.id },
        data: { nickname: nextNickname },
      }),
    ]);

    revalidatePath(`/teams/${teamSlug}`);
    revalidatePath(`/teams/${teamSlug}/squad`);
    revalidatePath(`/teams/${teamSlug}/fixtures`);
    revalidatePath("/dashboard");
    return;
  }

  const feeExemptionType = String(
    formData.get("feeExemptionType") ?? existing.feeExemptionType
  ) as FeeExemptionType;
  const rawSubTierId =
    String(formData.get("seasonSubTierId") ?? "").trim() || null;
  let seasonSubTierId: string | null = null;
  if (rawSubTierId) {
    const validTier = await verifySubTierBelongsToTeam(rawSubTierId, teamId);
    if (!validTier) {
      throw new Error("Signing-on tier does not belong to this team.");
    }
    seasonSubTierId = validTier.id;
  }

  // If user is Treasurer only (not Manager), allow updating financial settings (plus own nickname if self)
  if (!access.isManager) {
    await prisma.squadMember.update({
      where: { id: memberId },
      data: {
        feeExemptionType,
        seasonSubTierId,
        ...(isSelf && hasNicknameField ? { nickname: nextNickname } : {}),
      },
    });
    if (isSelf && hasNicknameField) {
      await prisma.user.update({
        where: { id: user.id },
        data: { nickname: nextNickname },
      });
    }
  } else {
    const displayName =
      String(formData.get("displayName") ?? existing.displayName).trim() ||
      existing.displayName;
    const rawShirt = String(formData.get("shirtNumber") ?? "").trim();
    const shirtNumber = rawShirt ? parseInt(rawShirt, 10) : null;
    const preferredSlot =
      String(formData.get("preferredSlot") ?? existing.preferredSlot).trim() ||
      "CM";
    const preferredGroup = derivePositionGroup(preferredSlot);
    const memberType = String(
      formData.get("memberType") ?? existing.memberType
    ) as MemberType;

    const isCoManager = formData.get("isCoManager") === "on";
    const isTreasurer = formData.get("isTreasurer") === "on";
    const isFineMaster = formData.get("isFineMaster") === "on";

    const role: SquadRole = isCoManager
      ? "MANAGER"
      : isTreasurer
      ? "TREASURER"
      : isFineMaster
      ? "FINE_MASTER"
      : "PLAYER";

    await prisma.squadMember.update({
      where: { id: memberId },
      data: {
        displayName,
        nickname: nextNickname,
        shirtNumber: Number.isNaN(shirtNumber ?? NaN) ? null : shirtNumber,
        preferredSlot,
        preferredGroup,
        memberType,
        role,
        isTreasurer,
        isFineMaster,
        feeExemptionType,
        seasonSubTierId: memberType === "GUEST" ? null : seasonSubTierId,
      },
    });

    if (isSelf && hasNicknameField) {
      await prisma.user.update({
        where: { id: user.id },
        data: { nickname: nextNickname },
      });
    }
  }

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath("/dashboard");
}

export async function removeSquadMemberAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const memberId = String(formData.get("memberId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    throw new Error("Only managers can remove squad members.");
  }

  const target = await prisma.squadMember.findUnique({
    where: { id: memberId },
  });
  if (!target || target.teamId !== teamId) return;

  // Prevent accidentally deleting one's own manager profile if sole manager
  if (target.userId === user.id && target.role === "MANAGER") {
    return;
  }

  await prisma.squadMember.delete({
    where: { id: memberId },
  });

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath("/dashboard");
}

/**
 * Manager-only fallback when a claimed squad player gets locked out (since custom password auth has no SMTP email resets):
 * Unlinks `userId` and rotates `claimCode` (plus optionally rotates the team `/join/[inviteToken]` link)
 * while preserving 100% of the player's appearances, stats, delegated roles, and fee ledger history.
 */
export async function resetSquadMemberLoginAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const memberId = String(formData.get("memberId") ?? "");
  const rotateTeamInvite = formData.get("rotateTeamInvite") === "on";

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    throw new Error("Only team managers can reset a player's claimed login.");
  }

  const target = await verifyMemberBelongsToTeam(memberId, teamId);
  if (!target || target.userId === null) {
    return;
  }

  // Prevent accidentally unlinking the manager's own active login
  if (target.userId === user.id) {
    return;
  }

  await prisma.$transaction([
    prisma.squadMember.update({
      where: { id: target.id },
      data: {
        userId: null,
        claimStatus: "UNCLAIMED",
        isSelfCreatedClaim: false,
        claimCode: generateClaimCode(),
      },
    }),
    ...(rotateTeamInvite
      ? [
          prisma.team.update({
            where: { id: teamId },
            data: {
              inviteToken: generateInviteToken("join"),
            },
          }),
        ]
      : []),
  ]);

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath("/dashboard");
}

export async function regenerateInviteTokenAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    throw new Error("Only managers can rotate the team invite link.");
  }

  await prisma.team.update({
    where: { id: teamId },
    data: {
      inviteToken: generateInviteToken("join"),
    },
  });

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
}

export async function claimSquadProfileAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const inviteToken = String(formData.get("inviteToken") ?? "").trim();
  const selectedMemberId = String(
    formData.get("selectedMemberId") ?? ""
  ).trim();
  const authMode = String(formData.get("authMode") ?? "current");
  const newPreferredSlot =
    String(formData.get("newPreferredSlot") ?? "CM").trim() || "CM";
  const submittedNickname = normalizeNickname(formData.get("nickname"));

  const team = await prisma.team.findUnique({
    where: { inviteToken },
    include: {
      club: {
        include: {
          memberships: {
            where: { isAdmin: true },
            select: { userId: true },
          },
        },
      },
    },
  });

  if (!team) {
    return { error: "This invite link is invalid or has expired." };
  }

  if (!selectedMemberId) {
    return {
      error:
        "Please select your name from the squad list (or choose 'Join as New Player').",
    };
  }

  let activeUser = await getCurrentUser();

  if (!activeUser) {
    const rawEmail = String(formData.get("email") ?? "");
    const password = String(formData.get("password") ?? "");

    if (!rawEmail || !password) {
      return { error: "Please enter your email and password to continue." };
    }

    const email = normalizeEmail(rawEmail);

    if (authMode === "signin") {
      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (
        !existingUser ||
        !(await verifyPassword(password, existingUser.passwordHash))
      ) {
        return { error: "Incorrect email or password." };
      }
      activeUser = {
        id: existingUser.id,
        email: existingUser.email,
        name: existingUser.name,
        nickname: existingUser.nickname,
        phone: existingUser.phone,
      };
    } else {
      // register new user
      const name = String(formData.get("name") ?? "").trim();
      const phone = String(formData.get("phone") ?? "").trim() || null;
      if (!name) {
        return { error: "Please enter your full name." };
      }
      if (password.length < 6) {
        return { error: "Password must be at least 6 characters." };
      }
      const existingUser = await prisma.user.findUnique({ where: { email } });
      if (existingUser) {
        return {
          error:
            "An account with that email already exists — switch to 'I already have an account' to sign in and claim.",
        };
      }
      const passwordHash = await hashPassword(password);
      const createdUser = await prisma.user.create({
        data: {
          name,
          nickname: submittedNickname,
          email,
          phone,
          passwordHash,
        },
      });
      activeUser = {
        id: createdUser.id,
        email: createdUser.email,
        name: createdUser.name,
        nickname: createdUser.nickname,
        phone: createdUser.phone,
      };
    }

    await createSessionCookie(activeUser.id);
  }

  // Verify user hasn't already claimed a profile on this team
  const existingTeamProfile = await prisma.squadMember.findFirst({
    where: {
      teamId: team.id,
      userId: activeUser.id,
    },
  });

  if (existingTeamProfile) {
    redirect(
      existingTeamProfile.claimStatus === "PENDING"
        ? `/teams/${team.slug}?claimed=pending`
        : `/teams/${team.slug}?alreadyClaimed=1`
    );
  }

  const isClubOwnerOrAdmin =
    team.club.ownerId === activeUser.id ||
    team.club.memberships.some((m) => m.userId === activeUser!.id);
  const nextClaimStatus = isClubOwnerOrAdmin ? "APPROVED" : "PENDING";

  if (selectedMemberId === "__NEW__") {
    await prisma.squadMember.create({
      data: {
        teamId: team.id,
        userId: activeUser.id,
        displayName: activeUser.name,
        nickname: submittedNickname || activeUser.nickname,
        email: activeUser.email,
        phone: activeUser.phone,
        preferredSlot: newPreferredSlot,
        preferredGroup: derivePositionGroup(newPreferredSlot),
        role: "PLAYER",
        memberType: "SQUAD",
        claimStatus: nextClaimStatus,
        isSelfCreatedClaim: !isClubOwnerOrAdmin,
        claimCode: generateClaimCode(),
      },
    });
  } else {
    const memberToClaim = await prisma.squadMember.findUnique({
      where: { id: selectedMemberId },
    });

    if (
      !memberToClaim ||
      memberToClaim.teamId !== team.id ||
      memberToClaim.userId !== null
    ) {
      return {
        error:
          "That squad profile has already been claimed. Pick another profile or join as a new player.",
      };
    }

    await prisma.squadMember.update({
      where: { id: memberToClaim.id },
      data: {
        userId: activeUser.id,
        claimStatus: nextClaimStatus,
        isSelfCreatedClaim: false,
        nickname:
          submittedNickname || memberToClaim.nickname || activeUser.nickname,
        email: memberToClaim.email || activeUser.email,
        phone: memberToClaim.phone || activeUser.phone,
      },
    });
  }

  await prisma.clubMembership.upsert({
    where: {
      clubId_userId: {
        clubId: team.clubId,
        userId: activeUser.id,
      },
    },
    update: {},
    create: {
      clubId: team.clubId,
      userId: activeUser.id,
      isAdmin: false,
    },
  });

  revalidatePath(`/teams/${team.slug}`);
  revalidatePath(`/teams/${team.slug}/squad`);
  revalidatePath("/dashboard");

  redirect(
    nextClaimStatus === "PENDING"
      ? `/teams/${team.slug}?claimed=pending`
      : `/teams/${team.slug}?claimed=1`
  );
}

export async function approveSquadClaimAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const memberId = String(formData.get("memberId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    throw new Error("Only team managers can approve claimed profiles.");
  }

  const target = await verifyMemberBelongsToTeam(memberId, teamId);
  if (!target || !target.userId) return;

  await prisma.squadMember.update({
    where: { id: target.id },
    data: {
      claimStatus: "APPROVED",
      isSelfCreatedClaim: false,
    },
  });

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath("/dashboard");
}

export async function rejectSquadClaimAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const memberId = String(formData.get("memberId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    throw new Error("Only team managers can reject claimed profiles.");
  }

  const target = await prisma.squadMember.findUnique({
    where: { id: memberId },
    include: {
      _count: {
        select: {
          appearances: true,
          ledgerEntries: true,
          selections: true,
          lineupSlots: true,
        },
      },
    },
  });
  if (!target || target.teamId !== teamId || target.userId === user.id) {
    return;
  }

  const hasTeamHistory =
    target._count.appearances > 0 ||
    target._count.ledgerEntries > 0 ||
    target._count.selections > 0 ||
    target._count.lineupSlots > 0;

  if (target.isSelfCreatedClaim && !hasTeamHistory) {
    await prisma.squadMember.delete({
      where: { id: target.id },
    });
  } else {
    await prisma.squadMember.update({
      where: { id: target.id },
      data: {
        userId: null,
        claimStatus: "UNCLAIMED",
        isSelfCreatedClaim: false,
        claimCode: generateClaimCode(),
      },
    });
  }

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath("/dashboard");
}

function mapPreferredSlotForFormat(
  sourceSlot: string,
  sourceGroup: PositionGroup,
  targetFormat: MatchFormat
): { preferredSlot: string; preferredGroup: PositionGroup } {
  const group = sourceGroup || derivePositionGroup(sourceSlot);
  if (isSmallSidedFormat(targetFormat)) {
    return { preferredSlot: group, preferredGroup: group };
  }
  const upper = sourceSlot.trim().toUpperCase();
  if (upper === "DEF") return { preferredSlot: "CB", preferredGroup: "DEF" };
  if (upper === "MID") return { preferredSlot: "CM", preferredGroup: "MID" };
  if (upper === "FWD") return { preferredSlot: "ST", preferredGroup: "FWD" };
  if (upper === "GK") return { preferredSlot: "GK", preferredGroup: "GK" };
  if (!upper || upper === "UNASSIGNED") {
    return { preferredSlot: "CM", preferredGroup: "MID" };
  }
  return {
    preferredSlot: sourceSlot.trim(),
    preferredGroup: derivePositionGroup(sourceSlot),
  };
}

export async function pullClubMemberToTeamAction(input: {
  teamId: string;
  teamSlug: string;
  sourceMemberId: string;
}): Promise<{
  error?: string;
  success?: string;
  player?: CreatedSquadMemberPayload;
}> {
  const user = await requireUser();
  const { teamId, teamSlug, sourceMemberId } = input;

  const [access, targetTeam, sourceMember] = await Promise.all([
    getUserTeamAccess(user.id, teamId),
    prisma.team.findUnique({
      where: { id: teamId },
      select: { id: true, clubId: true, format: true },
    }),
    prisma.squadMember.findUnique({
      where: { id: sourceMemberId },
      include: {
        team: { select: { id: true, clubId: true, name: true } },
        user: { select: { name: true, email: true } },
      },
    }),
  ]);

  if (!access?.isManager) {
    return { error: "Only team managers can pull players from sibling teams." };
  }
  if (!targetTeam || !sourceMember || !sourceMember.isActive) {
    return { error: "Player or team not found." };
  }
  if (sourceMember.teamId === targetTeam.id) {
    return { error: "Player is already on this team." };
  }
  if (sourceMember.team.clubId !== targetTeam.clubId) {
    return { error: "Player does not belong to the same club." };
  }

  if (sourceMember.userId) {
    const existingByUser = await prisma.squadMember.findUnique({
      where: {
        teamId_userId: {
          teamId: targetTeam.id,
          userId: sourceMember.userId,
        },
      },
      select: { id: true },
    });
    if (existingByUser) {
      return { error: `${sourceMember.displayName} is already on this squad.` };
    }
  } else {
    const existingByName = await prisma.squadMember.findFirst({
      where: {
        teamId: targetTeam.id,
        isActive: true,
        displayName: { equals: sourceMember.displayName, mode: "insensitive" },
      },
      select: { id: true },
    });
    if (existingByName) {
      return {
        error: `A player named "${sourceMember.displayName}" is already on this squad.`,
      };
    }
  }

  const mapped = mapPreferredSlotForFormat(
    sourceMember.preferredSlot,
    sourceMember.preferredGroup,
    targetTeam.format
  );

  const created = await prisma.squadMember.create({
    data: {
      teamId: targetTeam.id,
      userId: sourceMember.userId,
      displayName: sourceMember.displayName,
      nickname: sourceMember.nickname,
      email: sourceMember.email,
      phone: sourceMember.phone,
      shirtNumber: sourceMember.shirtNumber,
      preferredSlot: mapped.preferredSlot,
      preferredGroup: mapped.preferredGroup,
      memberType: "SQUAD",
      role: "PLAYER",
      claimCode: generateClaimCode(),
      claimStatus: sourceMember.userId ? "APPROVED" : "UNCLAIMED",
      isSelfCreatedClaim: false,
    },
  });

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath("/dashboard");

  return {
    success: `Added ${created.displayName} from ${sourceMember.team.name}.`,
    player: {
      id: created.id,
      userId: created.userId,
      claimStatus: created.claimStatus,
      claimedByName: sourceMember.user?.name ?? null,
      claimedByEmail: sourceMember.user?.email ?? null,
      displayName: created.displayName,
      nickname: created.nickname,
      email: created.email,
      phone: created.phone,
      shirtNumber: created.shirtNumber,
      preferredGroup: created.preferredGroup,
      preferredSlot: created.preferredSlot,
      role: created.role,
      isTreasurer: created.isTreasurer,
      isFineMaster: created.isFineMaster,
      memberType: created.memberType,
      feeExemptionType: created.feeExemptionType,
      seasonSubTierId: created.seasonSubTierId,
      seasonSubTierName: null,
      seasonSubTierAmountPence: null,
      balancePence: 0,
      gkTurnsCount: created.gkTurnsCount,
      lastGkAt: created.lastGkAt ? created.lastGkAt.toISOString() : null,
      gkRotationExcluded: created.gkRotationExcluded,
    },
  };
}

export async function mergeSquadMembersAction(input: {
  teamId: string;
  teamSlug: string;
  sourceMemberId: string;
  targetMemberId: string;
}): Promise<{ error?: string; success?: string }> {
  const user = await requireUser();
  const { teamId, teamSlug, sourceMemberId, targetMemberId } = input;

  if (!sourceMemberId || !targetMemberId || sourceMemberId === targetMemberId) {
    return { error: "Select a different claimed player to merge into." };
  }

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can merge duplicate profiles." };
  }

  const [source, target] = await Promise.all([
    prisma.squadMember.findUnique({ where: { id: sourceMemberId } }),
    prisma.squadMember.findUnique({ where: { id: targetMemberId } }),
  ]);

  if (!source || !target || source.teamId !== teamId || target.teamId !== teamId) {
    return { error: "Both squad profiles must belong to this team." };
  }
  if (source.userId !== null) {
    return { error: "Only unclaimed duplicate profiles can be merged." };
  }
  if (target.userId === null) {
    return { error: "Target profile must be a claimed player account." };
  }

  await prisma.$transaction(async (tx) => {
    // 1. Availability (@@unique([fixtureId, squadMemberId]))
    const [sourceAvails, targetAvails] = await Promise.all([
      tx.availability.findMany({ where: { squadMemberId: source.id } }),
      tx.availability.findMany({
        where: { squadMemberId: target.id },
        select: { fixtureId: true },
      }),
    ]);
    const targetAvailFixtures = new Set(targetAvails.map((a) => a.fixtureId));
    for (const row of sourceAvails) {
      if (targetAvailFixtures.has(row.fixtureId)) {
        await tx.availability.delete({ where: { id: row.id } });
      } else {
        await tx.availability.update({
          where: { id: row.id },
          data: { squadMemberId: target.id },
        });
      }
    }

    // 2. MatchdaySelection (@@unique([fixtureId, squadMemberId]))
    const [sourceSels, targetSels] = await Promise.all([
      tx.matchdaySelection.findMany({ where: { squadMemberId: source.id } }),
      tx.matchdaySelection.findMany({
        where: { squadMemberId: target.id },
        select: { id: true, fixtureId: true, isSelected: true },
      }),
    ]);
    const targetSelByFixture = new Map(targetSels.map((s) => [s.fixtureId, s]));
    for (const row of sourceSels) {
      const existing = targetSelByFixture.get(row.fixtureId);
      if (existing) {
        if (row.isSelected && !existing.isSelected) {
          await tx.matchdaySelection.update({
            where: { id: existing.id },
            data: { isSelected: true },
          });
        }
        await tx.matchdaySelection.delete({ where: { id: row.id } });
      } else {
        await tx.matchdaySelection.update({
          where: { id: row.id },
          data: { squadMemberId: target.id },
        });
      }
    }

    // 3. LineupSlot (@@unique([lineupPeriodId, squadMemberId]))
    const [sourceSlots, targetSlots] = await Promise.all([
      tx.lineupSlot.findMany({ where: { squadMemberId: source.id } }),
      tx.lineupSlot.findMany({
        where: { squadMemberId: target.id },
        select: { lineupPeriodId: true },
      }),
    ]);
    const targetSlotPeriods = new Set(targetSlots.map((s) => s.lineupPeriodId));
    for (const row of sourceSlots) {
      if (targetSlotPeriods.has(row.lineupPeriodId)) {
        await tx.lineupSlot.delete({ where: { id: row.id } });
      } else {
        await tx.lineupSlot.update({
          where: { id: row.id },
          data: { squadMemberId: target.id },
        });
      }
    }

    // 4. AppearanceStat (@@unique([fixtureId, squadMemberId]) + swappedForMemberId)
    const [sourceApps, targetApps] = await Promise.all([
      tx.appearanceStat.findMany({ where: { squadMemberId: source.id } }),
      tx.appearanceStat.findMany({ where: { squadMemberId: target.id } }),
    ]);
    const targetAppByFixture = new Map(targetApps.map((a) => [a.fixtureId, a]));
    for (const row of sourceApps) {
      const existing = targetAppByFixture.get(row.fixtureId);
      if (existing) {
        await tx.appearanceStat.update({
          where: { id: existing.id },
          data: {
            minutesPlayed: Math.max(existing.minutesPlayed, row.minutesPlayed),
            goals: existing.goals + row.goals,
            assists: existing.assists + row.assists,
            cleanSheet: existing.cleanSheet || row.cleanSheet,
            yellowCards: existing.yellowCards + row.yellowCards,
            redCards: existing.redCards + row.redCards,
            sinBins: existing.sinBins + row.sinBins,
            isMotm: existing.isMotm || row.isMotm,
          },
        });
        await tx.appearanceStat.delete({ where: { id: row.id } });
      } else {
        await tx.appearanceStat.update({
          where: { id: row.id },
          data: { squadMemberId: target.id },
        });
      }
    }
    await tx.appearanceStat.updateMany({
      where: { swappedForMemberId: source.id },
      data: { swappedForMemberId: target.id },
    });

    // 5. SeasonStatOffset (@@unique([seasonId, squadMemberId]))
    const [sourceOffsets, targetOffsets] = await Promise.all([
      tx.seasonStatOffset.findMany({ where: { squadMemberId: source.id } }),
      tx.seasonStatOffset.findMany({ where: { squadMemberId: target.id } }),
    ]);
    const targetOffsetBySeason = new Map(
      targetOffsets.map((o) => [o.seasonId, o])
    );
    for (const row of sourceOffsets) {
      const existing = targetOffsetBySeason.get(row.seasonId);
      if (existing) {
        await tx.seasonStatOffset.update({
          where: { id: existing.id },
          data: {
            appearances: existing.appearances + row.appearances,
            goals: existing.goals + row.goals,
            assists: existing.assists + row.assists,
            cleanSheets: existing.cleanSheets + row.cleanSheets,
            motm: existing.motm + row.motm,
            yellowCards: existing.yellowCards + row.yellowCards,
            redCards: existing.redCards + row.redCards,
            sinBins: existing.sinBins + row.sinBins,
            minutes: existing.minutes + row.minutes,
          },
        });
        await tx.seasonStatOffset.delete({ where: { id: row.id } });
      } else {
        await tx.seasonStatOffset.update({
          where: { id: row.id },
          data: { squadMemberId: target.id },
        });
      }
    }

    // 6. MotmVote (candidateMemberId)
    await tx.motmVote.updateMany({
      where: { candidateMemberId: source.id },
      data: { candidateMemberId: target.id },
    });

    // 7. LedgerEntry (fees, fines, payments)
    await tx.ledgerEntry.updateMany({
      where: { squadMemberId: source.id },
      data: { squadMemberId: target.id },
    });

    // 8. Fixture.motmWinnerMemberId
    await tx.fixture.updateMany({
      where: { motmWinnerMemberId: source.id },
      data: { motmWinnerMemberId: target.id },
    });

    // 9. Team.kitBagHolderMemberId
    await tx.team.updateMany({
      where: { id: teamId, kitBagHolderMemberId: source.id },
      data: { kitBagHolderMemberId: target.id },
    });

    // 10. Carry over GK rotation turns and missing shirtNumber/nickname
    const latestGkAt =
      source.lastGkAt && target.lastGkAt
        ? source.lastGkAt > target.lastGkAt
          ? source.lastGkAt
          : target.lastGkAt
        : source.lastGkAt ?? target.lastGkAt;

    await tx.squadMember.update({
      where: { id: target.id },
      data: {
        shirtNumber: target.shirtNumber ?? source.shirtNumber,
        nickname: target.nickname ?? source.nickname,
        gkTurnsCount: target.gkTurnsCount + source.gkTurnsCount,
        lastGkAt: latestGkAt,
      },
    });

    // 11. Delete the duplicate unclaimed member
    await tx.squadMember.delete({ where: { id: source.id } });
  });

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath(`/teams/${teamSlug}/finances`);
  revalidatePath("/dashboard");

  return {
    success: `Merged "${source.displayName}" into "${target.displayName}".`,
  };
}

export async function updateTeamSquadToolsAction(input: {
  teamId: string;
  teamSlug: string;
  enableGkRotation?: boolean;
  enableKitBagTracker?: boolean;
}): Promise<{ error?: string; ok?: boolean }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, input.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can configure squad tools." };
  }

  await prisma.team.update({
    where: { id: input.teamId },
    data: {
      ...(typeof input.enableGkRotation === "boolean"
        ? { enableGkRotation: input.enableGkRotation }
        : {}),
      ...(typeof input.enableKitBagTracker === "boolean"
        ? { enableKitBagTracker: input.enableKitBagTracker }
        : {}),
    },
  });

  revalidatePath(`/teams/${input.teamSlug}/squad`);
  return { ok: true };
}

export async function logGkTurnAction(input: {
  teamId: string;
  teamSlug: string;
  memberId: string;
  delta?: number;
}): Promise<{
  error?: string;
  gkTurnsCount?: number;
  lastGkAt?: string | null;
}> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, input.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can update GK rotation." };
  }

  const member = await prisma.squadMember.findFirst({
    where: { id: input.memberId, teamId: input.teamId },
    select: { id: true, gkTurnsCount: true, lastGkAt: true },
  });
  if (!member) {
    return { error: "Squad member not found." };
  }

  const delta = input.delta ?? 1;
  const nextCount =
    delta === 0 ? 0 : Math.max(0, member.gkTurnsCount + delta);
  const nextLastGkAt =
    delta > 0 ? new Date() : nextCount === 0 ? null : member.lastGkAt;

  const updated = await prisma.squadMember.update({
    where: { id: member.id },
    data: {
      gkTurnsCount: nextCount,
      lastGkAt: nextLastGkAt,
    },
    select: { gkTurnsCount: true, lastGkAt: true },
  });

  revalidatePath(`/teams/${input.teamSlug}/squad`);
  return {
    gkTurnsCount: updated.gkTurnsCount,
    lastGkAt: updated.lastGkAt ? updated.lastGkAt.toISOString() : null,
  };
}

export async function toggleGkRotationExcludedAction(input: {
  teamId: string;
  teamSlug: string;
  memberId: string;
  excluded: boolean;
}): Promise<{ error?: string; gkRotationExcluded?: boolean }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, input.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can update GK rotation." };
  }

  const member = await verifyMemberBelongsToTeam(input.memberId, input.teamId);
  if (!member) {
    return { error: "Squad member not found." };
  }

  const updated = await prisma.squadMember.update({
    where: { id: member.id },
    data: { gkRotationExcluded: input.excluded },
    select: { gkRotationExcluded: true },
  });

  revalidatePath(`/teams/${input.teamSlug}/squad`);
  return { gkRotationExcluded: updated.gkRotationExcluded };
}

export async function assignKitBagHolderAction(input: {
  teamId: string;
  teamSlug: string;
  memberId: string | null;
}): Promise<{
  error?: string;
  kitBagHolderMemberId?: string | null;
  kitBagUpdatedAt?: string | null;
}> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, input.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can update the kit bag holder." };
  }

  if (input.memberId) {
    const member = await verifyMemberBelongsToTeam(
      input.memberId,
      input.teamId
    );
    if (!member) {
      return { error: "Squad member not found." };
    }
  }

  const updated = await prisma.team.update({
    where: { id: input.teamId },
    data: {
      kitBagHolderMemberId: input.memberId,
      kitBagUpdatedAt: input.memberId ? new Date() : null,
    },
    select: { kitBagHolderMemberId: true, kitBagUpdatedAt: true },
  });

  revalidatePath(`/teams/${input.teamSlug}/squad`);
  return {
    kitBagHolderMemberId: updated.kitBagHolderMemberId,
    kitBagUpdatedAt: updated.kitBagUpdatedAt
      ? updated.kitBagUpdatedAt.toISOString()
      : null,
  };
}
