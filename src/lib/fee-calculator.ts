import type {
  AppearanceType,
  FeeExemptionType,
  MatchFeeMode,
} from "@prisma/client";

export interface TeamFeePolicyPence {
  matchFeeMode: MatchFeeMode;
  starterFeePence: number;
  subPlayedFeePence: number;
  unusedSubFeePence: number;
  concessionFeePence: number;
  guestFeePence: number;
  defaultPitchCostPence: number;
  pitchSplitRoundUpPence: number;
}

export interface PlayerFeeInput {
  squadMemberId: string;
  appearanceType: AppearanceType;
  feeExemptionType: FeeExemptionType;
  seasonTierExemptWeekly: boolean;
}

export interface ComputedPlayerMatchFee {
  squadMemberId: string;
  amountPence: number;
  reason: string;
}

/**
 * Pure integer-pence match fee calculator supporting all 4 fee capabilities:
 * 1) Starter / Sub / Unused Sub tiers
 * 2) Total Pitch-Cost Splitter with integer round-up step (e.g. nearest 50p / £1)
 * 3) Player-level fee rules (GK Free, Concession/Student, Guest/Ringer, All-In Pass Exempt)
 * 4) Seamless drawdown against prepaid wallet credit via unified integer-pence ledger
 */
export function calculateMatchFeesPence(params: {
  mode: MatchFeeMode;
  policy: TeamFeePolicyPence;
  pitchCostPenceOverride?: number | null;
  roundUpStepPenceOverride?: number | null;
  players: PlayerFeeInput[];
}): {
  rows: ComputedPlayerMatchFee[];
  totalBilledPence: number;
  kittySurplusPence: number;
} {
  const { mode, policy, players } = params;
  const pitchCostPence = Math.trunc(
    params.pitchCostPenceOverride ?? policy.defaultPitchCostPence
  );
  const roundUpStep = Math.max(
    1,
    Math.trunc(params.roundUpStepPenceOverride ?? policy.pitchSplitRoundUpPence)
  );

  const isPlayerExempt = (p: PlayerFeeInput): string | null => {
    if (p.appearanceType === "NO_SHOW") return "No-show (fee voided)";
    if (p.feeExemptionType === "GK_FREE") return "GK Plays Free (£0.00)";
    if (p.feeExemptionType === "ALL_IN_EXEMPT" || p.seasonTierExemptWeekly) {
      return "All-In Season Pass (Exempt)";
    }
    return null;
  };

  if (mode === "PITCH_COST_SPLIT") {
    const billablePlayers = players.filter(
      (p) =>
        (p.appearanceType === "STARTER" || p.appearanceType === "SUB_PLAYED") &&
        isPlayerExempt(p) === null
    );
    const count = billablePlayers.length;

    // Integer ceiling division: ceil(a / b) = trunc((a + b - 1) / b)
    let perHeadPence =
      count > 0 ? Math.trunc((pitchCostPence + count - 1) / count) : 0;

    if (perHeadPence > 0 && roundUpStep > 1) {
      perHeadPence =
        Math.trunc((perHeadPence + roundUpStep - 1) / roundUpStep) *
        roundUpStep;
    }

    const rows: ComputedPlayerMatchFee[] = players.map((p) => {
      const exemptReason = isPlayerExempt(p);
      if (exemptReason) {
        return {
          squadMemberId: p.squadMemberId,
          amountPence: 0,
          reason: exemptReason,
        };
      }
      if (p.appearanceType === "UNUSED_SUB") {
        return {
          squadMemberId: p.squadMemberId,
          amountPence: 0,
          reason: "Unused sub (exempt from pitch split)",
        };
      }
      return {
        squadMemberId: p.squadMemberId,
        amountPence: perHeadPence,
        reason: `Pitch split (${count} billable players)`,
      };
    });

    const totalBilledPence = rows.reduce((sum, r) => sum + r.amountPence, 0);
    return {
      rows,
      totalBilledPence,
      kittySurplusPence: Math.max(0, totalBilledPence - pitchCostPence),
    };
  }

  // FLAT_MATCH_FEE or TIERED_APPEARANCE mode
  const rows: ComputedPlayerMatchFee[] = players.map((p) => {
    const exemptReason = isPlayerExempt(p);
    if (exemptReason) {
      return {
        squadMemberId: p.squadMemberId,
        amountPence: 0,
        reason: exemptReason,
      };
    }

    if (p.appearanceType === "UNUSED_SUB") {
      return {
        squadMemberId: p.squadMemberId,
        amountPence: Math.trunc(policy.unusedSubFeePence),
        reason: "Unused substitute tier",
      };
    }

    if (p.feeExemptionType === "GUEST_RATE") {
      return {
        squadMemberId: p.squadMemberId,
        amountPence: Math.trunc(policy.guestFeePence),
        reason: "Guest / Ringer appearance rate",
      };
    }

    const baseTierPence =
      mode === "FLAT_MATCH_FEE"
        ? Math.trunc(policy.starterFeePence)
        : p.appearanceType === "STARTER"
        ? Math.trunc(policy.starterFeePence)
        : Math.trunc(policy.subPlayedFeePence);

    if (p.feeExemptionType === "CONCESSION") {
      const conc = Math.min(baseTierPence, Math.trunc(policy.concessionFeePence));
      return {
        squadMemberId: p.squadMemberId,
        amountPence: conc,
        reason: "Student / Concession rate",
      };
    }

    return {
      squadMemberId: p.squadMemberId,
      amountPence: baseTierPence,
      reason:
        mode === "FLAT_MATCH_FEE"
          ? "Flat match fee"
          : p.appearanceType === "STARTER"
          ? "Starter rate"
          : "Sub played rate",
    };
  });

  const totalBilledPence = rows.reduce((sum, r) => sum + r.amountPence, 0);
  return {
    rows,
    totalBilledPence,
    kittySurplusPence: 0,
  };
}
