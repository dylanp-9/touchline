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
import { derivePositionGroup } from "@/lib/formats";
import { normalizeNickname } from "@/lib/names";
import { generateClaimCode, generateInviteToken } from "@/lib/tokens";
import type {
  FeeExemptionType,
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
