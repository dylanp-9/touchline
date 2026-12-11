/**
 * Pure integer-pence monetary utilities.
 * RULE: All monetary values in DB, API, and state are integer pence (e.g. £7.50 === 750).
 * Never store or compute currency with floating-point numbers.
 */

export function formatPence(pence: number): string {
  const safe = Math.trunc(pence);
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const pounds = Math.trunc(abs / 100);
  const remPence = abs % 100;
  return `${sign}£${pounds.toLocaleString("en-GB")}.${String(remPence).padStart(2, "0")}`;
}

export function formatPlayerBalance(balancePence: number): {
  formatted: string;
  label: string;
  state: "CREDIT" | "OWES" | "SETTLED";
} {
  const safe = Math.trunc(balancePence);
  if (safe > 0) {
    return {
      formatted: `+${formatPence(safe)}`,
      label: `${formatPence(safe)} credit`,
      state: "CREDIT",
    };
  }
  if (safe < 0) {
    return {
      formatted: `-${formatPence(Math.abs(safe))}`,
      label: `Owes ${formatPence(Math.abs(safe))}`,
      state: "OWES",
    };
  }
  return {
    formatted: "£0.00",
    label: "Settled",
    state: "SETTLED",
  };
}

/**
 * Parses a user-entered GBP string (e.g. "7", "7.5", "7.50", "£60.00") into exact integer pence
 * using string arithmetic (zero float rounding error).
 */
export function parsePoundsToPence(raw: string): number {
  const cleaned = raw.trim().replace(/[£,\s]/g, "");
  if (!cleaned) return 0;

  const negative = cleaned.startsWith("-");
  const unsigned = cleaned.replace(/^[+-]/, "");
  if (!/^\d+(\.\d{0,2})?$/.test(unsigned)) {
    throw new Error(`Invalid GBP amount: "${raw}"`);
  }

  const [wholePart, fracPart = ""] = unsigned.split(".");
  const pounds = parseInt(wholePart || "0", 10);
  const pence = parseInt(fracPart.padEnd(2, "0").slice(0, 2) || "0", 10);
  const total = pounds * 100 + pence;
  return negative ? -total : total;
}

export function penceToInputPounds(pence: number): string {
  const safe = Math.trunc(pence);
  const abs = Math.abs(safe);
  const pounds = Math.trunc(abs / 100);
  const rem = abs % 100;
  const sign = safe < 0 ? "-" : "";
  return `${sign}${pounds}.${String(rem).padStart(2, "0")}`;
}

export interface MinimalLedgerEntry {
  squadMemberId: string | null;
  kind: "CHARGE" | "PAYMENT" | "TEAM_INCOME" | "EXPENSE";
  status: "POSTED" | "PENDING_VERIFICATION" | "VOIDED";
  amountPence: number;
}

export function computeLedgerBalances(entries: MinimalLedgerEntry[]) {
  const playerBalancesPence = new Map<string, number>();
  let teamCashInHandPence = 0;
  let pendingVerificationPence = 0;

  for (const entry of entries) {
    const amt = Math.trunc(entry.amountPence);
    if (entry.status === "VOIDED") continue;

    if (entry.status === "PENDING_VERIFICATION") {
      if (entry.kind === "PAYMENT") {
        pendingVerificationPence += amt;
      }
      continue;
    }

    // status === "POSTED"
    if (entry.kind === "CHARGE" && entry.squadMemberId) {
      const prev = playerBalancesPence.get(entry.squadMemberId) ?? 0;
      playerBalancesPence.set(entry.squadMemberId, prev - amt);
    } else if (entry.kind === "PAYMENT") {
      teamCashInHandPence += amt;
      if (entry.squadMemberId) {
        const prev = playerBalancesPence.get(entry.squadMemberId) ?? 0;
        playerBalancesPence.set(entry.squadMemberId, prev + amt);
      }
    } else if (entry.kind === "TEAM_INCOME") {
      teamCashInHandPence += amt;
    } else if (entry.kind === "EXPENSE") {
      teamCashInHandPence -= amt;
    }
  }

  let totalOwedBySquadPence = 0;
  let totalPrepaidCreditPence = 0;
  for (const bal of playerBalancesPence.values()) {
    if (bal < 0) totalOwedBySquadPence += Math.abs(bal);
    if (bal > 0) totalPrepaidCreditPence += bal;
  }

  return {
    teamCashInHandPence,
    totalOwedBySquadPence,
    totalPrepaidCreditPence,
    pendingVerificationPence,
    playerBalancesPence,
  };
}
