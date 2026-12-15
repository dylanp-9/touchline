"use client";

import React, { useActionState, useState } from "react";
import {
  Wallet,
  Coins,
  Gavel,
  Receipt,
  CreditCard,
  Check,
  X,
  MessageCircle,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  Calculator,
  Ban,
  Pencil,
  Trash2,
} from "lucide-react";
import {
  bulkPostSeasonSubsAction,
  createSeasonSubTierAction,
  deleteSeasonSubTierAction,
  logTeamPotExpenseOrIncomeAction,
  recordTreasurerPaymentAction,
  submitPlayerPaymentClaimAction,
  updateSeasonSubTierAction,
  updateTeamPaymentSettingsAction,
  verifyPendingPaymentAction,
  voidLedgerEntryAction,
} from "@/app/actions/finances";
import {
  MatchFeeSheetPanel,
  type MatchFeeFixtureData,
  type MatchFeeSquadMemberInfo,
} from "@/components/MatchFeeSheetPanel";
import {
  DumpFinesMatrixPanel,
  type FineTariffItem,
} from "@/components/DumpFinesMatrixPanel";
import type { TeamFeePolicyPence } from "@/lib/fee-calculator";
import {
  formatPence,
  formatPlayerBalance,
  parsePoundsToPence,
  penceToInputPounds,
} from "@/lib/money";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import type {
  KitPattern,
  LedgerCategory,
  LedgerEntryKind,
  LedgerStatus,
} from "@prisma/client";

export interface LedgerHistoryItem {
  id: string;
  squadMemberId: string | null;
  memberName: string | null;
  kind: LedgerEntryKind;
  category: LedgerCategory;
  status: LedgerStatus;
  amountPence: number;
  title: string;
  note: string | null;
  paymentProvider: string | null;
  paymentReference: string | null;
  occurredIso: string;
}

export interface SubTierSummary {
  id: string;
  name: string;
  description: string | null;
  amountPence: number;
  exemptWeeklyMatchFee: boolean;
  assignedCount: number;
  unbilledCount: number;
}

type FinanceSubTab =
  | "balances"
  | "match-fees"
  | "fines"
  | "season-subs"
  | "expenses-settings";

export function FinancesHubClient({
  teamId,
  teamSlug,
  teamName,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  activeSeasonId,
  activeSeasonName,
  bankDetails,
  policy,
  debtAlertThresholdPence,
  potSummary,
  categorySummaryPence,
  squad,
  fixtures,
  initialFixtureId,
  initialTab,
  fineTariffs,
  subTiers,
  ledgerHistory,
  myMemberId,
  isTreasurer,
  isFineMaster,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  activeSeasonId: string | null;
  activeSeasonName: string | null;
  bankDetails: {
    bankAccountName: string | null;
    bankSortCode: string | null;
    bankAccountNumber: string | null;
    paymentLinkUrl: string | null;
  };
  policy: TeamFeePolicyPence;
  debtAlertThresholdPence: number;
  potSummary: {
    teamCashInHandPence: number;
    totalOwedBySquadPence: number;
    totalPrepaidCreditPence: number;
    pendingVerificationPence: number;
  };
  categorySummaryPence: {
    matchFeesBilled: number;
    seasonSubsBilled: number;
    finesBilled: number;
    expensesSpent: number;
  };
  squad: MatchFeeSquadMemberInfo[];
  fixtures: MatchFeeFixtureData[];
  initialFixtureId: string | null;
  initialTab?: string | null;
  fineTariffs: FineTariffItem[];
  subTiers: SubTierSummary[];
  ledgerHistory: LedgerHistoryItem[];
  myMemberId: string | null;
  isTreasurer: boolean;
  isFineMaster: boolean;
}) {
  const validTabs: FinanceSubTab[] = [
    "balances",
    "match-fees",
    "fines",
    "season-subs",
    "expenses-settings",
  ];
  const resolvedInitialTab: FinanceSubTab = !isTreasurer
    ? initialTab === "fines" && isFineMaster
      ? "fines"
      : "balances"
    : initialTab && validTabs.includes(initialTab as FinanceSubTab)
    ? (initialTab as FinanceSubTab)
    : initialFixtureId
    ? "match-fees"
    : "balances";
  const [activeTab, setActiveTab] = useState<FinanceSubTab>(resolvedInitialTab);
  const [copiedDebtChase, setCopiedDebtChase] = useState(false);
  const [showSelfPayForm, setShowSelfPayForm] = useState(false);

  const [playerClaimState, playerClaimAction, isClaiming] = useActionState(
    submitPlayerPaymentClaimAction,
    null
  );
  const [treasurerPayState, treasurerPayAction, isRecordingPay] =
    useActionState(recordTreasurerPaymentAction, null);
  const [expenseState, expenseAction, isLoggingExpense] = useActionState(
    logTeamPotExpenseOrIncomeAction,
    null
  );
  const [settingsState, settingsAction, isSavingSettings] = useActionState(
    updateTeamPaymentSettingsAction,
    null
  );
  const [tierState, addTierAction, isAddingTier] = useActionState(
    createSeasonSubTierAction,
    null
  );

  // Quick Season Budget Split Calculator state (pure integer pence!)
  const [calcBudgetPounds, setCalcBudgetPounds] = useState("1200.00");
  const [calcHeadcount, setCalcHeadcount] = useState(
    Math.max(1, squad.length)
  );
  const [editingTierId, setEditingTierId] = useState<string | null>(null);
  const [newTierAmountDraft, setNewTierAmountDraft] = useState("");

  let calcPerHeadPence = 0;
  try {
    const budgetPence = Math.max(0, parsePoundsToPence(calcBudgetPounds));
    const heads = Math.max(1, Math.trunc(calcHeadcount));
    calcPerHeadPence = Math.trunc((budgetPence + heads - 1) / heads);
  } catch {
    calcPerHeadPence = 0;
  }

  const pendingPayments = ledgerHistory.filter(
    (e) => e.status === "PENDING_VERIFICATION"
  );

  const mySquadRow = squad.find((m) => m.id === myMemberId) ?? null;
  const myBal = formatPlayerBalance(mySquadRow?.balancePence ?? 0);
  const isMyAccountSettled = (mySquadRow?.balancePence ?? 0) === 0;

  const defaultNoShowTariff =
    fineTariffs.find((t) => t.isNoShowDefault) ?? null;

  const handleCopyDebtChaseSheet = async () => {
    const debtors = [...squad]
      .filter((m) => m.balancePence < 0)
      .sort((a, b) => a.balancePence - b.balancePence);

    if (debtors.length === 0) return;

    const lines = debtors.map(
      (d) => `• ${d.displayName}: ${formatPence(Math.abs(d.balancePence))}`
    );
    const payInstructions = [
      bankDetails.paymentLinkUrl ? `🔗 Pay Link: ${bankDetails.paymentLinkUrl}` : "",
      bankDetails.bankSortCode && bankDetails.bankAccountNumber
        ? `🏦 Bank: ${bankDetails.bankAccountName ?? teamName} | ${
            bankDetails.bankSortCode
          } | ${bankDetails.bankAccountNumber}`
        : "",
    ]
      .filter(Boolean)
      .join("\n");

    const msg =
      `💷 ${teamName} — Match Fees, Subs & Fines Update\n\n` +
      lines.join("\n") +
      (payInstructions ? `\n\n${payInstructions}` : "") +
      `\n\nPlease settle up and tap "I've Paid" in Touchline!`;

    try {
      await navigator.clipboard.writeText(msg);
      setCopiedDebtChase(true);
      setTimeout(() => setCopiedDebtChase(false), 2200);
    } catch {
      // clipboard fallback
    }
  };

  const totalUnbilledSeasonSubs = subTiers.reduce(
    (s, t) => s + t.unbilledCount,
    0
  );

  return (
    <div className="space-y-6">
      {/* Top KPI Cards: Full Unified Team Pot for Managers/Treasurers; ONLY Amount Owed + Fine Pot for Non-Managers */}
      {isTreasurer ? (
        <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
          <div className="rounded-2xl border border-team-accent/35 bg-gradient-to-br from-team-primary/20 via-slate-900 to-slate-900 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-300 sm:text-xs">
              <span className="truncate">Unified Team Pot</span>
              <Wallet className="h-3.5 w-3.5 shrink-0 text-team-text sm:h-4 sm:w-4" />
            </div>
            <div className="num mt-1.5 text-xl font-black text-white sm:mt-2 sm:text-3xl">
              {formatPence(potSummary.teamCashInHandPence)}
            </div>
            <div className="mt-1 hidden text-[11px] text-slate-400 sm:block">
              Confirmed inflows minus{" "}
              {formatPence(categorySummaryPence.expensesSpent)} expenses
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-400 sm:text-xs">
              <span className="truncate">Total Owed</span>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400 sm:h-4 sm:w-4" />
            </div>
            <div className="num mt-1.5 text-xl font-extrabold text-rose-400 sm:mt-2 sm:text-2xl">
              {formatPence(potSummary.totalOwedBySquadPence)}
            </div>
            <div className="mt-1 text-[10px] text-slate-500 sm:text-[11px]">
              {squad.filter((m) => m.balancePence < 0).length} player(s) owing
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-400 sm:text-xs">
              <span className="truncate">Wallet Credits</span>
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400 sm:h-4 sm:w-4" />
            </div>
            <div className="num mt-1.5 text-xl font-extrabold text-emerald-400 sm:mt-2 sm:text-2xl">
              {formatPence(potSummary.totalPrepaidCreditPence)}
            </div>
            <div className="mt-1 hidden text-[11px] text-slate-500 sm:block">
              Auto-deducts weekly match fees & fines
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-slate-400 sm:text-xs">
              <span className="truncate">Billed Breakdown</span>
              <Coins className="h-3.5 w-3.5 shrink-0 text-amber-400 sm:h-4 sm:w-4" />
            </div>
            <div className="mt-1.5 space-y-0.5 text-[11px] text-slate-300 sm:mt-2 sm:text-xs">
              <div className="flex justify-between gap-1">
                <span>Fees:</span>
                <strong className="num text-white">
                  {formatPence(categorySummaryPence.matchFeesBilled)}
                </strong>
              </div>
              <div className="flex justify-between gap-1">
                <span>Subs:</span>
                <strong className="num text-white">
                  {formatPence(categorySummaryPence.seasonSubsBilled)}
                </strong>
              </div>
              <div className="flex justify-between gap-1">
                <span>Fines:</span>
                <strong className="num text-purple-300">
                  {formatPence(categorySummaryPence.finesBilled)}
                </strong>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-team-accent/35 bg-gradient-to-br from-team-primary/20 via-slate-900 to-slate-900 p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-300">
              <span>Your Amount Owed / Balance</span>
              <Wallet className="h-4 w-4 text-team-text" />
            </div>
            <div
              className={`mt-2 text-3xl font-black ${
                myBal.state === "CREDIT"
                  ? "text-emerald-400"
                  : myBal.state === "OWES"
                  ? "text-rose-400"
                  : "text-white"
              }`}
            >
              {myBal.formatted}
            </div>
            <div className="mt-1 text-xs text-slate-400">{myBal.label}</div>
          </div>

          <div className="rounded-2xl border border-rose-500/35 bg-gradient-to-br from-rose-950/25 via-slate-900 to-slate-900 p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-rose-300">
              <span>Total Owed by Squad</span>
              <AlertTriangle className="h-4 w-4 text-rose-400" />
            </div>
            <div className="mt-2 text-3xl font-black text-rose-400">
              {formatPence(potSummary.totalOwedBySquadPence)}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              {squad.filter((m) => m.balancePence < 0).length} player(s) owing
              money
            </div>
          </div>

          <div className="rounded-2xl border border-purple-500/35 bg-gradient-to-br from-purple-950/30 via-slate-900 to-slate-900 p-5">
            <div className="flex items-center justify-between text-xs font-semibold text-purple-300">
              <span>Team Fine Pot</span>
              <Gavel className="h-4 w-4 text-purple-400" />
            </div>
            <div className="mt-2 text-3xl font-black text-purple-200">
              {formatPence(categorySummaryPence.finesBilled)}
            </div>
            <div className="mt-1 text-xs text-slate-400">
              Total squad fines accumulated in the fine pot
            </div>
          </div>
        </div>
      )}

      {/* Sub-Navigation Pills */}
      {(isTreasurer || isFineMaster) && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-slate-800 bg-slate-900/80 p-2">
          {(isTreasurer
            ? ([
                [
                  "balances",
                  `Balances & Payments${
                    pendingPayments.length > 0
                      ? ` (${pendingPayments.length})`
                      : ""
                  }`,
                  CreditCard,
                ],
                ["match-fees", "Match Fees", Coins],
                ["fines", "Fines & Tariff", Gavel],
                ["season-subs", "Season Sub Tiers", Sparkles],
                ["expenses-settings", "Expenses, Ledger & Settings", Receipt],
              ] as const)
            : ([
                ["balances", "My Balance & Fine Pot", CreditCard],
                ["fines", "Fines & Tariff", Gavel],
              ] as const)
          ).map(([key, lbl, Icon]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition ${
                  active
                    ? "bg-team-accent text-team-ink shadow"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {lbl}
              </button>
            );
          })}
        </div>
      )}

      {/* TAB 1: BALANCES, PAYMENTS & PREPAID WALLETS */}
      {activeTab === "balances" && (
        <div className="space-y-6">
          {/* Pending "I've Paid" Verification Queue (Treasurer / Manager) */}
          {isTreasurer && pendingPayments.length > 0 && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-950/20 p-5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-amber-300">
                Pending Payment Verifications ({pendingPayments.length})
              </h2>
              <div className="mt-3 space-y-2.5">
                {pendingPayments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/85 p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">
                        {p.memberName ?? "Player"} •{" "}
                        <span className="text-emerald-400">
                          {formatPence(p.amountPence)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {p.title}
                        {p.paymentReference
                          ? ` • Ref: "${p.paymentReference}"`
                          : ""}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <form action={verifyPendingPaymentAction}>
                        <input type="hidden" name="teamId" value={teamId} />
                        <input type="hidden" name="teamSlug" value={teamSlug} />
                        <input type="hidden" name="entryId" value={p.id} />
                        <input type="hidden" name="decision" value="CONFIRM" />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-bold text-white hover:bg-emerald-500"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Confirm Received
                        </button>
                      </form>

                      <form action={verifyPendingPaymentAction}>
                        <input type="hidden" name="teamId" value={teamId} />
                        <input type="hidden" name="teamSlug" value={teamSlug} />
                        <input type="hidden" name="entryId" value={p.id} />
                        <input type="hidden" name="decision" value="REJECT" />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 font-semibold text-rose-300 hover:bg-rose-500/20"
                        >
                          <X className="h-3.5 w-3.5" />
                          Decline
                        </button>
                      </form>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid gap-6 lg:grid-cols-2">
            {/* Player Self-Service Pay Balance / Wallet Top-Up Card */}
            {mySquadRow && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-team-text">
                      Your Personal Account
                    </div>
                    <h2 className="mt-0.5 text-lg font-extrabold text-white">
                      {myBal.formatted}{" "}
                      <span className="text-xs font-medium text-slate-400">
                        ({myBal.label})
                      </span>
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isMyAccountSettled && (
                      <button
                        type="button"
                        onClick={() => setShowSelfPayForm((prev) => !prev)}
                        className="press inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
                      >
                        <CreditCard className="h-3.5 w-3.5 text-team-text" />
                        {showSelfPayForm ? "Hide Form" : "Log My Payment"}
                      </button>
                    )}

                    {bankDetails.paymentLinkUrl && (
                      <a
                        href={bankDetails.paymentLinkUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-3.5 py-2 text-xs font-bold text-team-ink shadow hover:opacity-90"
                      >
                        Open Payment Link
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                {(!isMyAccountSettled || showSelfPayForm) && (
                  <>
                    {(bankDetails.bankSortCode || bankDetails.bankAccountNumber) && (
                      <div className="mt-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
                        <div>
                          <strong>Account:</strong>{" "}
                          {bankDetails.bankAccountName ?? teamName}
                        </div>
                        <div className="mt-0.5 font-mono text-slate-200">
                          Sort: {bankDetails.bankSortCode ?? "—"} • Acc:{" "}
                          {bankDetails.bankAccountNumber ?? "—"}
                        </div>
                      </div>
                    )}

                    {playerClaimState?.error && (
                      <p className="mt-3 text-xs text-rose-400">
                        {playerClaimState.error}
                      </p>
                    )}
                    {playerClaimState?.success && (
                      <p className="mt-3 text-xs text-emerald-400">
                        {playerClaimState.success}
                      </p>
                    )}

                    <form action={playerClaimAction} className="mt-4 space-y-3">
                      <input type="hidden" name="teamId" value={teamId} />
                      <input type="hidden" name="teamSlug" value={teamSlug} />

                      <div className="grid gap-3 sm:grid-cols-3">
                        <div>
                          <label className="block text-[11px] text-slate-400">
                            Amount Sent (£)
                          </label>
                          <input
                            type="text"
                            name="amountPounds"
                            required
                            placeholder="0.00"
                            defaultValue={
                              mySquadRow.balancePence < 0
                                ? penceToInputPounds(
                                    Math.abs(mySquadRow.balancePence)
                                  )
                                : ""
                            }
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white placeholder:text-slate-500"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400">
                            Method
                          </label>
                          <select
                            name="paymentProvider"
                            defaultValue="MANUAL_BANK"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          >
                            <option value="MANUAL_BANK">Bank Transfer</option>
                            <option value="PAYMENT_LINK">
                              Monzo / PayPal Link
                            </option>
                            <option value="CASH">Cash on Matchday</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] text-slate-400">
                            Bank Reference
                          </label>
                          <input
                            type="text"
                            name="paymentReference"
                            placeholder="e.g. SUBS MARCUS"
                            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                          <input
                            type="checkbox"
                            name="isWalletTopup"
                            className="rounded border-slate-600 bg-slate-900"
                          />
                          Prepaid Wallet Top-Up (credit future match fees)
                        </label>

                        <button
                          type="submit"
                          disabled={isClaiming}
                          className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-60"
                        >
                          {isClaiming ? "Submitting..." : "Mark 'I've Paid'"}
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            )}

            {/* Treasurer Direct Payment / Wallet Credit Logger */}
            {isTreasurer && (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
                <div className="text-xs font-bold uppercase tracking-wider text-emerald-400">
                  Treasurer Quick Action
                </div>
                <h2 className="mt-0.5 text-lg font-extrabold text-white">
                  Record Confirmed Payment or Wallet Top-Up
                </h2>
                <p className="text-xs text-slate-400">
                  Log bank transfers, matchday cash, or upfront £50 prepaid
                  wallet credits directly into the Team Pot.
                </p>

                {treasurerPayState?.error && (
                  <p className="mt-3 text-xs text-rose-400">
                    {treasurerPayState.error}
                  </p>
                )}
                {treasurerPayState?.success && (
                  <p className="mt-3 text-xs text-emerald-400">
                    {treasurerPayState.success}
                  </p>
                )}

                <form action={treasurerPayAction} className="mt-4 space-y-3">
                  <input type="hidden" name="teamId" value={teamId} />
                  <input type="hidden" name="teamSlug" value={teamSlug} />

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="block text-[11px] text-slate-400">
                        Squad Player
                      </label>
                      <select
                        name="squadMemberId"
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                      >
                        {squad.map((m) => (
                          <option key={m.id} value={m.id}>
                            #{m.shirtNumber ?? "—"} {m.displayName} (
                            {formatPlayerBalance(m.balancePence).formatted})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400">
                        Amount Received (£)
                      </label>
                      <input
                        type="text"
                        name="amountPounds"
                        required
                        placeholder="e.g. 50.00"
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-bold text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400">
                        Credit Type
                      </label>
                      <select
                        name="category"
                        defaultValue="PLAYER_PAYMENT"
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="PLAYER_PAYMENT">
                          Settle Balance / Payment
                        </option>
                        <option value="WALLET_TOPUP">
                          Prepaid Match Wallet Top-Up
                        </option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-400">
                        Method
                      </label>
                      <select
                        name="paymentProvider"
                        defaultValue="MANUAL_BANK"
                        className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                      >
                        <option value="MANUAL_BANK">Bank Transfer</option>
                        <option value="PAYMENT_LINK">Payment Link</option>
                        <option value="CASH">Cash</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <input
                      type="text"
                      name="note"
                      placeholder="Optional note (e.g. Cash after Sunday game)"
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                    />
                    <button
                      type="submit"
                      disabled={isRecordingPay}
                      className="shrink-0 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow hover:opacity-90"
                    >
                      {isRecordingPay ? "Posting..." : "Log Payment"}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>

          {/* Squad Outstanding Balances Board (Visible to Everyone so teammates can call each other out!) */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  {isTreasurer
                    ? "Squad Running Balances & Prepaid Wallets"
                    : "Squad Outstanding Balances (Who Owes Money)"}
                </h2>
                <p className="text-xs text-slate-400">
                  {isTreasurer
                    ? `Players owing ${formatPence(
                        debtAlertThresholdPence
                      )} or more are flagged on team selection.`
                    : "Open to the whole squad — keep each other honest on match fees, subs & fines."}
                </p>
              </div>

              <button
                type="button"
                onClick={handleCopyDebtChaseSheet}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-700"
              >
                {copiedDebtChase ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied WhatsApp Debt Sheet!
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                    Copy WhatsApp Debt Chase Sheet
                  </>
                )}
              </button>
            </div>

            <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {[...squad]
                .sort((a, b) => a.balancePence - b.balancePence)
                .map((m) => {
                  const bal = formatPlayerBalance(m.balancePence);
                  const overThreshold =
                    debtAlertThresholdPence > 0 &&
                    m.balancePence <= -debtAlertThresholdPence;

                  return (
                    <div
                      key={m.id}
                      className={`flex items-center justify-between rounded-xl border p-3 ${
                        overThreshold
                          ? "border-rose-500/45 bg-rose-950/20"
                          : "border-slate-800 bg-slate-950/70"
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <JerseyIcon
                          number={m.shirtNumber ?? "—"}
                          primaryHex={primaryKitHex}
                          secondaryHex={secondaryKitHex}
                          kitPattern={kitPattern}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-white">
                            {m.displayName}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {overThreshold ? "⚠️ Over debt limit" : bal.label}
                          </div>
                        </div>
                      </div>

                      <div
                        className={`shrink-0 text-sm font-black ${
                          bal.state === "CREDIT"
                            ? "text-emerald-400"
                            : bal.state === "OWES"
                            ? "text-rose-400"
                            : "text-slate-300"
                        }`}
                      >
                        {bal.formatted}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>

          {/* Personal History for Non-Managers */}
          {!isTreasurer && (
            <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
              <h2 className="text-base font-bold text-white">
                Your Personal Charges & Payments
              </h2>
              <p className="text-xs text-slate-400">
                Detailed breakdown of your own fees, fines, and payments.
              </p>
              {ledgerHistory.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500">
                  No charges or payments on your account yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-slate-800/80">
                  {ledgerHistory.map((item) => {
                    const isVoid = item.status === "VOIDED";
                    const isPayment = item.kind === "PAYMENT";
                    return (
                      <div
                        key={item.id}
                        className={`flex items-center justify-between gap-3 py-2.5 text-xs ${
                          isVoid ? "opacity-45 line-through" : ""
                        }`}
                      >
                        <div>
                          <div className="font-bold text-white">
                            {item.title}
                            {item.status === "PENDING_VERIFICATION" && (
                              <span className="ml-1.5 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                                Pending Treasurer Check
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-400">
                            {item.category.replace(/_/g, " ")} •{" "}
                            {new Date(item.occurredIso).toLocaleDateString(
                              "en-GB"
                            )}
                          </div>
                        </div>
                        <span
                          className={`text-sm font-extrabold ${
                            isPayment ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {isPayment ? "+" : "-"}
                          {formatPence(item.amountPence)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: MATCH FEES (ALL 4 MODES — Managers & Treasurers only) */}
      {isTreasurer && activeTab === "match-fees" && (
        <MatchFeeSheetPanel
          teamId={teamId}
          teamSlug={teamSlug}
          primaryKitHex={primaryKitHex}
          secondaryKitHex={secondaryKitHex}
          kitPattern={kitPattern}
          policy={policy}
          fixtures={fixtures}
          squad={squad}
          initialFixtureId={initialFixtureId}
          defaultNoShowFinePence={defaultNoShowTariff?.amountPence ?? null}
          canEdit={isTreasurer}
        />
      )}

      {/* TAB 3: RAPID DUMP FINES & TARIFF */}
      {(isTreasurer || isFineMaster) && activeTab === "fines" && (
        <DumpFinesMatrixPanel
          teamId={teamId}
          teamSlug={teamSlug}
          primaryKitHex={primaryKitHex}
          secondaryKitHex={secondaryKitHex}
          kitPattern={kitPattern}
          tariffs={fineTariffs}
          squad={squad}
          fixtures={fixtures.map((f) => ({
            id: f.id,
            opponent: f.opponent,
            kickoffLabel: f.kickoffLabel,
          }))}
          initialFixtureId={initialFixtureId}
          canDumpFines={isFineMaster}
        />
      )}

      {/* TAB 4: SEASON SIGNING-ON SUB TIERS & BUDGET CALCULATOR */}
      {isTreasurer && activeTab === "season-subs" && (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-white">
                    {activeSeasonName ?? "Season"} — Fixed Signing-On Sub Tiers
                  </h2>
                  <p className="text-xs text-slate-400">
                    Assign players to tiers on the Squad page, then post all
                    unbilled season subs in one click.
                  </p>
                </div>

                {isTreasurer && activeSeasonId && totalUnbilledSeasonSubs > 0 && (
                  <form action={bulkPostSeasonSubsAction}>
                    <input type="hidden" name="teamId" value={teamId} />
                    <input type="hidden" name="teamSlug" value={teamSlug} />
                    <input
                      type="hidden"
                      name="seasonId"
                      value={activeSeasonId}
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow hover:opacity-90"
                    >
                      Post {totalUnbilledSeasonSubs} Unbilled Season Sub(s)
                    </button>
                  </form>
                )}
              </div>

              <div className="mt-4 space-y-3">
                {subTiers.map((t) => {
                  const isEditingTier = editingTierId === t.id;
                  return (
                    <div
                      key={t.id}
                      className="rounded-xl border border-slate-800 bg-slate-950/75 p-4"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-white">
                              {t.name}
                            </span>
                            {t.exemptWeeklyMatchFee && (
                              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">
                                Exempts Weekly Match Fees
                              </span>
                            )}
                          </div>
                          {t.description && (
                            <p className="mt-0.5 text-xs text-slate-400">
                              {t.description}
                            </p>
                          )}
                          <p className="mt-1 text-[11px] text-slate-500">
                            {t.assignedCount} assigned • {t.unbilledCount} not
                            yet billed this season
                          </p>
                        </div>

                        <div className="flex items-center gap-3">
                          <div className="text-lg font-black text-team-text">
                            {formatPence(t.amountPence)}
                          </div>
                          {isTreasurer && (
                            <button
                              type="button"
                              onClick={() =>
                                setEditingTierId(isEditingTier ? null : t.id)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
                            >
                              {isEditingTier ? (
                                <>
                                  <X className="h-3.5 w-3.5" />
                                  Close
                                </>
                              ) : (
                                <>
                                  <Pencil className="h-3.5 w-3.5" />
                                  Edit
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      </div>

                      {isTreasurer && isEditingTier && (
                        <div className="mt-3.5 border-t border-slate-800 pt-3.5">
                          <form
                            action={async (fd) => {
                              await updateSeasonSubTierAction(fd);
                              setEditingTierId(null);
                            }}
                            className="space-y-3"
                          >
                            <input type="hidden" name="teamId" value={teamId} />
                            <input
                              type="hidden"
                              name="teamSlug"
                              value={teamSlug}
                            />
                            <input type="hidden" name="tierId" value={t.id} />

                            <div className="grid gap-3 sm:grid-cols-3">
                              <div>
                                <label className="block text-[11px] text-slate-400">
                                  Tier Name
                                </label>
                                <input
                                  type="text"
                                  name="name"
                                  required
                                  defaultValue={t.name}
                                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-400">
                                  Amount (£)
                                </label>
                                <input
                                  type="text"
                                  name="amountPounds"
                                  required
                                  defaultValue={penceToInputPounds(
                                    t.amountPence
                                  )}
                                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] text-slate-400">
                                  Description
                                </label>
                                <input
                                  type="text"
                                  name="description"
                                  defaultValue={t.description ?? ""}
                                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
                                />
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                                <input
                                  type="checkbox"
                                  name="exemptWeeklyMatchFee"
                                  defaultChecked={t.exemptWeeklyMatchFee}
                                  className="rounded border-slate-600 bg-slate-900"
                                />
                                Exempt from weekly match fees
                              </label>

                              <button
                                type="submit"
                                className="rounded-xl bg-team-accent px-4 py-1.5 text-xs font-bold text-team-ink"
                              >
                                Save Tier Changes
                              </button>
                            </div>
                          </form>

                          <form
                            action={async (fd) => {
                              await deleteSeasonSubTierAction(fd);
                              setEditingTierId(null);
                            }}
                            className="mt-2 flex justify-end"
                          >
                            <input type="hidden" name="teamId" value={teamId} />
                            <input
                              type="hidden"
                              name="teamSlug"
                              value={teamSlug}
                            />
                            <input type="hidden" name="tierId" value={t.id} />
                            <button
                              type="submit"
                              className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-400 hover:text-rose-300"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Delete tier
                            </button>
                          </form>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {isTreasurer && activeSeasonId && (
                <form
                  action={addTierAction}
                  className="mt-5 space-y-3 border-t border-slate-800 pt-5"
                >
                  <input type="hidden" name="teamId" value={teamId} />
                  <input type="hidden" name="teamSlug" value={teamSlug} />
                  <input type="hidden" name="seasonId" value={activeSeasonId} />
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    + Add New Signing-On Tier
                  </div>
                  {tierState?.error && (
                    <p className="text-xs text-rose-400">{tierState.error}</p>
                  )}
                  {tierState?.success && (
                    <p className="text-xs text-emerald-400">
                      {tierState.success}
                    </p>
                  )}
                  <div className="grid gap-3 sm:grid-cols-3">
                    <input
                      type="text"
                      name="name"
                      required
                      placeholder="Tier name (e.g. Half-Season Joiner)"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      name="amountPounds"
                      required
                      value={newTierAmountDraft}
                      onChange={(e) => setNewTierAmountDraft(e.target.value)}
                      placeholder="Amount (£ e.g. 30.00)"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                    <input
                      type="text"
                      name="description"
                      placeholder="Optional description"
                      className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-300">
                      <input
                        type="checkbox"
                        name="exemptWeeklyMatchFee"
                        className="rounded border-slate-600 bg-slate-900"
                      />
                      All-inclusive tier (exempt from weekly match fees)
                    </label>
                    <button
                      type="submit"
                      disabled={isAddingTier}
                      className="rounded-xl bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
                    >
                      Add Sub Tier
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Season Upfront Budget Split Calculator Helper */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-team-text">
              <Calculator className="h-4 w-4" />
              Season Budget Split Helper
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Working out how much to set your Full Member sub tier? Enter your
              upfront league/pitch/kit budget to see the exact penny split.
            </p>

            <div className="mt-4 space-y-3">
              <div>
                <label className="block text-[11px] text-slate-400">
                  Total Upfront Season Costs (£)
                </label>
                <input
                  type="text"
                  value={calcBudgetPounds}
                  onChange={(e) => setCalcBudgetPounds(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400">
                  Signed-On Squad Players
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={calcHeadcount}
                  onChange={(e) =>
                    setCalcHeadcount(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white"
                />
              </div>

              <div className="rounded-xl border border-team-accent/35 bg-team-accent/10 p-4 text-center">
                <div className="text-[11px] text-slate-300">
                  Recommended Full Member Sub
                </div>
                <div className="mt-1 text-2xl font-black text-white">
                  {formatPence(calcPerHeadPence)}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  per player ({calcHeadcount} players)
                </div>
                {isTreasurer && (
                  <button
                    type="button"
                    onClick={() =>
                      setNewTierAmountDraft(
                        penceToInputPounds(calcPerHeadPence)
                      )
                    }
                    className="mt-3 rounded-lg bg-team-accent px-3 py-1.5 text-[11px] font-bold text-team-ink hover:opacity-90"
                  >
                    Use {formatPence(calcPerHeadPence)} in New Tier Form
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 5: TEAM EXPENSES, PAYMENT SETTINGS & FULL LEDGER LOG */}
      {isTreasurer && activeTab === "expenses-settings" && (
        <div className="space-y-6">
          {isTreasurer && (
            <div className="grid gap-6 lg:grid-cols-2">
              {/* Log Outgoing Expense / External Income */}
              <form
                action={expenseAction}
                className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-5"
              >
                <input type="hidden" name="teamId" value={teamId} />
                <input type="hidden" name="teamSlug" value={teamSlug} />

                <div>
                  <h2 className="text-base font-bold text-white">
                    Log Outgoing Team Expense (or Sponsorship)
                  </h2>
                  <p className="text-xs text-slate-400">
                    Deduct referee fees, pitch hire, FA registration, or kit
                    purchases from your Unified Team Pot Cash.
                  </p>
                </div>

                {expenseState?.error && (
                  <p className="text-xs text-rose-400">{expenseState.error}</p>
                )}
                {expenseState?.success && (
                  <p className="text-xs text-emerald-400">
                    {expenseState.success}
                  </p>
                )}

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Direction
                    </label>
                    <select
                      name="kind"
                      defaultValue="EXPENSE"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="EXPENSE">Outgoing Team Expense (-)</option>
                      <option value="TEAM_INCOME">
                        Sponsorship / Grant Income (+)
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Category
                    </label>
                    <select
                      name="category"
                      defaultValue="EXPENSE_REF"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    >
                      <option value="EXPENSE_REF">Referee Fee</option>
                      <option value="EXPENSE_PITCH">Pitch / 3G Hire</option>
                      <option value="EXPENSE_LEAGUE">
                        League / County FA Reg
                      </option>
                      <option value="EXPENSE_KIT">Kit, Balls & Bibs</option>
                      <option value="EXPENSE_OTHER">Other Expense</option>
                      <option value="SPONSORSHIP_INCOME">
                        Sponsorship / Bonus Pot Income
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Title / Description
                    </label>
                    <input
                      type="text"
                      name="title"
                      required
                      placeholder="e.g. Referee cash vs Red Lion"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Amount (£)
                    </label>
                    <input
                      type="text"
                      name="amountPounds"
                      required
                      placeholder="40.00"
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-bold text-white"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <select
                    name="fixtureId"
                    defaultValue=""
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Not linked to a specific fixture</option>
                    {fixtures.map((f) => (
                      <option key={f.id} value={f.id}>
                        vs {f.opponent} ({f.kickoffLabel})
                      </option>
                    ))}
                  </select>

                  <button
                    type="submit"
                    disabled={isLoggingExpense}
                    className="rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow"
                  >
                    {isLoggingExpense ? "Saving..." : "Log to Team Pot"}
                  </button>
                </div>
              </form>

              {/* Payment Links, Bank Info & Fee Rules */}
              <form
                action={settingsAction}
                className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/85 p-5"
              >
                <input type="hidden" name="teamId" value={teamId} />
                <input type="hidden" name="teamSlug" value={teamSlug} />

                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-white">
                      Payment Details & Fee Rules
                    </h2>
                    <p className="text-xs text-slate-400">
                      Bank details, Monzo/PayPal link & default fee tariffs
                    </p>
                  </div>
                  <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-300">
                    Stripe Connect Ready
                  </span>
                </div>

                {settingsState?.error && (
                  <p className="text-xs text-rose-400">{settingsState.error}</p>
                )}
                {settingsState?.success && (
                  <p className="text-xs text-emerald-400">
                    {settingsState.success}
                  </p>
                )}

                <div>
                  <label className="block text-[11px] text-slate-400">
                    Default Match Fee Mode
                  </label>
                  <select
                    name="matchFeeMode"
                    defaultValue={policy.matchFeeMode}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <option value="FLAT_MATCH_FEE">
                      Flat Match Fee (Same rate for everyone who plays)
                    </option>
                    <option value="TIERED_APPEARANCE">
                      Starter vs Sub Tiers (Different rate for subs)
                    </option>
                    <option value="PITCH_COST_SPLIT">
                      Pitch-Cost Splitter (Divide pitch hire across players)
                    </option>
                  </select>
                </div>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Match / Starter Fee (£)
                    </label>
                    <input
                      type="text"
                      name="starterFeePounds"
                      defaultValue={penceToInputPounds(policy.starterFeePence)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Sub Fee (if tiered) (£)
                    </label>
                    <input
                      type="text"
                      name="subPlayedFeePounds"
                      defaultValue={penceToInputPounds(
                        policy.subPlayedFeePence
                      )}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Concession (£)
                    </label>
                    <input
                      type="text"
                      name="concessionFeePounds"
                      defaultValue={penceToInputPounds(
                        policy.concessionFeePence
                      )}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Guest Rate (£)
                    </label>
                    <input
                      type="text"
                      name="guestFeePounds"
                      defaultValue={penceToInputPounds(policy.guestFeePence)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Pitch Split (£)
                    </label>
                    <input
                      type="text"
                      name="defaultPitchCostPounds"
                      defaultValue={penceToInputPounds(
                        policy.defaultPitchCostPence
                      )}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-400">
                      Debt Alert (£)
                    </label>
                    <input
                      type="text"
                      name="debtAlertThresholdPounds"
                      defaultValue={penceToInputPounds(debtAlertThresholdPence)}
                      className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                    />
                  </div>
                </div>

                <input
                  type="hidden"
                  name="unusedSubFeePounds"
                  value={penceToInputPounds(policy.unusedSubFeePence)}
                />
                <input
                  type="hidden"
                  name="pitchSplitRoundUpPence"
                  value={policy.pitchSplitRoundUpPence}
                />

                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    name="bankAccountName"
                    defaultValue={bankDetails.bankAccountName ?? ""}
                    placeholder="Account Name"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    name="bankSortCode"
                    defaultValue={bankDetails.bankSortCode ?? ""}
                    placeholder="Sort Code (04-00-04)"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                  />
                  <input
                    type="text"
                    name="bankAccountNumber"
                    defaultValue={bankDetails.bankAccountNumber ?? ""}
                    placeholder="Account # (12345678)"
                    className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="url"
                    name="paymentLinkUrl"
                    defaultValue={bankDetails.paymentLinkUrl ?? ""}
                    placeholder="https://monzo.me/yourclub or PayPal link"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                  />
                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="shrink-0 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink"
                  >
                    Save Policy
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Complete Integer-Pence Ledger Audit Trail */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5">
            <h2 className="text-base font-bold text-white">
              Full Unified Team Pot Audit Ledger ({ledgerHistory.length})
            </h2>
            <div className="mt-4 divide-y divide-slate-800/80">
              {ledgerHistory.map((item) => {
                const isVoid = item.status === "VOIDED";
                const isInflow =
                  item.kind === "PAYMENT" || item.kind === "TEAM_INCOME";
                const isExpense = item.kind === "EXPENSE";

                return (
                  <div
                    key={item.id}
                    className={`flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs ${
                      isVoid ? "opacity-45 line-through" : ""
                    }`}
                  >
                    <div>
                      <div className="font-bold text-white">
                        {item.title}{" "}
                        {item.status === "PENDING_VERIFICATION" && (
                          <span className="ml-1 rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">
                            Pending Check
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {item.memberName ?? "Club Team Pot"} •{" "}
                        {item.category.replace(/_/g, " ")} •{" "}
                        {new Date(item.occurredIso).toLocaleDateString("en-GB")}
                        {item.note ? ` • "${item.note}"` : ""}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <span
                        className={`text-sm font-extrabold ${
                          isInflow
                            ? "text-emerald-400"
                            : isExpense
                            ? "text-rose-400"
                            : "text-amber-300"
                        }`}
                      >
                        {isInflow ? "+" : isExpense ? "-" : ""}
                        {formatPence(item.amountPence)}
                      </span>

                      {isTreasurer && !isVoid && (
                        <form action={voidLedgerEntryAction}>
                          <input type="hidden" name="teamId" value={teamId} />
                          <input
                            type="hidden"
                            name="teamSlug"
                            value={teamSlug}
                          />
                          <input type="hidden" name="entryId" value={item.id} />
                          <button
                            type="submit"
                            title="Void entry"
                            className="text-slate-500 hover:text-rose-400"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        </form>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
