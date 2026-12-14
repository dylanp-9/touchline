"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import {
  filterMemberIdsBelongingToTeam,
  getUserTeamAccess,
  verifyFixtureBelongsToTeam,
  verifyMemberBelongsToTeam,
  verifySeasonBelongsToTeam,
  verifySubTierBelongsToTeam,
} from "@/lib/permissions";
import { parsePoundsToPence } from "@/lib/money";
import { derivePositionGroup } from "@/lib/formats";
import type {
  AppearanceType,
  LedgerCategory,
  MatchFeeMode,
  PaymentProvider,
} from "@prisma/client";

function revalidateFinances(teamSlug: string, fixtureId?: string | null) {
  revalidatePath("/dashboard");
  revalidatePath(`/teams/${teamSlug}`);
  revalidatePath(`/teams/${teamSlug}/squad`);
  revalidatePath(`/teams/${teamSlug}/finances`);
  if (fixtureId) {
    revalidatePath(`/teams/${teamSlug}/fixtures/${fixtureId}`);
  }
}

/**
 * Player submits an "I've Paid" notification (or tops up prepaid wallet),
 * creating a PENDING_VERIFICATION payment row for 1-tap Treasurer confirmation.
 */
export async function submitPlayerPaymentClaimAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.memberId || access.isPendingApproval) {
    return {
      error: access?.isPendingApproval
        ? "Your squad profile claim is awaiting manager approval."
        : "You must claim a squad profile before logging a payment.",
    };
  }

  let amountPence = 0;
  try {
    amountPence = parsePoundsToPence(String(formData.get("amountPounds") ?? ""));
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Invalid amount." };
  }

  if (amountPence <= 0) {
    return { error: "Payment amount must be greater than £0.00." };
  }

  const isWalletTopup = formData.get("isWalletTopup") === "on";
  const paymentProvider = (String(
    formData.get("paymentProvider") ?? "MANUAL_BANK"
  ) || "MANUAL_BANK") as PaymentProvider;
  const paymentReference =
    String(formData.get("paymentReference") ?? "").trim() || null;

  await prisma.ledgerEntry.create({
    data: {
      teamId,
      squadMemberId: access.memberId,
      kind: "PAYMENT",
      category: isWalletTopup ? "WALLET_TOPUP" : "PLAYER_PAYMENT",
      status: "PENDING_VERIFICATION",
      amountPence,
      title: isWalletTopup
        ? "Prepaid Match Wallet Top-Up (Awaiting Check)"
        : "Player Payment Submitted",
      paymentProvider,
      paymentReference,
    },
  });

  revalidateFinances(teamSlug);
  return {
    success:
      "Marked as paid! Your Treasurer/Manager will confirm once spotted in the bank.",
  };
}

/**
 * Treasurer or Manager directly logs a confirmed payment or prepaid wallet top-up.
 */
export async function recordTreasurerPaymentAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isTreasurer) {
    return { error: "Only Managers or Treasurers can record confirmed payments." };
  }

  const squadMemberId = String(formData.get("squadMemberId") ?? "");
  if (!squadMemberId) {
    return { error: "Please select a squad player." };
  }

  const member = await verifyMemberBelongsToTeam(squadMemberId, teamId);
  if (!member) {
    return { error: "Selected player does not belong to this team." };
  }

  let amountPence = 0;
  try {
    amountPence = parsePoundsToPence(String(formData.get("amountPounds") ?? ""));
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Invalid amount." };
  }

  if (amountPence <= 0) {
    return { error: "Amount must be greater than £0.00." };
  }

  const category =
    formData.get("category") === "WALLET_TOPUP"
      ? "WALLET_TOPUP"
      : "PLAYER_PAYMENT";
  const paymentProvider = (String(
    formData.get("paymentProvider") ?? "MANUAL_BANK"
  ) || "MANUAL_BANK") as PaymentProvider;
  const note = String(formData.get("note") ?? "").trim() || null;

  await prisma.ledgerEntry.create({
    data: {
      teamId,
      squadMemberId,
      kind: "PAYMENT",
      category,
      status: "POSTED",
      amountPence,
      title:
        category === "WALLET_TOPUP"
          ? "Prepaid Match Wallet Credit Top-Up"
          : "Payment Received",
      paymentProvider,
      note,
    },
  });

  revalidateFinances(teamSlug);
  return { success: "Payment posted to Unified Team Pot and player balance!" };
}

export async function verifyPendingPaymentAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const entryId = String(formData.get("entryId") ?? "");
  const decision = String(formData.get("decision") ?? "CONFIRM");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isTreasurer) {
    throw new Error("Only Managers or Treasurers can verify payments.");
  }

  if (decision === "CONFIRM") {
    await prisma.ledgerEntry.updateMany({
      where: { id: entryId, teamId },
      data: {
        status: "POSTED",
        title: "Confirmed Player Payment",
      },
    });
  } else {
    await prisma.ledgerEntry.updateMany({
      where: { id: entryId, teamId },
      data: {
        status: "VOIDED",
        voidReason: "Payment not received / declined by Treasurer",
      },
    });
  }

  revalidateFinances(teamSlug);
}

/**
 * Log outgoing Team Expenses (Referee, Pitch Hire, FA/League Reg, Kit, Other)
 * or external Team Income (Sponsorship / Fundraising) into the single combined Team Pot.
 */
export async function logTeamPotExpenseOrIncomeAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isTreasurer) {
    return { error: "Only Managers or Treasurers can log team expenses." };
  }

  const entryKind =
    formData.get("kind") === "TEAM_INCOME" ? "TEAM_INCOME" : "EXPENSE";
  const category = String(
    formData.get("category") ??
      (entryKind === "TEAM_INCOME" ? "SPONSORSHIP_INCOME" : "EXPENSE_REF")
  ) as LedgerCategory;
  const title = String(formData.get("title") ?? "").trim();
  const fixtureId = String(formData.get("fixtureId") ?? "").trim() || null;
  const note = String(formData.get("note") ?? "").trim() || null;

  if (!title) {
    return { error: "Description is required (e.g. Sunday Referee Fee)." };
  }

  if (fixtureId) {
    const validFixture = await verifyFixtureBelongsToTeam(fixtureId, teamId);
    if (!validFixture) {
      return { error: "Selected fixture does not belong to this team." };
    }
  }

  let amountPence = 0;
  try {
    amountPence = parsePoundsToPence(String(formData.get("amountPounds") ?? ""));
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Invalid amount." };
  }

  if (amountPence <= 0) {
    return { error: "Amount must be greater than £0.00." };
  }

  await prisma.ledgerEntry.create({
    data: {
      teamId,
      fixtureId,
      kind: entryKind,
      category,
      status: "POSTED",
      amountPence,
      title,
      note,
    },
  });

  revalidateFinances(teamSlug, fixtureId);
  return {
    success:
      entryKind === "EXPENSE"
        ? "Expense logged and deducted from Team Pot Cash!"
        : "External income added to Team Pot Cash!",
  };
}

export async function voidLedgerEntryAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const entryId = String(formData.get("entryId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isTreasurer) {
    throw new Error("Only Managers or Treasurers can void ledger entries.");
  }

  await prisma.ledgerEntry.updateMany({
    where: { id: entryId, teamId },
    data: {
      status: "VOIDED",
      voidReason: "Voided by Manager/Treasurer",
    },
  });

  revalidateFinances(teamSlug);
}

/**
 * Update Team Payment Collection Details (Bank Sort Code / Account / Monzo Link)
 * & Full Match Fee Policy (all stored strictly in integer pence).
 */
export async function updateTeamPaymentSettingsAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isTreasurer) {
    return {
      error: "Only Managers or Treasurers can edit payment & fee settings.",
    };
  }

  let starterFeePence = 700;
  let subPlayedFeePence = 400;
  let unusedSubFeePence = 0;
  let concessionFeePence = 400;
  let guestFeePence = 800;
  let defaultPitchCostPence = 6800;
  let pitchSplitRoundUpPence = 50;
  let debtAlertThresholdPence = 2500;

  try {
    starterFeePence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("starterFeePounds") ?? "7.00"))
    );
    subPlayedFeePence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("subPlayedFeePounds") ?? "4.00"))
    );
    unusedSubFeePence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("unusedSubFeePounds") ?? "0.00"))
    );
    concessionFeePence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("concessionFeePounds") ?? "4.00"))
    );
    guestFeePence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("guestFeePounds") ?? "8.00"))
    );
    defaultPitchCostPence = Math.max(
      0,
      parsePoundsToPence(
        String(formData.get("defaultPitchCostPounds") ?? "68.00")
      )
    );
    pitchSplitRoundUpPence = Math.max(
      1,
      parseInt(String(formData.get("pitchSplitRoundUpPence") ?? "50"), 10) || 1
    );
    debtAlertThresholdPence = Math.max(
      0,
      parsePoundsToPence(
        String(formData.get("debtAlertThresholdPounds") ?? "25.00")
      )
    );
  } catch (err) {
    return {
      error:
        err instanceof Error ? err.message : "Invalid monetary value entered.",
    };
  }

  const matchFeeMode = String(
    formData.get("matchFeeMode") ?? "TIERED_APPEARANCE"
  ) as MatchFeeMode;

  await prisma.team.update({
    where: { id: teamId },
    data: {
      matchFeeMode,
      starterFeePence,
      subPlayedFeePence,
      unusedSubFeePence,
      concessionFeePence,
      guestFeePence,
      defaultPitchCostPence,
      pitchSplitRoundUpPence,
      debtAlertThresholdPence,
      bankAccountName:
        String(formData.get("bankAccountName") ?? "").trim() || null,
      bankSortCode: String(formData.get("bankSortCode") ?? "").trim() || null,
      bankAccountNumber:
        String(formData.get("bankAccountNumber") ?? "").trim() || null,
      paymentLinkUrl:
        String(formData.get("paymentLinkUrl") ?? "").trim() || null,
    },
  });

  revalidateFinances(teamSlug);
  return { success: "Fee policy and payment details saved!" };
}

/**
 * Post / reconcile Match Fees for a fixture in exact integer pence,
 * storing finalized startingSlot & positionGroup on AppearanceStat,
 * and automatically voiding/reassigning any pending match fees for swapped-out no-shows!
 */
export async function postFixtureMatchFeesAction(payload: {
  teamId: string;
  teamSlug: string;
  fixtureId: string;
  modeUsed: MatchFeeMode;
  applyNoShowFines: boolean;
  entries: Array<{
    squadMemberId: string;
    appearanceType: AppearanceType;
    startingSlot: string;
    amountPence: number;
    reason: string;
  }>;
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isTreasurer) {
    return { error: "Only Managers or Treasurers can post match fees." };
  }

  const fixture = await verifyFixtureBelongsToTeam(
    payload.fixtureId,
    payload.teamId
  );
  if (!fixture) {
    return { error: "Fixture not found on this team." };
  }

  const validMemberIds = await filterMemberIdsBelongingToTeam(
    payload.entries.map((e) => e.squadMemberId),
    payload.teamId
  );
  const safeEntries = payload.entries.filter((e) =>
    validMemberIds.has(e.squadMemberId)
  );

  const existingMatchFees = await prisma.ledgerEntry.findMany({
    where: {
      teamId: payload.teamId,
      fixtureId: payload.fixtureId,
      category: "MATCH_FEE",
      status: "POSTED",
    },
  });

  const defaultNoShowFine = payload.applyNoShowFines
    ? await prisma.fineTariff.findFirst({
        where: { teamId: payload.teamId, isNoShowDefault: true },
      })
    : null;

  const existingFeeByMember = new Map(
    existingMatchFees
      .filter((e) => e.squadMemberId)
      .map((e) => [e.squadMemberId!, e])
  );

  const submittedMemberIds = new Set(
    safeEntries.map((e) => e.squadMemberId)
  );

  await prisma.$transaction(async (tx) => {
    // 1. Void match fees for anyone removed from the match sheet entirely
    for (const oldEntry of existingMatchFees) {
      if (
        oldEntry.squadMemberId &&
        !submittedMemberIds.has(oldEntry.squadMemberId)
      ) {
        await tx.ledgerEntry.update({
          where: { id: oldEntry.id },
          data: {
            status: "VOIDED",
            voidReason: "Removed from finalized matchday appearances",
          },
        });
      }
    }

    // 2. Process each appearance row
    let lastVoidedNoShowEntryId: string | null = null;

    // First handle NO_SHOWs so we can link reassigned replacement fees!
    for (const item of safeEntries.filter(
      (e) => e.appearanceType === "NO_SHOW"
    )) {
      const prevFee = existingFeeByMember.get(item.squadMemberId);
      if (prevFee) {
        await tx.ledgerEntry.update({
          where: { id: prevFee.id },
          data: {
            status: "VOIDED",
            voidReason: "Player marked No-Show (match fee voided)",
          },
        });
        lastVoidedNoShowEntryId = prevFee.id;
      }

      await tx.appearanceStat.upsert({
        where: {
          fixtureId_squadMemberId: {
            fixtureId: payload.fixtureId,
            squadMemberId: item.squadMemberId,
          },
        },
        update: {
          appearanceType: "NO_SHOW",
          startingSlot: null,
          positionGroup: null,
          matchFeeEntryId: null,
        },
        create: {
          fixtureId: payload.fixtureId,
          squadMemberId: item.squadMemberId,
          appearanceType: "NO_SHOW",
        },
      });

      if (payload.applyNoShowFines && defaultNoShowFine) {
        const alreadyFined = await tx.ledgerEntry.findFirst({
          where: {
            teamId: payload.teamId,
            fixtureId: payload.fixtureId,
            squadMemberId: item.squadMemberId,
            category: "FINE",
            fineTariffId: defaultNoShowFine.id,
            status: "POSTED",
          },
        });
        if (!alreadyFined) {
          await tx.ledgerEntry.create({
            data: {
              teamId: payload.teamId,
              squadMemberId: item.squadMemberId,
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

    // Now handle active appearances (STARTER, SUB_PLAYED, UNUSED_SUB)
    for (const item of safeEntries.filter(
      (e) => e.appearanceType !== "NO_SHOW"
    )) {
      const safePence = Math.max(0, Math.trunc(item.amountPence));
      const slot = item.startingSlot.trim() || "CM";
      const posGroup = derivePositionGroup(slot);
      const prevFee = existingFeeByMember.get(item.squadMemberId);

      let activeFeeEntryId: string | null = null;

      if (prevFee && prevFee.amountPence === safePence && safePence > 0) {
        activeFeeEntryId = prevFee.id;
      } else {
        if (prevFee) {
          await tx.ledgerEntry.update({
            where: { id: prevFee.id },
            data: {
              status: "VOIDED",
              voidReason: "Superseded by updated match fee calculation",
            },
          });
        }
        if (safePence > 0) {
          const createdFee = await tx.ledgerEntry.create({
            data: {
              teamId: payload.teamId,
              squadMemberId: item.squadMemberId,
              fixtureId: payload.fixtureId,
              kind: "CHARGE",
              category: "MATCH_FEE",
              status: "POSTED",
              amountPence: safePence,
              title: `Match Fee vs ${fixture.opponent} (${item.appearanceType.replace(
                "_",
                " "
              )})`,
              note: item.reason,
              reassignedFromEntryId: !prevFee ? lastVoidedNoShowEntryId : null,
            },
          });
          activeFeeEntryId = createdFee.id;
        }
      }

      await tx.appearanceStat.upsert({
        where: {
          fixtureId_squadMemberId: {
            fixtureId: payload.fixtureId,
            squadMemberId: item.squadMemberId,
          },
        },
        update: {
          appearanceType: item.appearanceType,
          startingSlot: slot,
          positionGroup: posGroup,
          matchFeeEntryId: activeFeeEntryId,
        },
        create: {
          fixtureId: payload.fixtureId,
          squadMemberId: item.squadMemberId,
          appearanceType: item.appearanceType,
          startingSlot: slot,
          positionGroup: posGroup,
          minutesPlayed:
            item.appearanceType === "STARTER"
              ? 90
              : item.appearanceType === "SUB_PLAYED"
              ? 30
              : 0,
          matchFeeEntryId: activeFeeEntryId,
        },
      });
    }
  });

  revalidateFinances(payload.teamSlug, payload.fixtureId);
  return {
    success:
      "Match fees posted and reconciled! Any prepaid player wallet credits were drawn down automatically.",
  };
}

/**
 * Create a new Fixed Season Signing-On Sub Tier (stored strictly in integer pence).
 */
export async function createSeasonSubTierAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const seasonId = String(formData.get("seasonId") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isTreasurer) {
    return { error: "Only Managers or Treasurers can configure season sub tiers." };
  }

  const name = String(formData.get("name") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const exemptWeeklyMatchFee = formData.get("exemptWeeklyMatchFee") === "on";

  if (!name || !seasonId) {
    return { error: "Tier name is required." };
  }

  const season = await verifySeasonBelongsToTeam(seasonId, teamId);
  if (!season) {
    return { error: "Season does not belong to this team." };
  }

  let amountPence = 0;
  try {
    amountPence = Math.max(
      0,
      parsePoundsToPence(String(formData.get("amountPounds") ?? "0"))
    );
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Invalid tier amount." };
  }

  await prisma.seasonSubTier.create({
    data: {
      seasonId,
      name,
      description,
      amountPence,
      exemptWeeklyMatchFee,
    },
  });

  revalidateFinances(teamSlug);
  return { success: `Added signing-on tier "${name}".` };
}

/**
 * Inline edit an existing Season Signing-On Sub Tier (name, exact pence amount, description, exemption).
 */
export async function updateSeasonSubTierAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const tierId = String(formData.get("tierId") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isTreasurer) {
    throw new Error("Only Managers or Treasurers can edit season sub tiers.");
  }

  const tier = await verifySubTierBelongsToTeam(tierId, teamId);
  if (!tier) {
    throw new Error("Signing-on tier does not belong to this team.");
  }

  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;

  const description = String(formData.get("description") ?? "").trim() || null;
  const exemptWeeklyMatchFee = formData.get("exemptWeeklyMatchFee") === "on";
  const amountPence = Math.max(
    0,
    parsePoundsToPence(String(formData.get("amountPounds") ?? "0"))
  );

  await prisma.seasonSubTier.update({
    where: { id: tierId },
    data: {
      name,
      description,
      amountPence,
      exemptWeeklyMatchFee,
    },
  });

  revalidateFinances(teamSlug);
}

/**
 * Delete a Season Signing-On Sub Tier (unassigns any squad members referencing it via SetNull).
 */
export async function deleteSeasonSubTierAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const tierId = String(formData.get("tierId") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isTreasurer) {
    throw new Error("Only Managers or Treasurers can delete season sub tiers.");
  }

  const tier = await verifySubTierBelongsToTeam(tierId, teamId);
  if (!tier) {
    throw new Error("Signing-on tier does not belong to this team.");
  }

  await prisma.seasonSubTier.delete({
    where: { id: tierId },
  });

  revalidateFinances(teamSlug);
}

/**
 * Bulk-post signing-on season sub charges for all assigned squad members in the active season
 * who have not yet been charged a POSTED SEASON_SUB entry for this season.
 */
export async function bulkPostSeasonSubsAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const seasonId = String(formData.get("seasonId") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isTreasurer) {
    throw new Error("Only Managers or Treasurers can post season subs.");
  }

  const season = await verifySeasonBelongsToTeam(seasonId, teamId);
  if (!season) {
    throw new Error("Season does not belong to this team.");
  }

  const squadWithTiers = await prisma.squadMember.findMany({
    where: {
      teamId,
      memberType: "SQUAD",
      isActive: true,
      seasonSubTierId: { not: null },
    },
    include: { seasonSubTier: true },
  });

  const existingSubCharges = await prisma.ledgerEntry.findMany({
    where: {
      teamId,
      seasonId,
      category: "SEASON_SUB",
      status: "POSTED",
    },
    select: { squadMemberId: true },
  });

  const alreadyBilledIds = new Set(
    existingSubCharges
      .map((e) => e.squadMemberId)
      .filter((id): id is string => Boolean(id))
  );

  const toCreate = squadWithTiers
    .filter(
      (m) =>
        m.seasonSubTier &&
        m.seasonSubTier.amountPence > 0 &&
        !alreadyBilledIds.has(m.id)
    )
    .map((m) => ({
      teamId,
      squadMemberId: m.id,
      seasonId,
      kind: "CHARGE" as const,
      category: "SEASON_SUB" as const,
      status: "POSTED" as const,
      amountPence: m.seasonSubTier!.amountPence,
      title: `${m.seasonSubTier!.name} Signing-On Sub`,
    }));

  if (toCreate.length > 0) {
    await prisma.ledgerEntry.createMany({ data: toCreate });
  }

  revalidateFinances(teamSlug);
}

/**
 * Customisable Fine Tariff management + Rapid Post-Match "Dump Fines" batch action
 * (accessible to both Managers AND delegated Fine Masters!).
 */
export async function createFineTariffAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const access = await getUserTeamAccess(user.id, teamId);

  if (!access?.isFineMaster) {
    return { error: "Only Managers or Fine Masters can edit the Fine Tariff." };
  }

  const title = String(formData.get("title") ?? "").trim();
  const description = String(formData.get("description") ?? "").trim() || null;
  const isNoShowDefault = formData.get("isNoShowDefault") === "on";

  if (!title) {
    return { error: "Offence name is required." };
  }

  let amountPence = 0;
  try {
    amountPence = parsePoundsToPence(String(formData.get("amountPounds") ?? ""));
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Invalid fine amount." };
  }

  if (amountPence <= 0) {
    return { error: "Fine amount must be greater than £0.00." };
  }

  if (isNoShowDefault) {
    await prisma.fineTariff.updateMany({
      where: { teamId },
      data: { isNoShowDefault: false },
    });
  }

  await prisma.fineTariff.create({
    data: {
      teamId,
      title,
      description,
      amountPence,
      isNoShowDefault,
    },
  });

  revalidateFinances(teamSlug);
  return { success: `Added fine "${title}" to tariff!` };
}

export async function deleteFineTariffAction(formData: FormData) {
  const user = await requireUser();
  const teamId = String(formData.get("teamId") ?? "");
  const teamSlug = String(formData.get("teamSlug") ?? "");
  const tariffId = String(formData.get("tariffId") ?? "");

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isFineMaster) {
    throw new Error("Only Managers or Fine Masters can delete fine tariffs.");
  }

  await prisma.fineTariff.deleteMany({ where: { id: tariffId, teamId } });
  revalidateFinances(teamSlug);
}

export async function dumpFinesBatchAction(payload: {
  teamId: string;
  teamSlug: string;
  fixtureId: string | null;
  memberIds: string[];
  items: Array<{
    fineTariffId: string | null;
    title: string;
    unitAmountPence: number;
    quantity: number;
  }>;
  note: string | null;
}) {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, payload.teamId);
  if (!access?.isFineMaster) {
    return { error: "Only Managers or the Fine Master can dump fines." };
  }

  if (payload.memberIds.length === 0) {
    return { error: "Tap at least one player to fine." };
  }

  const validItems = payload.items.filter(
    (i) => i.quantity > 0 && Math.trunc(i.unitAmountPence) > 0
  );
  if (validItems.length === 0) {
    return {
      error: "Select at least one offence from the Fine Tariff (or custom fine).",
    };
  }

  if (payload.fixtureId) {
    const validFx = await verifyFixtureBelongsToTeam(
      payload.fixtureId,
      payload.teamId
    );
    if (!validFx) {
      return { error: "Selected fixture does not belong to this team." };
    }
  }

  const validMemberIds = await filterMemberIdsBelongingToTeam(
    payload.memberIds,
    payload.teamId
  );
  const safeMemberIds = Array.from(validMemberIds);
  if (safeMemberIds.length === 0) {
    return { error: "No valid squad players selected for this team." };
  }

  const teamTariffs = await prisma.fineTariff.findMany({
    where: { teamId: payload.teamId },
    select: { id: true },
  });
  const validTariffIds = new Set(teamTariffs.map((t) => t.id));

  const rowsToInsert = [];
  for (const memberId of safeMemberIds) {
    for (const item of validItems) {
      const qty = Math.max(1, Math.trunc(item.quantity));
      const totalPence = Math.trunc(item.unitAmountPence) * qty;
      const safeTariffId =
        item.fineTariffId && validTariffIds.has(item.fineTariffId)
          ? item.fineTariffId
          : null;
      rowsToInsert.push({
        teamId: payload.teamId,
        squadMemberId: memberId,
        fixtureId: payload.fixtureId || null,
        fineTariffId: safeTariffId,
        kind: "CHARGE" as const,
        category: "FINE" as const,
        status: "POSTED" as const,
        amountPence: totalPence,
        title:
          qty > 1
            ? `Fine: ${item.title} (x${qty})`
            : `Fine: ${item.title}`,
        note: payload.note?.trim() || null,
      });
    }
  }

  await prisma.ledgerEntry.createMany({ data: rowsToInsert });
  revalidateFinances(payload.teamSlug, payload.fixtureId);

  return {
    success: `Dumped ${rowsToInsert.length} fine charge${
      rowsToInsert.length === 1 ? "" : "s"
    } onto the ledger!`,
  };
}
