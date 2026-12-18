"use server";

import crypto from "crypto";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  getUserTeamAccess,
  verifyFixtureBelongsToTeam,
  verifyMemberBelongsToTeam,
} from "@/lib/permissions";
import { derivePositionGroup } from "@/lib/formats";
import { calculateMatchFeesPence } from "@/lib/fee-calculator";
import { resolveTeamStatConfig, type TeamStatConfig } from "@/lib/stat-config";
import type { AppearanceType, MatchFeeMode, Prisma } from "@prisma/client";

function isMotmPollEffectivelyOpen(fixture: {
  motmPollOpen: boolean;
  motmPollClosesAt: Date | null;
}): boolean {
  if (!fixture.motmPollOpen) return false;
  if (fixture.motmPollClosesAt && fixture.motmPollClosesAt < new Date()) {
    return false;
  }
  return true;
}

async function getEligibleMotmCandidateIds(fixtureId: string): Promise<Set<string>> {
  const appearances = await prisma.appearanceStat.findMany({
    where: {
      fixtureId,
      appearanceType: { in: ["STARTER", "SUB_PLAYED"] },
    },
    select: { squadMemberId: true },
  });
  if (appearances.length > 0) {
    return new Set(appearances.map((a) => a.squadMemberId));
  }
  const selections = await prisma.matchdaySelection.findMany({
    where: {
      fixtureId,
      isSelected: true,
    },
    select: { squadMemberId: true },
  });
  return new Set(selections.map((s) => s.squadMemberId));
}

function generateMotmPollToken(): string {
  return crypto.randomBytes(16).toString("hex");
}

function revalidateMatchPaths(teamSlug: string, fixtureId: string) {
  revalidatePath("/dashboard");
  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/fixtures`);
  revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);
  revalidatePath(`/teams/${teamSlug}/finances`);
  revalidatePath(`/teams/${teamSlug}/stats`);
}

export interface PostMatchAppearanceRowInput {
  squadMemberId: string;
  appearanceType: AppearanceType;
  startingSlot: string;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheet: boolean;
  yellowCards: number;
  redCards: number;
  sinBins: number;
}

/**
 * Unified Post-Match Wizard submit:
 * 1) Saves final score and marks fixture COMPLETED.
 * 2) Saves AppearanceStat rows with finalized startingSlot & derived positionGroup (GK/DEF/MID/FWD).
 * 3) Automatically voids/reassigns pending match fees for NO_SHOW players (with optional no-show fine).
 * 4) Optionally auto-generates/reconciles match fees in exact integer pence using the team's active fee mode.
 * 5) Optionally opens the Squad MOTM Poll immediately.
 */
export async function savePostMatchReportAction(payload: {
  teamId: string;
  teamSlug: string;
  fixtureId: string;
  teamGoals: number;
  opponentGoals: number;
  autoGenerateFees: boolean;
  feeModeOverride: MatchFeeMode | null;
  applyNoShowFines: boolean;
  openMotmPoll: boolean;
  motmPollHours: number;
  rows: PostMatchAppearanceRowInput[];
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can save post-match reports." };
  }

  const team = await prisma.team.findUnique({
    where: { id: payload.teamId },
    include: {
      squad: {
        include: { seasonSubTier: true },
      },
      fineTariffs: true,
    },
  });
  if (!team) return { error: "Team not found." };

  const fixture = await verifyFixtureBelongsToTeam(
    payload.fixtureId,
    payload.teamId
  );
  if (!fixture) return { error: "Fixture not found on this team." };

  const squadById = new Map(team.squad.map((m) => [m.id, m]));
  const safeRows = payload.rows.filter((r) => squadById.has(r.squadMemberId));
  const existingMatchFees = await prisma.ledgerEntry.findMany({
    where: {
      teamId: payload.teamId,
      fixtureId: payload.fixtureId,
      category: "MATCH_FEE",
      status: "POSTED",
    },
  });
  const existingFeeByMember = new Map(
    existingMatchFees
      .filter((e) => e.squadMemberId)
      .map((e) => [e.squadMemberId!, e])
  );

  const defaultNoShowFine =
    team.fineTariffs.find((f) => f.isNoShowDefault) ?? null;

  const effectiveMode: MatchFeeMode =
    payload.feeModeOverride ??
    fixture.matchFeeModeOverride ??
    team.matchFeeMode;

  const feeCalc = calculateMatchFeesPence({
    mode: effectiveMode,
    policy: {
      matchFeeMode: team.matchFeeMode,
      starterFeePence: team.starterFeePence,
      subPlayedFeePence: team.subPlayedFeePence,
      unusedSubFeePence: team.unusedSubFeePence,
      concessionFeePence: team.concessionFeePence,
      guestFeePence: team.guestFeePence,
      defaultPitchCostPence: team.defaultPitchCostPence,
      pitchSplitRoundUpPence: team.pitchSplitRoundUpPence,
    },
    pitchCostPenceOverride: fixture.pitchCostOverridePence,
    players: safeRows.map((r) => {
      const m = squadById.get(r.squadMemberId);
      return {
        squadMemberId: r.squadMemberId,
        appearanceType: r.appearanceType,
        feeExemptionType: m?.feeExemptionType ?? "STANDARD",
        seasonTierExemptWeekly: Boolean(m?.seasonSubTier?.exemptWeeklyMatchFee),
      };
    }),
  });

  const feeByMember = new Map(feeCalc.rows.map((r) => [r.squadMemberId, r]));
  const submittedIds = new Set(safeRows.map((r) => r.squadMemberId));

  const pollClosesAt = payload.openMotmPoll
    ? new Date(Date.now() + Math.max(1, payload.motmPollHours) * 60 * 60 * 1000)
    : undefined;
  const pollTokenToSet =
    payload.openMotmPoll && !fixture.motmPollToken
      ? generateMotmPollToken()
      : undefined;

  await prisma.$transaction(async (tx) => {
    // 1. Update fixture score, status & optional MOTM poll
    await tx.fixture.update({
      where: { id: payload.fixtureId },
      data: {
        teamGoals: Math.max(0, Math.trunc(payload.teamGoals)),
        opponentGoals: Math.max(0, Math.trunc(payload.opponentGoals)),
        status: "COMPLETED",
        ...(payload.openMotmPoll
          ? {
              motmPollOpen: true,
              motmPollClosesAt: pollClosesAt,
              ...(pollTokenToSet ? { motmPollToken: pollTokenToSet } : {}),
            }
          : {}),
      },
    });

    // 2. Remove AppearanceStats for players taken off the sheet and void their match fee
    await tx.appearanceStat.deleteMany({
      where: {
        fixtureId: payload.fixtureId,
        squadMemberId: { notIn: Array.from(submittedIds) },
      },
    });

    for (const oldFee of existingMatchFees) {
      if (oldFee.squadMemberId && !submittedIds.has(oldFee.squadMemberId)) {
        await tx.ledgerEntry.update({
          where: { id: oldFee.id },
          data: {
            status: "VOIDED",
            voidReason: "Removed during Post-Match Wizard",
          },
        });
      }
    }

    // 3. Process NO_SHOWs first so replacement fees can link reassignedFromEntryId
    let lastVoidedNoShowFeeId: string | null = null;

    for (const row of safeRows.filter((r) => r.appearanceType === "NO_SHOW")) {
      const prevFee = existingFeeByMember.get(row.squadMemberId);
      if (prevFee) {
        await tx.ledgerEntry.update({
          where: { id: prevFee.id },
          data: {
            status: "VOIDED",
            voidReason: "Swapped out as No-Show in Post-Match Wizard",
          },
        });
        lastVoidedNoShowFeeId = prevFee.id;
      }

      await tx.appearanceStat.upsert({
        where: {
          fixtureId_squadMemberId: {
            fixtureId: payload.fixtureId,
            squadMemberId: row.squadMemberId,
          },
        },
        update: {
          appearanceType: "NO_SHOW",
          startingSlot: null,
          positionGroup: null,
          minutesPlayed: 0,
          goals: 0,
          assists: 0,
          cleanSheet: false,
          yellowCards: 0,
          redCards: 0,
          sinBins: 0,
          matchFeeEntryId: null,
        },
        create: {
          fixtureId: payload.fixtureId,
          squadMemberId: row.squadMemberId,
          appearanceType: "NO_SHOW",
        },
      });

      if (payload.applyNoShowFines && defaultNoShowFine) {
        const alreadyFined = await tx.ledgerEntry.findFirst({
          where: {
            teamId: payload.teamId,
            fixtureId: payload.fixtureId,
            squadMemberId: row.squadMemberId,
            category: "FINE",
            fineTariffId: defaultNoShowFine.id,
            status: "POSTED",
          },
        });
        if (!alreadyFined) {
          await tx.ledgerEntry.create({
            data: {
              teamId: payload.teamId,
              squadMemberId: row.squadMemberId,
              fixtureId: payload.fixtureId,
              fineTariffId: defaultNoShowFine.id,
              kind: "CHARGE",
              category: "FINE",
              status: "POSTED",
              amountPence: defaultNoShowFine.amountPence,
              title: `Fine: ${defaultNoShowFine.title} (vs ${fixture.opponent})`,
            },
          });
        }
      }
    }

    // 4. Process active appearances with finalized startingSlot & positionGroup
    for (const row of safeRows.filter((r) => r.appearanceType !== "NO_SHOW")) {
      const slot = row.startingSlot.trim() || "CM";
      const posGroup = derivePositionGroup(slot);
      const prevFee = existingFeeByMember.get(row.squadMemberId);
      let activeFeeId: string | null = prevFee?.id ?? null;

      if (payload.autoGenerateFees) {
        const computed = feeByMember.get(row.squadMemberId);
        const targetPence = Math.max(0, Math.trunc(computed?.amountPence ?? 0));

        if (prevFee && prevFee.amountPence === targetPence && targetPence > 0) {
          activeFeeId = prevFee.id;
        } else {
          if (prevFee) {
            await tx.ledgerEntry.update({
              where: { id: prevFee.id },
              data: {
                status: "VOIDED",
                voidReason: "Superseded by Post-Match Wizard fee calculation",
              },
            });
          }
          if (targetPence > 0) {
            const createdFee = await tx.ledgerEntry.create({
              data: {
                teamId: payload.teamId,
                squadMemberId: row.squadMemberId,
                fixtureId: payload.fixtureId,
                kind: "CHARGE",
                category: "MATCH_FEE",
                status: "POSTED",
                amountPence: targetPence,
                title: `Match Fee vs ${fixture.opponent} (${row.appearanceType.replace(
                  "_",
                  " "
                )})`,
                note: computed?.reason ?? null,
                reassignedFromEntryId: !prevFee ? lastVoidedNoShowFeeId : null,
              },
            });
            activeFeeId = createdFee.id;
          } else {
            activeFeeId = null;
          }
        }
      }

      await tx.appearanceStat.upsert({
        where: {
          fixtureId_squadMemberId: {
            fixtureId: payload.fixtureId,
            squadMemberId: row.squadMemberId,
          },
        },
        update: {
          appearanceType: row.appearanceType,
          startingSlot: slot,
          positionGroup: posGroup,
          minutesPlayed: Math.max(0, Math.trunc(row.minutesPlayed)),
          goals: Math.max(0, Math.trunc(row.goals)),
          assists: Math.max(0, Math.trunc(row.assists)),
          cleanSheet: Boolean(row.cleanSheet),
          yellowCards: Math.max(0, Math.trunc(row.yellowCards)),
          redCards: Math.max(0, Math.trunc(row.redCards)),
          sinBins: Math.max(0, Math.trunc(row.sinBins)),
          matchFeeEntryId: activeFeeId,
        },
        create: {
          fixtureId: payload.fixtureId,
          squadMemberId: row.squadMemberId,
          appearanceType: row.appearanceType,
          startingSlot: slot,
          positionGroup: posGroup,
          minutesPlayed: Math.max(0, Math.trunc(row.minutesPlayed)),
          goals: Math.max(0, Math.trunc(row.goals)),
          assists: Math.max(0, Math.trunc(row.assists)),
          cleanSheet: Boolean(row.cleanSheet),
          yellowCards: Math.max(0, Math.trunc(row.yellowCards)),
          redCards: Math.max(0, Math.trunc(row.redCards)),
          sinBins: Math.max(0, Math.trunc(row.sinBins)),
          isMotm: fixture.motmWinnerMemberId === row.squadMemberId,
          matchFeeEntryId: activeFeeId,
        },
      });
    }
  });

  revalidateMatchPaths(payload.teamSlug, payload.fixtureId);
  return {
    success:
      "Post-match report, position-tagged stats" +
      (payload.autoGenerateFees ? ", match fees" : "") +
      (payload.openMotmPoll ? " & Squad MOTM Poll" : "") +
      " saved!",
  };
}

/**
 * Squad member casts or updates their secret MOTM vote while the poll is open.
 */
export async function castMotmVoteAction(
  teamId: string,
  teamSlug: string,
  fixtureId: string,
  candidateMemberId: string
) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access || access.isPendingApproval) {
    return {
      error: access?.isPendingApproval
        ? "Your squad profile claim is awaiting manager approval."
        : "Only squad members can vote for Man of the Match.",
    };
  }

  const [fixture, candidate] = await Promise.all([
    verifyFixtureBelongsToTeam(fixtureId, teamId),
    verifyMemberBelongsToTeam(candidateMemberId, teamId),
  ]);
  if (!fixture || !isMotmPollEffectivelyOpen(fixture)) {
    return { error: "The MOTM voting window has closed." };
  }
  if (!candidate) {
    return { error: "Selected player does not belong to this team." };
  }
  if (access.memberId && access.memberId === candidateMemberId) {
    return { error: "Nice try — you can't vote for yourself!" };
  }

  const eligibleIds = await getEligibleMotmCandidateIds(fixtureId);
  if (eligibleIds.size === 0) {
    return { error: "No eligible matchday players are available to vote for yet." };
  }
  if (!eligibleIds.has(candidateMemberId)) {
    return { error: "Only players who appeared in this match are eligible for MOTM." };
  }

  await prisma.motmVote.upsert({
    where: {
      fixtureId_voterUserId: {
        fixtureId,
        voterUserId: user.id,
      },
    },
    update: { candidateMemberId },
    create: {
      fixtureId,
      voterUserId: user.id,
      candidateMemberId,
    },
  });

  revalidateMatchPaths(teamSlug, fixtureId);
  return { success: "Your MOTM vote has been recorded!" };
}

/**
 * Manager opens/closes MOTM poll OR applies a Manager Override to award MOTM directly.
 */
export async function manageMotmPollAction(payload: {
  teamId: string;
  teamSlug: string;
  fixtureId: string;
  action: "OPEN" | "CLOSE_AND_AWARD" | "OVERRIDE_WINNER";
  hours?: number;
  overrideMemberId?: string;
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can manage MOTM polls." };
  }

  const fixture = await verifyFixtureBelongsToTeam(
    payload.fixtureId,
    payload.teamId
  );
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  if (payload.overrideMemberId) {
    const validOverride = await verifyMemberBelongsToTeam(
      payload.overrideMemberId,
      payload.teamId
    );
    if (!validOverride) {
      return { error: "Selected player does not belong to this team." };
    }
  }

  if (payload.action === "OPEN") {
    const hours = Math.max(1, payload.hours ?? 24);
    const motmPollToken = fixture.motmPollToken ?? generateMotmPollToken();
    await prisma.fixture.update({
      where: { id: payload.fixtureId },
      data: {
        motmPollOpen: true,
        motmPollClosesAt: new Date(Date.now() + hours * 60 * 60 * 1000),
        motmPollToken,
      },
    });
    revalidateMatchPaths(payload.teamSlug, payload.fixtureId);
    return {
      success: `Squad MOTM poll opened for ${hours} hours!`,
      motmPollToken,
    };
  }

  let winnerMemberId: string | null = payload.overrideMemberId ?? null;

  if (payload.action === "CLOSE_AND_AWARD") {
    const [votes, eligibleIds] = await Promise.all([
      prisma.motmVote.findMany({
        where: { fixtureId: payload.fixtureId },
        include: {
          candidate: {
            select: { id: true, displayName: true, nickname: true },
          },
        },
      }),
      getEligibleMotmCandidateIds(payload.fixtureId),
    ]);
    const counts = new Map<string, number>();
    const nameById = new Map<string, string>();
    for (const v of votes) {
      if (eligibleIds.size > 0 && !eligibleIds.has(v.candidateMemberId)) {
        continue;
      }
      counts.set(v.candidateMemberId, (counts.get(v.candidateMemberId) ?? 0) + 1);
      nameById.set(
        v.candidateMemberId,
        v.candidate.nickname?.trim() || v.candidate.displayName
      );
    }

    let topVotes = 0;
    for (const c of counts.values()) {
      if (c > topVotes) topVotes = c;
    }

    if (topVotes > 0) {
      const tiedIds = Array.from(counts.entries())
        .filter(([, c]) => c === topVotes)
        .map(([cid]) => cid);

      if (tiedIds.length > 1) {
        const tiedNames = tiedIds.map((id) => nameById.get(id) ?? "Player");
        return {
          error: `Tie for MOTM (${topVotes} votes each): ${tiedNames.join(
            ", "
          )}. Use Manager Override below to break the tie.`,
          tiedMemberIds: tiedIds,
        };
      }
      winnerMemberId = tiedIds[0] ?? null;
    } else {
      winnerMemberId = null;
    }
  }

  await prisma.$transaction([
    prisma.fixture.update({
      where: { id: payload.fixtureId },
      data: {
        motmPollOpen: false,
        motmWinnerMemberId: winnerMemberId,
      },
    }),
    prisma.appearanceStat.updateMany({
      where: { fixtureId: payload.fixtureId },
      data: { isMotm: false },
    }),
    ...(winnerMemberId
      ? [
          prisma.appearanceStat.updateMany({
            where: {
              fixtureId: payload.fixtureId,
              squadMemberId: winnerMemberId,
            },
            data: { isMotm: true },
          }),
        ]
      : []),
  ]);

  revalidateMatchPaths(payload.teamSlug, payload.fixtureId);
  return {
    success: winnerMemberId
      ? "Man of the Match awarded and updated in Team Stats!"
      : "MOTM poll closed (no votes cast yet — use Manager Override if needed).",
  };
}

/**
 * Lazily generates and returns a fixture's shareable MOTM poll token.
 */
export async function ensureMotmPollTokenAction(
  teamId: string,
  teamSlug: string,
  fixtureId: string
): Promise<{ token?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access || access.isPendingApproval) {
    return { error: "Only squad members can share the MOTM poll link." };
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  if (fixture.motmPollToken) {
    return { token: fixture.motmPollToken };
  }

  const token = generateMotmPollToken();
  await prisma.fixture.update({
    where: { id: fixtureId },
    data: { motmPollToken: token },
  });

  revalidateMatchPaths(teamSlug, fixtureId);
  return { token };
}

export async function upsertPlayerMatchStatAction(payload: {
  teamId: string;
  teamSlug: string;
  fixtureId: string;
  squadMemberId: string;
  appearanceType: AppearanceType;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheet: boolean;
  yellowCards: number;
  redCards: number;
  sinBins: number;
  isMotm: boolean;
  newMatch?: {
    opponent: string;
    kickoffDate: string;
    teamGoals: number;
    opponentGoals: number;
  };
}): Promise<{ success?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can log or edit player stats." };
  }

  const member = await prisma.squadMember.findFirst({
    where: { id: payload.squadMemberId, teamId: payload.teamId },
    select: { id: true, preferredSlot: true },
  });
  if (!member) {
    return { error: "Squad member not found on this team." };
  }

  let resolvedFixtureId = payload.fixtureId;

  if (payload.fixtureId === "__NEW__") {
    const opponent = payload.newMatch?.opponent?.trim() ?? "";
    if (!opponent) {
      return { error: "Opponent name is required when logging a new match." };
    }
    const kickoffDate =
      payload.newMatch?.kickoffDate?.trim() ||
      new Date().toISOString().slice(0, 10);
    const kickoffAt = new Date(`${kickoffDate}T10:30:00`);
    if (Number.isNaN(kickoffAt.getTime())) {
      return { error: "Invalid match date." };
    }

    let season = await prisma.season.findFirst({
      where: { teamId: payload.teamId, isActive: true },
      include: { competitions: { take: 1 } },
    });
    if (!season) {
      season = await prisma.season.create({
        data: {
          teamId: payload.teamId,
          name: "2026/27 Season",
          isActive: true,
          startDate: new Date(),
          competitions: {
            create: { name: "League Division", type: "LEAGUE" },
          },
        },
        include: { competitions: { take: 1 } },
      });
    }
    let competition = season.competitions[0] ?? null;
    if (!competition) {
      competition = await prisma.competition.create({
        data: {
          seasonId: season.id,
          name: "League Division",
          type: "LEAGUE",
        },
      });
    }

    const createdFixture = await prisma.fixture.create({
      data: {
        competitionId: competition.id,
        opponent,
        kickoffAt,
        status: "COMPLETED",
        teamGoals: Math.max(0, Math.floor(payload.newMatch?.teamGoals ?? 0)),
        opponentGoals: Math.max(
          0,
          Math.floor(payload.newMatch?.opponentGoals ?? 0)
        ),
      },
    });
    resolvedFixtureId = createdFixture.id;
  } else {
    const fixture = await verifyFixtureBelongsToTeam(
      payload.fixtureId,
      payload.teamId
    );
    if (!fixture) {
      return { error: "Fixture not found on this team." };
    }
    if (fixture.status !== "COMPLETED") {
      await prisma.fixture.update({
        where: { id: fixture.id },
        data: { status: "COMPLETED" },
      });
    }
  }

  const clampInt = (n: number) => Math.max(0, Math.floor(Number.isFinite(n) ? n : 0));
  const startingSlot = member.preferredSlot || "CM";
  const positionGroup = derivePositionGroup(startingSlot);

  await prisma.appearanceStat.upsert({
    where: {
      fixtureId_squadMemberId: {
        fixtureId: resolvedFixtureId,
        squadMemberId: member.id,
      },
    },
    update: {
      appearanceType: payload.appearanceType,
      minutesPlayed: clampInt(payload.minutesPlayed),
      goals: clampInt(payload.goals),
      assists: clampInt(payload.assists),
      cleanSheet: Boolean(payload.cleanSheet),
      yellowCards: clampInt(payload.yellowCards),
      redCards: clampInt(payload.redCards),
      sinBins: clampInt(payload.sinBins),
      isMotm: Boolean(payload.isMotm),
    },
    create: {
      fixtureId: resolvedFixtureId,
      squadMemberId: member.id,
      appearanceType: payload.appearanceType,
      startingSlot,
      positionGroup,
      minutesPlayed: clampInt(payload.minutesPlayed),
      goals: clampInt(payload.goals),
      assists: clampInt(payload.assists),
      cleanSheet: Boolean(payload.cleanSheet),
      yellowCards: clampInt(payload.yellowCards),
      redCards: clampInt(payload.redCards),
      sinBins: clampInt(payload.sinBins),
      isMotm: Boolean(payload.isMotm),
    },
  });

  revalidateMatchPaths(payload.teamSlug, resolvedFixtureId);
  return { success: "Player stats saved." };
}

export interface MatchStatBatchEntry {
  squadMemberId: string;
  played: boolean;
  appearanceType?: AppearanceType;
  minutesPlayed?: number;
  goals?: number;
  assists?: number;
  cleanSheet?: boolean;
  yellowCards?: number;
  redCards?: number;
  sinBins?: number;
  isMotm?: boolean;
}

/**
 * Batch-save AppearanceStat rows for a single completed fixture in one transaction.
 * Unchecked (not played) players have their AppearanceStat row removed for this fixture.
 */
export async function saveMatchStatsBatchAction(
  teamId: string,
  fixtureId: string,
  entries: MatchStatBatchEntry[]
): Promise<{ success?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can log match stats." };
  }

  const fixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }
  if (fixture.status !== "COMPLETED") {
    return { error: "Match stats can only be logged for completed fixtures." };
  }

  const team = await prisma.team.findUnique({
    where: { id: teamId },
    select: {
      slug: true,
      squad: {
        select: {
          id: true,
          preferredSlot: true,
        },
      },
    },
  });
  if (!team) {
    return { error: "Team not found." };
  }

  const squadById = new Map(team.squad.map((m) => [m.id, m]));
  const playedEntries = entries.filter(
    (e) => e.played && squadById.has(e.squadMemberId)
  );
  const playedIds = playedEntries.map((e) => e.squadMemberId);

  const clampInt = (n: unknown) =>
    Math.max(0, Math.trunc(Number.isFinite(Number(n)) ? Number(n) : 0));

  await prisma.$transaction(async (tx) => {
    await tx.appearanceStat.deleteMany({
      where: {
        fixtureId,
        squadMemberId: { notIn: playedIds },
      },
    });

    for (const entry of playedEntries) {
      const member = squadById.get(entry.squadMemberId)!;
      const startingSlot = member.preferredSlot || "CM";
      const positionGroup = derivePositionGroup(startingSlot);
      const appearanceType: AppearanceType =
        entry.appearanceType === "SUB_PLAYED" ||
        entry.appearanceType === "UNUSED_SUB"
          ? entry.appearanceType
          : "STARTER";

      await tx.appearanceStat.upsert({
        where: {
          fixtureId_squadMemberId: {
            fixtureId,
            squadMemberId: entry.squadMemberId,
          },
        },
        update: {
          ...(entry.appearanceType !== undefined ? { appearanceType } : {}),
          ...(entry.minutesPlayed !== undefined
            ? { minutesPlayed: clampInt(entry.minutesPlayed) }
            : {}),
          ...(entry.goals !== undefined
            ? { goals: clampInt(entry.goals) }
            : {}),
          ...(entry.assists !== undefined
            ? { assists: clampInt(entry.assists) }
            : {}),
          ...(entry.cleanSheet !== undefined
            ? { cleanSheet: Boolean(entry.cleanSheet) }
            : {}),
          ...(entry.yellowCards !== undefined
            ? { yellowCards: clampInt(entry.yellowCards) }
            : {}),
          ...(entry.redCards !== undefined
            ? { redCards: clampInt(entry.redCards) }
            : {}),
          ...(entry.sinBins !== undefined
            ? { sinBins: clampInt(entry.sinBins) }
            : {}),
          ...(entry.isMotm !== undefined
            ? { isMotm: Boolean(entry.isMotm) }
            : {}),
        },
        create: {
          fixtureId,
          squadMemberId: entry.squadMemberId,
          appearanceType,
          startingSlot,
          positionGroup,
          minutesPlayed: clampInt(entry.minutesPlayed ?? 0),
          goals: clampInt(entry.goals ?? 0),
          assists: clampInt(entry.assists ?? 0),
          cleanSheet: Boolean(entry.cleanSheet ?? false),
          yellowCards: clampInt(entry.yellowCards ?? 0),
          redCards: clampInt(entry.redCards ?? 0),
          sinBins: clampInt(entry.sinBins ?? 0),
          isMotm: Boolean(entry.isMotm ?? false),
        },
      });
    }
  });

  revalidateMatchPaths(team.slug, fixtureId);
  return { success: "Match stats saved." };
}

export async function updateTeamStatConfigAction(payload: {
  teamId: string;
  teamSlug: string;
  config: TeamStatConfig;
}): Promise<{ success?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can customize stat columns." };
  }

  const sanitized = resolveTeamStatConfig(payload.config);

  await prisma.team.update({
    where: { id: payload.teamId },
    data: {
      statConfig: sanitized as unknown as Prisma.InputJsonValue,
    },
  });

  revalidatePath(`/teams/${payload.teamSlug}/stats`);
  return { success: "Stats preferences saved." };
}

export type StatOffsetDeltas = Partial<
  Record<
    | "appearances"
    | "goals"
    | "assists"
    | "cleanSheets"
    | "motm"
    | "yellowCards"
    | "redCards"
    | "sinBins"
    | "minutes",
    number
  >
>;

export async function adjustPlayerStatsAction(payload: {
  teamId: string;
  teamSlug: string;
  seasonId: string | null;
  squadMemberId: string;
  deltas: StatOffsetDeltas;
}): Promise<{ success?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can adjust player stats." };
  }

  const member = await verifyMemberBelongsToTeam(
    payload.squadMemberId,
    payload.teamId
  );
  if (!member) {
    return { error: "Squad member not found on this team." };
  }

  let resolvedSeasonId: string | null = null;
  if (payload.seasonId && payload.seasonId !== "ALL_TIME") {
    const season = await prisma.season.findFirst({
      where: { id: payload.seasonId, teamId: payload.teamId },
      select: { id: true },
    });
    if (!season) {
      return { error: "Selected season not found on this team." };
    }
    resolvedSeasonId = season.id;
  } else {
    let activeSeason = await prisma.season.findFirst({
      where: { teamId: payload.teamId, isActive: true },
      select: { id: true },
    });
    if (!activeSeason) {
      activeSeason = await prisma.season.create({
        data: {
          teamId: payload.teamId,
          name: "2026/27 Season",
          isActive: true,
          startDate: new Date(),
        },
        select: { id: true },
      });
    }
    resolvedSeasonId = activeSeason.id;
  }

  const toInt = (val: unknown) => {
    const n = Number(val);
    return Number.isFinite(n) ? Math.trunc(n) : 0;
  };

  const dApps = toInt(payload.deltas.appearances);
  const dGoals = toInt(payload.deltas.goals);
  const dAssists = toInt(payload.deltas.assists);
  const dCs = toInt(payload.deltas.cleanSheets);
  const dMotm = toInt(payload.deltas.motm);
  const dYellow = toInt(payload.deltas.yellowCards);
  const dRed = toInt(payload.deltas.redCards);
  const dSinBin = toInt(payload.deltas.sinBins);
  const dMins = toInt(payload.deltas.minutes);

  if (
    dApps === 0 &&
    dGoals === 0 &&
    dAssists === 0 &&
    dCs === 0 &&
    dMotm === 0 &&
    dYellow === 0 &&
    dRed === 0 &&
    dSinBin === 0 &&
    dMins === 0
  ) {
    return { error: "No stat adjustments to apply." };
  }

  const [existingOffset, loggedApps, motmWinnerFixtures] = await Promise.all([
    prisma.seasonStatOffset.findUnique({
      where: {
        seasonId_squadMemberId: {
          seasonId: resolvedSeasonId,
          squadMemberId: member.id,
        },
      },
    }),
    prisma.appearanceStat.findMany({
      where: {
        squadMemberId: member.id,
        appearanceType: { in: ["STARTER", "SUB_PLAYED"] },
        fixture: {
          status: "COMPLETED",
          competition: { seasonId: resolvedSeasonId },
        },
      },
      select: {
        fixtureId: true,
        minutesPlayed: true,
        goals: true,
        assists: true,
        cleanSheet: true,
        isMotm: true,
        yellowCards: true,
        redCards: true,
        sinBins: true,
      },
    }),
    prisma.fixture.findMany({
      where: {
        status: "COMPLETED",
        motmWinnerMemberId: member.id,
        competition: { seasonId: resolvedSeasonId },
      },
      select: { id: true },
    }),
  ]);

  let loggedAppsCount = 0;
  let loggedGoals = 0;
  let loggedAssists = 0;
  let loggedCs = 0;
  let loggedYellow = 0;
  let loggedRed = 0;
  let loggedSinBin = 0;
  let loggedMins = 0;
  const motmFixtureIds = new Set<string>(motmWinnerFixtures.map((f) => f.id));

  for (const a of loggedApps) {
    loggedAppsCount += 1;
    loggedGoals += a.goals;
    loggedAssists += a.assists;
    if (a.cleanSheet) loggedCs += 1;
    if (a.isMotm) motmFixtureIds.add(a.fixtureId);
    loggedYellow += a.yellowCards;
    loggedRed += a.redCards;
    loggedSinBin += a.sinBins;
    loggedMins += a.minutesPlayed;
  }
  const loggedMotm = motmFixtureIds.size;

  const clampOffset = (logged: number, currentOffset: number, delta: number) =>
    Math.max(-logged, currentOffset + delta);

  const nextApps = clampOffset(loggedAppsCount, existingOffset?.appearances ?? 0, dApps);
  const nextGoals = clampOffset(loggedGoals, existingOffset?.goals ?? 0, dGoals);
  const nextAssists = clampOffset(loggedAssists, existingOffset?.assists ?? 0, dAssists);
  const nextCs = clampOffset(loggedCs, existingOffset?.cleanSheets ?? 0, dCs);
  const nextMotm = clampOffset(loggedMotm, existingOffset?.motm ?? 0, dMotm);
  const nextYellow = clampOffset(loggedYellow, existingOffset?.yellowCards ?? 0, dYellow);
  const nextRed = clampOffset(loggedRed, existingOffset?.redCards ?? 0, dRed);
  const nextSinBin = clampOffset(loggedSinBin, existingOffset?.sinBins ?? 0, dSinBin);
  const nextMins = clampOffset(loggedMins, existingOffset?.minutes ?? 0, dMins);

  await prisma.seasonStatOffset.upsert({
    where: {
      seasonId_squadMemberId: {
        seasonId: resolvedSeasonId,
        squadMemberId: member.id,
      },
    },
    update: {
      ...(dApps !== 0 ? { appearances: nextApps } : {}),
      ...(dGoals !== 0 ? { goals: nextGoals } : {}),
      ...(dAssists !== 0 ? { assists: nextAssists } : {}),
      ...(dCs !== 0 ? { cleanSheets: nextCs } : {}),
      ...(dMotm !== 0 ? { motm: nextMotm } : {}),
      ...(dYellow !== 0 ? { yellowCards: nextYellow } : {}),
      ...(dRed !== 0 ? { redCards: nextRed } : {}),
      ...(dSinBin !== 0 ? { sinBins: nextSinBin } : {}),
      ...(dMins !== 0 ? { minutes: nextMins } : {}),
    },
    create: {
      seasonId: resolvedSeasonId,
      squadMemberId: member.id,
      appearances: nextApps,
      goals: nextGoals,
      assists: nextAssists,
      cleanSheets: nextCs,
      motm: nextMotm,
      yellowCards: nextYellow,
      redCards: nextRed,
      sinBins: nextSinBin,
      minutes: nextMins,
    },
  });

  revalidatePath(`/teams/${payload.teamSlug}/stats`);
  return { success: `Updated stats for ${member.displayName}.` };
}
