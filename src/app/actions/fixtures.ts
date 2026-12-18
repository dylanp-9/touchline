"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  filterMemberIdsBelongingToTeam,
  getUserTeamAccess,
  verifyCompetitionBelongsToTeam,
  verifyFixtureBelongsToTeam,
  verifyMemberBelongsToTeam,
} from "@/lib/permissions";
import { MATCH_FORMATS, derivePositionGroup } from "@/lib/formats";
import { parsePoundsToPence } from "@/lib/money";
import { generateClaimCode } from "@/lib/tokens";
import type {
  CompetitionType,
  FixtureVenueType,
  MatchFeeMode,
  RsvpStatus,
} from "@prisma/client";

export async function createFixtureAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can schedule fixtures." };
  }

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    include: {
      seasons: { where: { isActive: true }, take: 1 },
    },
  });
  if (!team) {
    return { error: "Team not found." };
  }

  let activeSeason = team.seasons[0] ?? null;
  if (!activeSeason) {
    activeSeason = await prisma.season.create({
      data: {
        teamId: team.id,
        name: "2026/27 Season",
        isActive: true,
        startDate: new Date(),
      },
    });
  }

  const competitionMode = String(
    formData.get("competitionMode") ?? "existing"
  );
  let competitionId = String(formData.get("competitionId") ?? "").trim();

  if (competitionMode === "new" || !competitionId) {
    const newCompName =
      String(formData.get("newCompetitionName") ?? "").trim() ||
      "League Division";
    const newCompType = (String(
      formData.get("newCompetitionType") ?? "LEAGUE"
    ) || "LEAGUE") as CompetitionType;

    const createdComp = await prisma.competition.create({
      data: {
        seasonId: activeSeason.id,
        name: newCompName,
        type: newCompType,
        externalTeamAlias: team.name,
      },
    });
    competitionId = createdComp.id;
  } else {
    const validComp = await verifyCompetitionBelongsToTeam(
      competitionId,
      teamId
    );
    if (!validComp) {
      return { error: "Invalid competition selected for this team." };
    }
  }

  const opponent = String(formData.get("opponent") ?? "").trim();
  if (!opponent) {
    return { error: "Opponent name is required." };
  }

  const venueType = (String(formData.get("venueType") ?? "HOME") ||
    "HOME") as FixtureVenueType;
  const venueName =
    String(formData.get("venueName") ?? "").trim() ||
    (venueType === "HOME" ? team.homeVenue : null);

  const kickoffDate = String(formData.get("kickoffDate") ?? "").trim();
  const kickoffTime = String(formData.get("kickoffTime") ?? "10:30").trim();
  if (!kickoffDate) {
    return { error: "Please choose a kickoff date." };
  }

  const kickoffAt = new Date(`${kickoffDate}T${kickoffTime || "10:30"}:00`);
  if (Number.isNaN(kickoffAt.getTime())) {
    return { error: "Invalid kickoff date or time." };
  }

  const cutoffDate = String(formData.get("rsvpCutoffDate") ?? "").trim();
  const cutoffTime = String(formData.get("rsvpCutoffTime") ?? "20:00").trim();
  const cutoffTouched = String(formData.get("rsvpCutoffCleared") ?? "") === "1";
  let rsvpCutoffAt: Date | null = null;
  if (cutoffDate) {
    rsvpCutoffAt = new Date(`${cutoffDate}T${cutoffTime || "20:00"}:00`);
  } else if (!cutoffTouched && team.defaultRsvpCutoffHours && team.defaultRsvpCutoffHours > 0) {
    rsvpCutoffAt = new Date(
      kickoffAt.getTime() - team.defaultRsvpCutoffHours * 60 * 60 * 1000
    );
  }

  const durationMins =
    parseInt(String(formData.get("durationMins") ?? ""), 10) ||
    team.defaultDurationMins;

  const feeOverrideRaw = String(
    formData.get("matchFeeModeOverride") ?? ""
  ).trim();
  const matchFeeModeOverride = feeOverrideRaw
    ? (feeOverrideRaw as MatchFeeMode)
    : null;

  const pitchOverrideRaw = String(
    formData.get("pitchCostOverridePounds") ?? ""
  ).trim();
  let pitchCostOverridePence: number | null = null;
  if (pitchOverrideRaw) {
    try {
      pitchCostOverridePence = Math.max(0, parsePoundsToPence(pitchOverrideRaw));
    } catch (err) {
      return {
        error:
          err instanceof Error ? err.message : "Invalid pitch cost amount.",
      };
    }
  }

  const notes = String(formData.get("notes") ?? "").trim() || null;
  const formatDef = MATCH_FORMATS[team.format];

  const createdFixture = await prisma.fixture.create({
    data: {
      competitionId,
      opponent,
      venueType,
      venueName,
      kickoffAt,
      rsvpCutoffAt:
        rsvpCutoffAt && !Number.isNaN(rsvpCutoffAt.getTime())
          ? rsvpCutoffAt
          : null,
      durationMins,
      matchFeeModeOverride,
      pitchCostOverridePence,
      notes,
      lineupPeriods: {
        create: {
          label: `Starting ${formatDef.playersOnPitch}`,
          periodOrder: 0,
          formationCode: formatDef.defaultFormation,
        },
      },
    },
  });

  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/fixtures`);
  redirect(`/teams/${teamSlug}/fixtures/${createdFixture.id}`);
}

export async function deleteFixtureAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const fixtureId = String(formData.get("fixtureId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    throw new Error("Only managers can delete fixtures.");
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    throw new Error("Fixture not found on this team.");
  }

  await prisma.$transaction([
    prisma.ledgerEntry.updateMany({
      where: {
        teamId,
        fixtureId,
        category: "MATCH_FEE",
        status: "POSTED",
      },
      data: {
        status: "VOIDED",
        voidReason: "Match result deleted by manager",
      },
    }),
    prisma.fixture.delete({
      where: { id: fixtureId },
    }),
  ]);

  revalidatePath("/dashboard");
  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath(`/teams/${teamSlug}/stats`);
  revalidatePath(`/teams/${teamSlug}/finances`);
  redirect(`/teams/${teamSlug}/fixtures`);
}

export async function deleteMatchResultAction(
  teamId: string,
  teamSlug: string,
  fixtureId: string
): Promise<{ success?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can delete match results." };
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    return { error: "Match result not found on this team." };
  }

  await prisma.$transaction([
    prisma.ledgerEntry.updateMany({
      where: {
        teamId,
        fixtureId,
        category: "MATCH_FEE",
        status: "POSTED",
      },
      data: {
        status: "VOIDED",
        voidReason: "Match result deleted by manager",
      },
    }),
    prisma.fixture.delete({
      where: { id: fixtureId },
    }),
  ]);

  revalidatePath("/dashboard");
  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath(`/teams/${teamSlug}/stats`);
  revalidatePath(`/teams/${teamSlug}/finances`);

  return { success: "Match result deleted." };
}

export async function submitRsvpAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const fixtureId = String(formData.get("fixtureId") ?? "");
  const squadMemberId = String(formData.get("squadMemberId") ?? "");
  const status = String(formData.get("status") ?? "AVAILABLE") as RsvpStatus;
  const noteRaw = formData.get("note");
  const note =
    noteRaw !== null ? String(noteRaw).trim() || null : undefined;

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access || access.isPendingApproval) {
    throw new Error("Your squad profile claim is awaiting manager approval.");
  }

  // Players can only update their own RSVP; managers can update anyone's RSVP
  if (!access.isManager && access.memberId !== squadMemberId) {
    throw new Error("You can only set availability for your own profile.");
  }

  const [fixture, member] = await Promise.all([
    verifyFixtureBelongsToTeam(fixtureId, teamId),
    verifyMemberBelongsToTeam(squadMemberId, teamId),
  ]);
  if (!fixture || !member) {
    throw new Error("Invalid fixture or squad member for this team.");
  }

  await prisma.availability.upsert({
    where: {
      fixtureId_squadMemberId: {
        fixtureId,
        squadMemberId,
      },
    },
    update: {
      status,
      ...(note !== undefined ? { note } : {}),
    },
    create: {
      fixtureId,
      squadMemberId,
      status,
      note: note ?? null,
    },
  });

  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);
}

export async function quickAddMatchdayRingerAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const fixtureId = String(formData.get("fixtureId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    throw new Error("Only managers can add matchday ringers.");
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    throw new Error("Fixture not found on this team.");
  }

  const displayName = String(formData.get("displayName") ?? "").trim();
  if (!displayName) return;

  const preferredSlot =
    String(formData.get("preferredSlot") ?? "CM").trim() || "CM";
  const rawShirt = String(formData.get("shirtNumber") ?? "").trim();
  const shirtNumber = rawShirt ? parseInt(rawShirt, 10) : null;

  const ringer = await prisma.squadMember.create({
    data: {
      teamId,
      displayName,
      shirtNumber: Number.isNaN(shirtNumber ?? NaN) ? null : shirtNumber,
      preferredSlot,
      preferredGroup: derivePositionGroup(preferredSlot),
      memberType: "GUEST",
      feeExemptionType: "GUEST_RATE",
      role: "PLAYER",
      claimStatus: "UNCLAIMED",
      claimCode: generateClaimCode(),
    },
  });

  await prisma.availability.create({
    data: {
      fixtureId,
      squadMemberId: ringer.id,
      status: "AVAILABLE",
      note: "Added as matchday ringer",
    },
  });

  await prisma.matchdaySelection.create({
    data: {
      fixtureId,
      squadMemberId: ringer.id,
      isSelected: true,
    },
  });

  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);
}

export async function confirmMatchdaySelectionAction(
  teamId: string,
  teamSlug: string,
  fixtureId: string,
  selectedMemberIds: string[]
) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only managers can confirm the matchday squad." };
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  const validMemberSet = await filterMemberIdsBelongingToTeam(
    selectedMemberIds,
    teamId
  );
  const safeSelectedIds = Array.from(validMemberSet);

  await prisma.$transaction([
    prisma.matchdaySelection.deleteMany({
      where: { fixtureId },
    }),
    ...(safeSelectedIds.length > 0
      ? [
          prisma.matchdaySelection.createMany({
            data: safeSelectedIds.map((squadMemberId) => ({
              fixtureId,
              squadMemberId,
              isSelected: true,
            })),
          }),
        ]
      : []),
    ...(fixture.status === "SCHEDULED"
      ? [
          prisma.fixture.update({
            where: { id: fixtureId },
            data: { status: "SQUAD_SELECTED" },
          }),
        ]
      : []),
  ]);

  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);

  return {
    success: `Matchday squad confirmed (${safeSelectedIds.length} players selected).`,
  };
}

export async function ensureTeamCalendarTokenAction(
  teamId: string,
  teamSlug: string
): Promise<{ calendarToken?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access || access.isPendingApproval) {
    return { error: "Only approved squad members can access the team calendar." };
  }

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: { id: true, calendarToken: true },
  });
  if (!team) {
    return { error: "Team not found." };
  }

  if (team.calendarToken) {
    return { calendarToken: team.calendarToken };
  }

  const token = crypto.randomBytes(16).toString("hex");
  await prisma.team.update({
    where: { id: teamId },
    data: { calendarToken: token },
  });

  revalidatePath(`/teams/${teamSlug}/fixtures`);
  return { calendarToken: token };
}
