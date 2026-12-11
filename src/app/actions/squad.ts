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
import { generateClaimCode, generateInviteToken } from "@/lib/tokens";
import type {
  FeeExemptionType,
  MemberType,
  SquadRole,
} from "@prisma/client";

export async function addSquadMemberAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can add squad players or ringers." };
  }

  const displayName = String(formData.get("displayName") ?? "").trim();
  if (!displayName) {
    return { error: "Player name is required." };
  }

  const rawShirt = String(formData.get("shirtNumber") ?? "").trim();
  const shirtNumber = rawShirt ? parseInt(rawShirt, 10) : null;
  const preferredSlot =
    String(formData.get("preferredSlot") ?? "CM").trim() || "CM";
  const preferredGroup = derivePositionGroup(preferredSlot);
  const memberType = (String(formData.get("memberType") ?? "SQUAD") ||
    "SQUAD") as MemberType;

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

  const rawSubTierId =
    memberType === "SQUAD"
      ? String(formData.get("seasonSubTierId") ?? "").trim() || null
      : null;
  let seasonSubTierId: string | null = null;
  let verifiedSubTier: Awaited<ReturnType<typeof verifySubTierBelongsToTeam>> =
    null;
  if (rawSubTierId) {
    verifiedSubTier = await verifySubTierBelongsToTeam(rawSubTierId, teamId);
    if (!verifiedSubTier) {
      return { error: "Selected signing-on tier does not belong to this team." };
    }
    seasonSubTierId = verifiedSubTier.id;
  }
  const postSeasonSubNow =
    memberType === "SQUAD" && formData.get("postSeasonSubNow") === "on";

  const emailRaw = String(formData.get("email") ?? "").trim();
  const email = emailRaw ? normalizeEmail(emailRaw) : null;
  const phone = String(formData.get("phone") ?? "").trim() || null;

  const created = await prisma.squadMember.create({
    data: {
      teamId,
      displayName,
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
    },
  });

  if (postSeasonSubNow && verifiedSubTier && verifiedSubTier.amountPence > 0) {
    await prisma.ledgerEntry.create({
      data: {
        teamId,
        squadMemberId: created.id,
        seasonId: verifiedSubTier.seasonId,
        kind: "CHARGE",
        category: "SEASON_SUB",
        status: "POSTED",
        amountPence: verifiedSubTier.amountPence,
        title: `Signing-On Sub (${verifiedSubTier.name})`,
      },
    });
  }

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath("/dashboard");

  return {
    success:
      memberType === "GUEST"
        ? `Added guest ringer "${displayName}".`
        : `Added "${displayName}" to squad roster.`,
  };
}

export async function updateSquadMemberAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const memberId = String(formData.get("memberId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access || (!access.isManager && !access.isTreasurer)) {
    throw new Error("Insufficient permissions to update squad member.");
  }

  const existing = await prisma.squadMember.findUnique({
    where: { id: memberId },
  });
  if (!existing || existing.teamId !== teamId) {
    throw new Error("Squad member not found.");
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

  // If user is Treasurer only (not Manager), allow updating financial settings only
  if (!access.isManager) {
    await prisma.squadMember.update({
      where: { id: memberId },
      data: {
        feeExemptionType,
        seasonSubTierId,
      },
    });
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
  }

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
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

  const team = await prisma.team.findUnique({
    where: { inviteToken },
    include: {
      club: true,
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
          email,
          phone,
          passwordHash,
        },
      });
      activeUser = {
        id: createdUser.id,
        email: createdUser.email,
        name: createdUser.name,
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
    redirect(`/teams/${team.slug}?alreadyClaimed=1`);
  }

  if (selectedMemberId === "__NEW__") {
    await prisma.squadMember.create({
      data: {
        teamId: team.id,
        userId: activeUser.id,
        displayName: activeUser.name,
        email: activeUser.email,
        phone: activeUser.phone,
        preferredSlot: newPreferredSlot,
        preferredGroup: derivePositionGroup(newPreferredSlot),
        role: "PLAYER",
        memberType: "SQUAD",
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

  redirect(`/teams/${team.slug}?claimed=1`);
}
