"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  clearSessionCookie,
  createSessionCookie,
  hashPassword,
  normalizeEmail,
  requireUser,
  sanitizeRedirectPath,
  verifyPassword,
} from "@/lib/auth";
import {
  generateClaimCode,
  generateInviteToken,
  uniqueSlug,
} from "@/lib/tokens";
import { MATCH_FORMATS, derivePositionGroup } from "@/lib/formats";
import { parsePoundsToPence } from "@/lib/money";
import { normalizeNickname } from "@/lib/names";
import { getUserTeamAccess, validateBadgeDataUrl } from "@/lib/permissions";
import type { KitPattern, MatchFeeMode, MatchFormat } from "@prisma/client";

export async function loginAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const rawEmail = String(formData.get("email") ?? "");
  const password = String(formData.get("password") ?? "");
  const nextPath = String(formData.get("next") ?? "/dashboard");

  if (!rawEmail || !password) {
    return { error: "Please enter both your email and password." };
  }

  const email = normalizeEmail(rawEmail);
  const user = await prisma.user.findUnique({
    where: { email },
  });

  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    return { error: "Invalid email or password." };
  }

  await createSessionCookie(user.id);
  redirect(sanitizeRedirectPath(nextPath));
}

export async function registerAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const name = String(formData.get("name") ?? "").trim();
  const nickname = normalizeNickname(formData.get("nickname"));
  const rawEmail = String(formData.get("email") ?? "");
  const phone = String(formData.get("phone") ?? "").trim() || null;
  const password = String(formData.get("password") ?? "");
  const nextPath = String(formData.get("next") ?? "/dashboard");

  if (!name || !rawEmail || !password) {
    return { error: "Name, email, and password are required." };
  }
  if (password.length < 6) {
    return { error: "Password must be at least 6 characters." };
  }

  const email = normalizeEmail(rawEmail);
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    return { error: "An account with this email already exists. Try signing in." };
  }

  const passwordHash = await hashPassword(password);
  const user = await prisma.user.create({
    data: {
      name,
      nickname,
      email,
      phone,
      passwordHash,
    },
  });

  await createSessionCookie(user.id);
  redirect(sanitizeRedirectPath(nextPath));
}

export async function logoutAction() {
  await clearSessionCookie();
  redirect("/login");
}

export async function createClubAndTeamAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const user = await requireUser("/teams/new");

  const existingClubId = String(formData.get("existingClubId") ?? "").trim();
  const clubName = String(formData.get("clubName") ?? "").trim();
  const clubShortName = String(formData.get("clubShortName") ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 5);
  const teamName = String(formData.get("teamName") ?? "").trim();
  const format = String(
    formData.get("format") ?? "ELEVEN_A_SIDE"
  ) as MatchFormat;
  const primaryKitHex = String(formData.get("primaryKitHex") ?? "#059669");
  const secondaryKitHex = String(formData.get("secondaryKitHex") ?? "#ffffff");
  const kitPattern = (String(formData.get("kitPattern") ?? "SOLID") ||
    "SOLID") as KitPattern;
  const badgeCheck = validateBadgeDataUrl(
    String(formData.get("badgeDataUrl") ?? "")
  );
  if (!badgeCheck.ok) {
    return { error: badgeCheck.error };
  }
  const badgeDataUrl = badgeCheck.value;
  const homeVenue = String(formData.get("homeVenue") ?? "").trim() || null;
  const seasonName =
    String(formData.get("seasonName") ?? "2026/27 Season").trim() ||
    "2026/27 Season";
  const competitionName =
    String(formData.get("competitionName") ?? "League Division").trim() ||
    "League Division";

  const matchFeeMode = String(
    formData.get("matchFeeMode") ?? "FLAT_MATCH_FEE"
  ) as MatchFeeMode;
  const addSelfAsPlayingManager =
    formData.get("addSelfAsPlayingManager") === "on";
  const managerPreferredSlot =
    String(formData.get("managerPreferredSlot") ?? "CM").trim() || "CM";

  if (!teamName) {
    return { error: "Please enter a team name." };
  }
  if (!existingClubId && !clubName) {
    return { error: "Please enter a club name or pick an existing club." };
  }
  if (!(format in MATCH_FORMATS)) {
    return { error: "Invalid match format selected." };
  }

  let starterFeePence = 500;
  let subPlayedFeePence = 500;
  let defaultPitchCostPence = 6800;
  let defaultSigningOnPence = format === "ELEVEN_A_SIDE" ? 5000 : 0;
  let noShowFinePence = 1000; // £10.00 default, editable upfront

  try {
    starterFeePence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("starterFeePounds") ?? "5.00"))
    );
    subPlayedFeePence =
      matchFeeMode === "FLAT_MATCH_FEE"
        ? starterFeePence
        : Math.max(
            0,
            parsePoundsToPence(
              String(formData.get("subPlayedFeePounds") ?? "3.00")
            )
          );
    defaultPitchCostPence = Math.max(
      0,
      parsePoundsToPence(
        String(formData.get("defaultPitchCostPounds") ?? "68.00")
      )
    );
    const rawSigningOn = String(formData.get("defaultSigningOnPounds") ?? "").trim();
    if (rawSigningOn) {
      defaultSigningOnPence = Math.max(0, parsePoundsToPence(rawSigningOn));
    }
    const rawNoShow = String(formData.get("noShowFinePounds") ?? "").trim();
    if (rawNoShow !== "") {
      noShowFinePence = Math.max(0, parsePoundsToPence(rawNoShow));
    }
  } catch (err) {
    return {
      error:
        err instanceof Error ? err.message : "Invalid monetary fee entered.",
    };
  }

  const formatDef = MATCH_FORMATS[format];
  let targetClubId = existingClubId;

  if (targetClubId) {
    // Verify the current user owns or is an admin of this club
    const club = await prisma.club.findUnique({
      where: { id: targetClubId },
      include: {
        memberships: { where: { userId: user.id } },
      },
    });
    const allowed =
      club &&
      (club.ownerId === user.id || club.memberships.some((m) => m.isAdmin));
    if (!allowed) {
      return { error: "You do not have permission to create a team in this club." };
    }
  } else {
    const newClub = await prisma.club.create({
      data: {
        name: clubName,
        slug: uniqueSlug(clubName),
        shortName: clubShortName || clubName.slice(0, 3).toUpperCase(),
        badgeDataUrl,
        primaryHex: primaryKitHex,
        secondaryHex: secondaryKitHex,
        ownerId: user.id,
        memberships: {
          create: {
            userId: user.id,
            isAdmin: true,
          },
        },
      },
    });
    targetClubId = newClub.id;
  }

  const teamSlug = uniqueSlug(teamName);

  const createdTeam = await prisma.team.create({
    data: {
      clubId: targetClubId,
      name: teamName,
      slug: teamSlug,
      format,
      defaultDurationMins: formatDef.defaultDurationMins,
      badgeDataUrl,
      kitPattern,
      primaryKitHex,
      secondaryKitHex,
      homeVenue,
      inviteToken: generateInviteToken("join"),
      matchFeeMode,
      starterFeePence,
      subPlayedFeePence,
      unusedSubFeePence: 0,
      concessionFeePence: subPlayedFeePence,
      guestFeePence: starterFeePence + 100,
      defaultPitchCostPence,
      pitchSplitRoundUpPence: 50,
      fineTariffs: {
        create: [
          ...(noShowFinePence > 0
            ? [
                {
                  title: "Matchday No-Show",
                  description: "Late dropout or failure to show after confirming",
                  amountPence: noShowFinePence,
                  isNoShowDefault: true,
                  sortOrder: 1,
                },
              ]
            : []),
          {
            title: "Late to Meet",
            description: "Arriving after stated meet time",
            amountPence: 500,
            sortOrder: 2,
          },
          {
            title: "Sin-Bin / Dissent",
            description: "10-minute sin-bin for dissent",
            amountPence: 1000,
            sortOrder: 3,
          },
          {
            title: "Yellow Card",
            description: "Match caution",
            amountPence: 500,
            sortOrder: 4,
          },
        ],
      },
    },
  });

  const season = await prisma.season.create({
    data: {
      teamId: createdTeam.id,
      name: seasonName,
      isActive: true,
      startDate: new Date(),
      competitions: {
        create: {
          name: competitionName,
          type: "LEAGUE",
          externalTeamAlias: teamName,
        },
      },
    },
  });

  const fullSubTier = await prisma.seasonSubTier.create({
    data: {
      seasonId: season.id,
      name: "Standard Signing-On",
      description: "Editable season registration sub",
      amountPence: defaultSigningOnPence,
    },
  });

  await prisma.seasonSubTier.createMany({
    data: [
      {
        seasonId: season.id,
        name: "Reduced / Student",
        description: "Editable reduced signing-on rate",
        amountPence: Math.trunc(defaultSigningOnPence / 2),
      },
      {
        seasonId: season.id,
        name: "Pay-As-You-Play / £0 Sub",
        description: "No upfront signing-on fee",
        amountPence: 0,
      },
    ],
  });

  // Always add creator as Manager on the squad roster so they have full team access
  await prisma.squadMember.create({
    data: {
      teamId: createdTeam.id,
      userId: user.id,
      displayName: user.name,
      nickname: user.nickname,
      email: user.email,
      phone: user.phone,
      preferredSlot: managerPreferredSlot,
      preferredGroup: derivePositionGroup(managerPreferredSlot),
      role: "MANAGER",
      isTreasurer: true,
      isFineMaster: true,
      memberType: "SQUAD",
      seasonSubTierId: addSelfAsPlayingManager ? fullSubTier.id : null,
      claimCode: generateClaimCode(),
    },
  });

  revalidatePath("/dashboard");
  redirect(`/teams/${createdTeam.slug}/squad`);
}


export async function updateTeamBrandingAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can edit branding and kit settings." };
  }

  const name = String(formData.get("teamName") ?? "").trim();
  if (!name) {
    return { error: "Team name cannot be empty." };
  }

  const format = String(
    formData.get("format") ?? "ELEVEN_A_SIDE"
  ) as MatchFormat;
  const homeVenue = String(formData.get("homeVenue") ?? "").trim() || null;
  const primaryKitHex = String(formData.get("primaryKitHex") ?? "#059669");
  const secondaryKitHex = String(formData.get("secondaryKitHex") ?? "#ffffff");
  const kitPattern = (String(formData.get("kitPattern") ?? "SOLID") ||
    "SOLID") as KitPattern;
  const badgeCheck = validateBadgeDataUrl(
    String(formData.get("badgeDataUrl") ?? "")
  );
  if (!badgeCheck.ok) {
    return { error: badgeCheck.error };
  }
  const badgeDataUrl = badgeCheck.value;
  const matchFeeMode = String(
    formData.get("matchFeeMode") ?? "FLAT_MATCH_FEE"
  ) as MatchFeeMode;

  const rawCutoff = String(formData.get("defaultRsvpCutoffHours") ?? "").trim();
  const ALLOWED_CUTOFFS = new Set([12, 24, 48, 72]);
  let defaultRsvpCutoffHours: number | null = null;
  if (rawCutoff !== "" && rawCutoff !== "none") {
    const parsedCutoff = Number.parseInt(rawCutoff, 10);
    if (!ALLOWED_CUTOFFS.has(parsedCutoff)) {
      return { error: "Invalid RSVP cutoff window selected." };
    }
    defaultRsvpCutoffHours = parsedCutoff;
  }

  let starterFeePence = 500;
  let subPlayedFeePence = 500;
  let defaultPitchCostPence = 6800;
  let defaultSigningOnPence = format === "ELEVEN_A_SIDE" ? 5000 : 0;
  let noShowFinePence = 1000; // £10.00 default, editable upfront

  try {
    starterFeePence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("starterFeePounds") ?? "5.00"))
    );
    subPlayedFeePence =
      matchFeeMode === "FLAT_MATCH_FEE"
        ? starterFeePence
        : Math.max(
            0,
            parsePoundsToPence(
              String(formData.get("subPlayedFeePounds") ?? "3.00")
            )
          );
    defaultPitchCostPence = Math.max(
      0,
      parsePoundsToPence(
        String(formData.get("defaultPitchCostPounds") ?? "68.00")
      )
    );
    const rawSigningOn = String(formData.get("defaultSigningOnPounds") ?? "").trim();
    if (rawSigningOn) {
      defaultSigningOnPence = Math.max(0, parsePoundsToPence(rawSigningOn));
    }
    const rawNoShow = String(formData.get("noShowFinePounds") ?? "").trim();
    if (rawNoShow !== "") {
      noShowFinePence = Math.max(0, parsePoundsToPence(rawNoShow));
    }
  } catch (err) {
    return {
      error:
        err instanceof Error ? err.message : "Invalid monetary amount entered.",
    };
  }

  const formatDef = MATCH_FORMATS[format];

  await prisma.team.update({
    where: { id: teamId },
    data: {
      name,
      format,
      defaultDurationMins: formatDef.defaultDurationMins,
      homeVenue,
      badgeDataUrl,
      kitPattern,
      primaryKitHex,
      secondaryKitHex,
      matchFeeMode,
      starterFeePence,
      subPlayedFeePence,
      defaultPitchCostPence,
      defaultRsvpCutoffHours,
    },
  });

  // Update or create the team's Default Matchday No-Show Fine tariff (integer pence)
  const existingNoShow = await prisma.fineTariff.findFirst({
    where: { teamId, isNoShowDefault: true },
  });
  if (noShowFinePence > 0) {
    if (existingNoShow) {
      await prisma.fineTariff.update({
        where: { id: existingNoShow.id },
        data: { amountPence: noShowFinePence },
      });
    } else {
      await prisma.fineTariff.create({
        data: {
          teamId,
          title: "Matchday No-Show",
          description: "Late dropout or failure to show after confirming",
          amountPence: noShowFinePence,
          isNoShowDefault: true,
          sortOrder: 1,
        },
      });
    }
  } else if (existingNoShow) {
    await prisma.fineTariff.delete({ where: { id: existingNoShow.id } });
  }

  revalidatePath("/dashboard");
  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath(`/teams/${teamSlug}/finances`);
  revalidatePath(`/teams/${teamSlug}/settings`);

  return {
    success: "Team badge, kit colours, and settings updated!",
  };
}

export async function deleteTeamAction(
  _prevState: { error?: string } | null,
  formData: FormData
): Promise<{ error?: string }> {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "").trim();
  const confirmTeamName = String(formData.get("confirmTeamName") ?? "").trim();

  if (!teamId) {
    return { error: "Missing team identifier." };
  }

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: {
      id: true,
      name: true,
      club: {
        select: {
          ownerId: true,
        },
      },
    },
  });

  if (!team) {
    return { error: "Team not found." };
  }

  if (team.club.ownerId !== user.id) {
    return { error: "Only the club owner can permanently delete a team." };
  }

  if (confirmTeamName !== team.name) {
    return {
      error: `Please type "${team.name}" exactly to confirm team deletion.`,
    };
  }

  await prisma.team.delete({
    where: { id: team.id },
  });

  revalidatePath("/dashboard");
  redirect("/dashboard");
}
