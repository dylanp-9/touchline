"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  filterMemberIdsBelongingToTeam,
  getUserTeamAccess,
  verifyFixtureBelongsToTeam,
} from "@/lib/permissions";
import { derivePositionGroup } from "@/lib/formats";
import type { LineupVisibility } from "@prisma/client";

export interface SaveLineupSlotInput {
  squadMemberId: string;
  isBench: boolean;
  benchOrder: number | null;
  slotCode: string;
  pitchXPermille: number;
  pitchYPermille: number;
  shirtNumber: number | null;
  isCaptain: boolean;
  isGoalkeeper: boolean;
  isPenaltyTaker: boolean;
  isLeftCorner: boolean;
  isRightCorner: boolean;
  isFreeKickTaker: boolean;
  tacticalNote: string | null;
}

export async function saveLineupPeriodAction(payload: {
  teamId: string;
  teamSlug: string;
  fixtureId: string;
  periodId: string;
  label: string;
  formationCode: string;
  rotationNotes: string | null;
  slots: SaveLineupSlotInput[];
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can edit lineups." };
  }

  const fixture = await verifyFixtureBelongsToTeam(
    payload.fixtureId,
    payload.teamId
  );
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  const period = await prisma.lineupPeriod.findUnique({
    where: { id: payload.periodId },
    select: { fixtureId: true },
  });
  if (!period || period.fixtureId !== payload.fixtureId) {
    return { error: "Lineup period not found." };
  }

  const validMemberIds = await filterMemberIdsBelongingToTeam(
    payload.slots.map((s) => s.squadMemberId),
    payload.teamId
  );
  const seenMembers = new Set<string>();
  const verifiedSlots = payload.slots.filter((s) => {
    if (!validMemberIds.has(s.squadMemberId) || seenMembers.has(s.squadMemberId)) {
      return false;
    }
    seenMembers.add(s.squadMemberId);
    return true;
  });

  // Enforce integer permille coordinates (0..1000) — zero floats
  const sanitizedSlots = verifiedSlots.map((s, idx) => ({
    lineupPeriodId: payload.periodId,
    squadMemberId: s.squadMemberId,
    isBench: Boolean(s.isBench),
    benchOrder: s.isBench ? s.benchOrder ?? idx : null,
    slotCode: s.slotCode.trim() || "CM",
    positionGroup: derivePositionGroup(s.slotCode || "CM"),
    pitchXPermille: Math.max(
      40,
      Math.min(960, Math.round(Number(s.pitchXPermille) || 500))
    ),
    pitchYPermille: Math.max(
      60,
      Math.min(940, Math.round(Number(s.pitchYPermille) || 500))
    ),
    shirtNumber:
      s.shirtNumber !== null && !Number.isNaN(Number(s.shirtNumber))
        ? Math.trunc(Number(s.shirtNumber))
        : null,
    isCaptain: Boolean(s.isCaptain),
    isGoalkeeper: Boolean(s.isGoalkeeper),
    isPenaltyTaker: Boolean(s.isPenaltyTaker),
    isLeftCorner: Boolean(s.isLeftCorner),
    isRightCorner: Boolean(s.isRightCorner),
    isFreeKickTaker: Boolean(s.isFreeKickTaker),
    tacticalNote: s.tacticalNote?.trim() || null,
  }));

  await prisma.$transaction([
    prisma.lineupPeriod.update({
      where: { id: payload.periodId },
      data: {
        label: payload.label.trim() || "Starting Lineup",
        formationCode: payload.formationCode.trim() || "4-3-3",
        rotationNotes: payload.rotationNotes?.trim() || null,
      },
    }),
    prisma.lineupSlot.deleteMany({
      where: { lineupPeriodId: payload.periodId },
    }),
    ...(sanitizedSlots.length > 0
      ? [
          prisma.lineupSlot.createMany({
            data: sanitizedSlots,
          }),
        ]
      : []),
  ]);

  revalidatePath(`/teams/${payload.teamSlug}/fixtures/${payload.fixtureId}`);
  return { success: "Lineup saved!" };
}

export async function setLineupVisibilityAction(
  teamId: string,
  teamSlug: string,
  fixtureId: string,
  visibility: LineupVisibility
) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can publish or hide lineups." };
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  await prisma.fixture.update({
    where: { id: fixtureId },
    data: { lineupVisibility: visibility },
  });

  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);

  return {
    success:
      visibility === "PUBLISHED"
        ? "Lineup published! All squad players can now view the team sheet."
        : "Lineup switched back to private Manager Draft.",
  };
}

export async function addRotationPeriodAction(
  teamId: string,
  teamSlug: string,
  fixtureId: string,
  sourcePeriodId: string | null,
  newLabel: string
) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can add sub rotation plans." };
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  const existingPeriods = await prisma.lineupPeriod.findMany({
    where: { fixtureId },
    include: { slots: true },
    orderBy: { periodOrder: "asc" },
  });

  const nextOrder =
    existingPeriods.length > 0
      ? existingPeriods[existingPeriods.length - 1].periodOrder + 1
      : 0;
  const source =
    existingPeriods.find((p) => p.id === sourcePeriodId) ??
    existingPeriods[0] ??
    null;

  const created = await prisma.lineupPeriod.create({
    data: {
      fixtureId,
      label: newLabel.trim() || `Rotation Plan ${nextOrder + 1}`,
      periodOrder: nextOrder,
      formationCode: source?.formationCode ?? "4-3-3",
      rotationNotes: "Planned half-time / rolling substitution swaps",
      ...(source && source.slots.length > 0
        ? {
            slots: {
              create: source.slots.map((s) => ({
                squadMemberId: s.squadMemberId,
                isBench: s.isBench,
                benchOrder: s.benchOrder,
                slotCode: s.slotCode,
                positionGroup: s.positionGroup,
                pitchXPermille: s.pitchXPermille,
                pitchYPermille: s.pitchYPermille,
                shirtNumber: s.shirtNumber,
                isCaptain: s.isCaptain,
                isGoalkeeper: s.isGoalkeeper,
                isPenaltyTaker: s.isPenaltyTaker,
                isLeftCorner: s.isLeftCorner,
                isRightCorner: s.isRightCorner,
                isFreeKickTaker: s.isFreeKickTaker,
                tacticalNote: s.tacticalNote,
              })),
            },
          }
        : {}),
    },
  });

  revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);
  return { success: "Added sub rotation tab!", periodId: created.id };
}

export async function deleteRotationPeriodAction(
  teamId: string,
  teamSlug: string,
  fixtureId: string,
  periodId: string
) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only managers can remove rotation plans." };
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  const count = await prisma.lineupPeriod.count({ where: { fixtureId } });
  if (count <= 1) {
    return { error: "Cannot delete the primary starting lineup tab." };
  }

  await prisma.lineupPeriod.deleteMany({
    where: { id: periodId, fixtureId },
  });
  revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);
  return { success: "Removed rotation plan." };
}
