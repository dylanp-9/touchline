"use client";

import React, { useActionState, useEffect, useState, useTransition } from "react";
import Link from "next/link";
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
  ChevronDown,
  ChevronUp,
  Download,
  Plus,
  Share2,
  Building2,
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
  type LateDropoutInfo,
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

export interface ClubFinancialRollupTeam {
  teamId: string;
  teamName: string;
  teamSlug: string;
  format: string;
  potCashPence: number;
  owedPence: number;
  owingCount: number;
}

export interface ClubFinancialRollup {
  clubName: string;
  totalPotCashPence: number;
  totalOwedPence: number;
  totalCreditsPence: number;
  teams: ClubFinancialRollupTeam[];
}

type FinanceSubTab =
  | "balances"
  | "match-fees"
  | "fines"
  | "season-subs"
  | "expenses-settings";

type BalanceFilter = "ALL" | "OWING";
type LedgerCategoryFilter = "ALL" | "FEES" | "PAYMENTS" | "FINES" | "EXPENSES";

export function FinancesHubClient({
  teamId,
  teamSlug,
  teamName,
  starterCount = 11,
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
  lateDropoutsByFixture = {},
  clubRollup = null,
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
  starterCount?: number;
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
  lateDropoutsByFixture?: Record<string, LateDropoutInfo[]>;
  clubRollup?: ClubFinancialRollup | null;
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
  const [clubRollupOpen, setClubRollupOpen] = useState(false);

  // Balances tab ergonomic state
  const [balanceFilter, setBalanceFilter] = useState<BalanceFilter>("ALL");
  const [copiedDebtChase, setCopiedDebtChase] = useState(false);
  const [canNativeShare, setCanNativeShare] = useState(false);
  const [showSelfPayForm, setShowSelfPayForm] = useState(false);
  const [showTreasurerLogForm, setShowTreasurerLogForm] = useState(false);
  const [quickSettleMemberId, setQuickSettleMemberId] = useState<string | null>(
    null
  );
  const [quickSettleMethod, setQuickSettleMethod] = useState<
    "MANUAL_BANK" | "CASH"
  >("MANUAL_BANK");
  const [quickSettleToast, setQuickSettleToast] = useState<string | null>(null);
  const [isQuickSettling, startQuickSettle] = useTransition();

  // Subs tab calculator state
  const [showBudgetCalc, setShowBudgetCalc] = useState(false);
  const [calcBudgetPounds, setCalcBudgetPounds] = useState("1200.00");
  const [calcHeadcountInput, setCalcHeadcountInput] = useState(
    String(Math.max(1, squad.length))
  );
  const [editingTierId, setEditingTierId] = useState<string | null>(null);
  const [newTierAmountDraft, setNewTierAmountDraft] = useState("");

  // Ledger tab state
  const [ledgerFilter, setLedgerFilter] = useState<LedgerCategoryFilter>("ALL");
  const [confirmVoidId, setConfirmVoidId] = useState<string | null>(null);

  useEffect(() => {
    setCanNativeShare(
      typeof navigator !== "undefined" && typeof navigator.share === "function"
    );
  }, []);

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

  const parsedHeadcount = Math.max(
    1,
    parseInt(calcHeadcountInput.replace(/\D/g, ""), 10) || 1
  );
  let calcPerHeadPence = 0;
  try {
    const budgetPence = Math.max(0, parsePoundsToPence(calcBudgetPounds));
    calcPerHeadPence = Math.trunc(
      (budgetPence + parsedHeadcount - 1) / parsedHeadcount
    );
  } catch {
    calcPerHeadPence = 0;
  }

  const pendingPayments = ledgerHistory.filter(
    (e) => e.status === "PENDING_VERIFICATION"
  );

  const mySquadRow = squad.find((m) => m.id === myMemberId) ?? null;
  const myBal = formatPlayerBalance(mySquadRow?.balancePence ?? 0);
  const myAccountOwes = (mySquadRow?.balancePence ?? 0) < 0;

  const owingPlayersCount = squad.filter((m) => m.balancePence < 0).length;
  const defaultNoShowTariff =
    fineTariffs.find((t) => t.isNoShowDefault) ?? null;

  const buildDebtChaseMessage = (): string | null => {
    const debtors = [...squad]
      .filter((m) => m.balancePence < 0)
      .sort((a, b) => a.balancePence - b.balancePence);

    if (debtors.length === 0) return null;

    const totalOwedPence = debtors.reduce(
      (sum, d) => sum + Math.abs(d.balancePence),
      0
    );
    const lines = debtors.map(
      (d) => `• ${d.displayName}: ${formatPence(Math.abs(d.balancePence))}`
    );

    const payLines = [
      bankDetails.paymentLinkUrl
        ? `Pay Link: ${bankDetails.paymentLinkUrl}`
        : "",
      bankDetails.bankSortCode && bankDetails.bankAccountNumber
        ? `Bank: ${bankDetails.bankAccountName ?? teamName} | ${
            bankDetails.bankSortCode
          } | ${bankDetails.bankAccountNumber}`
        : "",
    ].filter(Boolean);

    return (
      `💷 ${teamName} — Outstanding Balances (${formatPence(totalOwedPence)})\n\n` +
      lines.join("\n") +
      (payLines.length > 0 ? `\n\n${payLines.join("\n")}` : "")
    );
  };

  const handleCopyDebtChaseSheet = async () => {
    const msg = buildDebtChaseMessage();
    if (!msg) return;

    try {
      await navigator.clipboard.writeText(msg);
      setCopiedDebtChase(true);
      setTimeout(() => setCopiedDebtChase(false), 2200);
    } catch {
      // clipboard fallback
    }
  };

  const handleShareDebtChaseSheet = async () => {
    const msg = buildDebtChaseMessage();
    if (!msg) return;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: `${teamName} — Outstanding Balances`,
          text: msg,
        });
        return;
      } catch {
        // user cancelled or share unavailable; fall back to copy
      }
    }
    await handleCopyDebtChaseSheet();
  };

  const handleConfirmQuickSettle = (member: MatchFeeSquadMemberInfo) => {
    const owedPence = Math.abs(member.balancePence);
    if (owedPence <= 0) return;

    const fd = new FormData();
    fd.set("teamId", teamId);
    fd.set("teamSlug", teamSlug);
    fd.set("squadMemberId", member.id);
    fd.set("amountPounds", penceToInputPounds(owedPence));
    fd.set("category", "PLAYER_PAYMENT");
    fd.set("paymentProvider", quickSettleMethod);
    fd.set("note", "Quick-settled balance");

    startQuickSettle(async () => {
      const res = await recordTreasurerPaymentAction(null, fd);
      if (res?.error) {
        setQuickSettleToast(res.error);
      } else {
        setQuickSettleMemberId(null);
        setQuickSettleToast(
          `Marked ${member.displayName} paid (${formatPence(owedPence)})`
        );
        setTimeout(() => setQuickSettleToast(null), 3000);
      }
    });
  };

  const totalUnbilledSeasonSubs = subTiers.reduce(
    (s, t) => s + t.unbilledCount,
    0
  );

  const visibleSquadBalances = [...squad]
    .filter((m) => (balanceFilter === "OWING" ? m.balancePence < 0 : true))
    .sort((a, b) => a.balancePence - b.balancePence);

  const filteredLedgerHistory = ledgerHistory.filter((item) => {
    if (ledgerFilter === "ALL") return true;
    if (ledgerFilter === "FEES") {
      return (
        item.category === "MATCH_FEE" || item.category === "SEASON_SUB"
      );
    }
    if (ledgerFilter === "PAYMENTS") {
      return item.kind === "PAYMENT" || item.kind === "TEAM_INCOME";
    }
    if (ledgerFilter === "FINES") {
      return item.category === "FINE";
    }
    if (ledgerFilter === "EXPENSES") {
      return item.kind === "EXPENSE";
    }
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Multi-Team Club Financial Rollup Banner */}
      {isTreasurer && clubRollup && (
        <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111114]">
          <button
            type="button"
            onClick={() => setClubRollupOpen((v) => !v)}
            className="flex w-full flex-wrap items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-white/[0.03]"
          >
            <div className="flex items-center gap-2.5">
              <Building2 className="h-4 w-4 shrink-0 text-zinc-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-white">
                Club Financial Rollup ({clubRollup.teams.length} Squads)
              </span>
            </div>

            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wider text-zinc-400">
                  Pot
                </span>
                <span className="num font-extrabold text-white">
                  {formatPence(clubRollup.totalPotCashPence)}
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] uppercase tracking-wider text-zinc-400">
                  Owed
                </span>
                <span className="num font-extrabold text-[#EF4444]">
                  {formatPence(clubRollup.totalOwedPence)}
                </span>
              </div>
              {clubRollupOpen ? (
                <ChevronUp className="h-4 w-4 text-zinc-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-400" />
              )}
            </div>
          </button>

          {clubRollupOpen && (
            <div className="border-t border-white/[0.08] bg-[#050507] p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="text-[11px] text-zinc-400">
                  {clubRollup.clubName} combined wallet credits:{" "}
                  <span className="num font-bold text-emerald-400">
                    {formatPence(clubRollup.totalCreditsPence)}
                  </span>
                </div>
                <a
                  href={`/api/teams/${teamSlug}/finances/export?scope=club`}
                  download
                  className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Club CSV
                </a>
              </div>

              <div className="divide-y divide-white/[0.08] rounded-md border border-white/[0.08] bg-[#111114]">
                {clubRollup.teams.map((t) => {
                  const isCurrent = t.teamId === teamId;
                  return (
                    <Link
                      key={t.teamId}
                      href={`/teams/${t.teamSlug}/finances`}
                      className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5 text-xs transition hover:bg-white/[0.03]"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white">
                          {t.teamName}
                        </span>
                        <span className="rounded border border-white/[0.12] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-zinc-400">
                          {t.format}
                        </span>
                        {isCurrent && (
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                            Current
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-4">
                        <span className="num font-bold text-white">
                          Pot {formatPence(t.potCashPence)}
                        </span>
                        <span
                          className={`num font-bold ${
                            t.owedPence > 0 ? "text-[#EF4444]" : "text-zinc-400"
                          }`}
                        >
                          Owed {formatPence(t.owedPence)}
                          {t.owingCount > 0 ? ` (${t.owingCount})` : ""}
                        </span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top KPI Cards: Full Unified Team Pot for Managers/Treasurers; ONLY Amount Owed + Fine Pot for Non-Managers */}
      {isTreasurer ? (
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.08] lg:grid-cols-4">
          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span className="truncate">Unified Team Pot</span>
              <Wallet className="h-3.5 w-3.5 shrink-0 text-zinc-400 sm:h-4 sm:w-4" />
            </div>
            <div className="num mt-1.5 text-xl font-black text-white sm:mt-2 sm:text-3xl">
              {formatPence(potSummary.teamCashInHandPence)}
            </div>
            <div className="mt-1 hidden font-sans text-[11px] tabular-nums text-zinc-400 sm:block">
              Confirmed inflows minus{" "}
              {formatPence(categorySummaryPence.expensesSpent)} expenses
            </div>
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span className="truncate">Total Owed</span>
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#EF4444] sm:h-4 sm:w-4" />
            </div>
            <div className="num mt-1.5 text-xl font-extrabold text-[#EF4444] sm:mt-2 sm:text-2xl">
              {formatPence(potSummary.totalOwedBySquadPence)}
            </div>
            <div className="mt-1 font-sans text-[10px] tabular-nums text-zinc-500 sm:text-[11px]">
              {owingPlayersCount}{" "}
              {owingPlayersCount === 1 ? "player" : "players"} owing
            </div>
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span className="truncate">Wallet Credits</span>
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-500 sm:h-4 sm:w-4" />
            </div>
            <div className="num mt-1.5 text-xl font-extrabold text-emerald-500 sm:mt-2 sm:text-2xl">
              {formatPence(potSummary.totalPrepaidCreditPence)}
            </div>
            <div className="mt-1 hidden text-[11px] text-zinc-500 sm:block">
              Auto-deducts weekly match fees &amp; fines
            </div>
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between gap-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span className="truncate">Billed Breakdown</span>
              <Coins className="h-3.5 w-3.5 shrink-0 text-zinc-400 sm:h-4 sm:w-4" />
            </div>
            <div className="mt-1.5 space-y-0.5 text-[11px] text-zinc-300 sm:mt-2 sm:text-xs">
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
                <strong className="num text-zinc-200">
                  {formatPence(categorySummaryPence.finesBilled)}
                </strong>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border border-white/[0.08] bg-white/[0.08] sm:grid-cols-3">
          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>Your Balance</span>
              <Wallet className="h-4 w-4 text-zinc-400" />
            </div>
            <div
              className={`num mt-2 text-3xl font-black ${
                myBal.state === "CREDIT"
                  ? "text-emerald-500"
                  : myBal.state === "OWES"
                  ? "text-[#EF4444]"
                  : "text-white"
              }`}
            >
              {myBal.formatted}
            </div>
            <div className="mt-1 text-xs text-zinc-400">{myBal.label}</div>
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>Total Owed by Squad</span>
              <AlertTriangle className="h-4 w-4 text-[#EF4444]" />
            </div>
            <div className="num mt-2 text-3xl font-black text-[#EF4444]">
              {formatPence(potSummary.totalOwedBySquadPence)}
            </div>
            <div className="mt-1 font-sans text-xs tabular-nums text-zinc-400">
              {owingPlayersCount}{" "}
              {owingPlayersCount === 1 ? "player" : "players"} owing
            </div>
          </div>

          <div className="bg-[#111114] p-4 sm:p-5">
            <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              <span>Team Fine Pot</span>
              <Gavel className="h-4 w-4 text-zinc-400" />
            </div>
            <div className="num mt-2 text-3xl font-black text-white">
              {formatPence(categorySummaryPence.finesBilled)}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              Total squad fines accumulated in the fine pot
            </div>
          </div>
        </div>
      )}

      {/* Single-Row Horizontally Scrollable Sub-Navigation Pills */}
      {(isTreasurer || isFineMaster) && (
        <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap rounded-lg border border-white/[0.08] bg-[#111114] p-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {(isTreasurer
            ? ([
                [
                  "balances",
                  `Balances${
                    pendingPayments.length > 0
                      ? ` (${pendingPayments.length})`
                      : ""
                  }`,
                  CreditCard,
                ],
                ["match-fees", "Match Fees", Coins],
                ["fines", "Fines", Gavel],
                ["season-subs", "Subs", Sparkles],
                ["expenses-settings", "Ledger", Receipt],
              ] as const)
            : ([
                ["balances", "Balances", CreditCard],
                ["fines", "Fines", Gavel],
              ] as const)
          ).map(([key, lbl, Icon]) => {
            const active = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setActiveTab(key)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-xs font-bold tracking-tight transition ${
                  active
                    ? "bg-white text-black"
                    : "text-zinc-400 hover:bg-white/[0.06] hover:text-white"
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
        <div className="space-y-5">
          {/* Pending "I've Paid" Verification Queue (Treasurer / Manager) */}
          {isTreasurer && pendingPayments.length > 0 && (
            <div className="rounded-lg border border-[#EF4444]/35 bg-[#111114] p-4 sm:p-5">
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#EF4444]">
                Pending Payment Verifications ({pendingPayments.length})
              </h2>
              <div className="mt-3 space-y-2.5">
                {pendingPayments.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-white/[0.08] bg-[#050507] p-3 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">
                        {p.memberName ?? "Player"} •{" "}
                        <span className="num text-emerald-400">
                          {formatPence(p.amountPence)}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400">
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
                          className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1.5 font-bold tracking-tight text-black transition hover:bg-zinc-200"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Confirm
                        </button>
                      </form>

                      <form action={verifyPendingPaymentAction}>
                        <input type="hidden" name="teamId" value={teamId} />
                        <input type="hidden" name="teamSlug" value={teamSlug} />
                        <input type="hidden" name="entryId" value={p.id} />
                        <input type="hidden" name="decision" value="REJECT" />
                        <button
                          type="submit"
                          className="inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 font-semibold text-zinc-300 transition hover:border-[#EF4444]/40 hover:text-[#EF4444]"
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

          {/* 1. Squad Running Balances FIRST for mobile speed */}
          <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4 sm:p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-lg font-bold uppercase tracking-tight text-white">
                  Squad Running Balances
                </h2>

                <div className="inline-flex rounded-md border border-white/[0.08] bg-[#050507] p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setBalanceFilter("ALL")}
                    className={`rounded px-2.5 py-1 font-bold transition ${
                      balanceFilter === "ALL"
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    All ({squad.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setBalanceFilter("OWING")}
                    className={`rounded px-2.5 py-1 font-bold transition ${
                      balanceFilter === "OWING"
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Owing ({owingPlayersCount})
                  </button>
                </div>
              </div>

              {owingPlayersCount > 0 && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyDebtChaseSheet}
                    className="press inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-white/[0.24]"
                  >
                    {copiedDebtChase ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <MessageCircle className="h-3.5 w-3.5 text-zinc-300" />
                        Copy WhatsApp Debt Chase
                      </>
                    )}
                  </button>

                  {canNativeShare && (
                    <button
                      type="button"
                      onClick={handleShareDebtChaseSheet}
                      aria-label="Share WhatsApp debt chase"
                      className="press inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs font-semibold text-white transition hover:border-white/[0.24]"
                    >
                      <Share2 className="h-3.5 w-3.5 text-zinc-300" />
                      Share
                    </button>
                  )}
                </div>
              )}
            </div>

            {quickSettleToast && (
              <div className="mt-3 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs font-semibold text-white">
                {quickSettleToast}
              </div>
            )}

            <div className="mt-4 divide-y divide-white/[0.08] border-t border-white/[0.08]">
              {visibleSquadBalances.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">
                  Everyone is settled — no players currently owe money.
                </div>
              ) : (
                visibleSquadBalances.map((m) => {
                  const bal = formatPlayerBalance(m.balancePence);
                  const overThreshold =
                    debtAlertThresholdPence > 0 &&
                    m.balancePence <= -debtAlertThresholdPence;
                  const isSettlingThisRow = quickSettleMemberId === m.id;

                  return (
                    <div
                      key={m.id}
                      className={`py-2.5 px-1 ${
                        overThreshold ? "bg-[#EF4444]/[0.06]" : ""
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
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
                            <div className="text-[11px] text-zinc-400">
                              {overThreshold ? "Over debt limit" : bal.label}
                            </div>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-2.5">
                          <div
                            className={`num text-sm font-black ${
                              bal.state === "CREDIT"
                                ? "text-emerald-400"
                                : bal.state === "OWES"
                                ? "text-[#EF4444]"
                                : "text-zinc-400"
                            }`}
                          >
                            {bal.formatted}
                          </div>

                          {isTreasurer && m.balancePence < 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setQuickSettleMemberId(
                                  isSettlingThisRow ? null : m.id
                                )
                              }
                              className={`rounded-md px-2.5 py-1 text-[11px] font-bold tracking-tight transition ${
                                isSettlingThisRow
                                  ? "border border-white/[0.15] bg-[#050507] text-zinc-300"
                                  : "bg-white text-black hover:bg-zinc-200"
                              }`}
                            >
                              {isSettlingThisRow ? "Cancel" : "Mark Paid"}
                            </button>
                          )}
                        </div>
                      </div>

                      {isTreasurer && isSettlingThisRow && m.balancePence < 0 && (
                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-md border border-white/[0.1] bg-[#050507] px-3 py-2 text-xs">
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-zinc-400">
                              Settle{" "}
                              <strong className="num text-white">
                                {formatPence(Math.abs(m.balancePence))}
                              </strong>{" "}
                              via:
                            </span>
                            <div className="inline-flex rounded border border-white/[0.08] bg-[#111114] p-0.5 text-[11px]">
                              <button
                                type="button"
                                onClick={() =>
                                  setQuickSettleMethod("MANUAL_BANK")
                                }
                                className={`rounded px-2 py-0.5 font-semibold transition ${
                                  quickSettleMethod === "MANUAL_BANK"
                                    ? "bg-white text-black"
                                    : "text-zinc-400 hover:text-white"
                                }`}
                              >
                                Bank
                              </button>
                              <button
                                type="button"
                                onClick={() => setQuickSettleMethod("CASH")}
                                className={`rounded px-2 py-0.5 font-semibold transition ${
                                  quickSettleMethod === "CASH"
                                    ? "bg-white text-black"
                                    : "text-zinc-400 hover:text-white"
                                }`}
                              >
                                Cash
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isQuickSettling}
                            onClick={() => handleConfirmQuickSettle(m)}
                            className="inline-flex items-center gap-1 rounded-md bg-white px-3 py-1 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {isQuickSettling ? "Saving..." : "Confirm Paid"}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* 2. Compact Personal Account (Auto-expanded only if current user owes money) */}
          {mySquadRow && (
            <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="text-[11px] font-semibold uppercase tracking-widest text-zinc-400">
                    Your Account
                  </span>
                  <span
                    className={`num font-display text-xl font-bold uppercase ${
                      myBal.state === "CREDIT"
                        ? "text-emerald-400"
                        : myBal.state === "OWES"
                        ? "text-[#EF4444]"
                        : "text-white"
                    }`}
                  >
                    {myBal.state === "SETTLED"
                      ? `Settled (${myBal.formatted})`
                      : `${myBal.formatted}`}
                  </span>
                  {myBal.state !== "SETTLED" && (
                    <span className="text-xs text-zinc-400">
                      ({myBal.label})
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!myAccountOwes && (
                    <button
                      type="button"
                      onClick={() => setShowSelfPayForm((prev) => !prev)}
                      className="press inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-bold text-white transition hover:border-white/[0.24]"
                    >
                      <CreditCard className="h-3.5 w-3.5 text-zinc-400" />
                      {showSelfPayForm ? "Close" : "I've Paid"}
                    </button>
                  )}

                  {bankDetails.paymentLinkUrl && (
                    <a
                      href={bankDetails.paymentLinkUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-white px-3 py-1.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200"
                    >
                      Pay Link
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </div>

              {(myAccountOwes || showSelfPayForm) && (
                <>
                  {(bankDetails.bankSortCode ||
                    bankDetails.bankAccountNumber) && (
                    <div className="mt-3 rounded-md border border-white/[0.08] bg-[#050507] p-3 text-xs text-zinc-300">
                      <div>
                        <strong className="text-white">Account:</strong>{" "}
                        {bankDetails.bankAccountName ?? teamName}
                      </div>
                      <div className="mt-0.5 font-mono text-zinc-200">
                        Sort: {bankDetails.bankSortCode ?? "—"} • Acc:{" "}
                        {bankDetails.bankAccountNumber ?? "—"}
                      </div>
                    </div>
                  )}

                  {playerClaimState?.error && (
                    <p className="mt-3 text-xs text-[#EF4444]">
                      {playerClaimState.error}
                    </p>
                  )}
                  {playerClaimState?.success && (
                    <p className="mt-3 text-xs text-zinc-200">
                      {playerClaimState.success}
                    </p>
                  )}

                  <form action={playerClaimAction} className="mt-4 space-y-3">
                    <input type="hidden" name="teamId" value={teamId} />
                    <input type="hidden" name="teamSlug" value={teamSlug} />

                    <div className="grid gap-3 sm:grid-cols-3">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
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
                          className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-bold text-white placeholder:text-zinc-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Method
                        </label>
                        <select
                          name="paymentProvider"
                          defaultValue="MANUAL_BANK"
                          className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value="MANUAL_BANK">Bank Transfer</option>
                          <option value="PAYMENT_LINK">
                            Monzo / PayPal Link
                          </option>
                          <option value="CASH">Cash on Matchday</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Bank Reference
                        </label>
                        <input
                          type="text"
                          name="paymentReference"
                          placeholder="e.g. SUBS MARCUS"
                          className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                        <input
                          type="checkbox"
                          name="isWalletTopup"
                          className="rounded border-white/20 bg-[#050507] accent-white"
                        />
                        Prepaid Wallet Top-Up (credit future match fees)
                      </label>

                      <button
                        type="submit"
                        disabled={isClaiming}
                        className="rounded-md bg-white px-4 py-2 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-60"
                      >
                        {isClaiming ? "Submitting..." : "Mark 'I've Paid'"}
                      </button>
                    </div>
                  </form>
                </>
              )}
            </div>
          )}

          {/* 3. Collapsible Treasurer Manual Payment / Wallet Top-Up Accordion */}
          {isTreasurer && (
            <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111114]">
              <button
                type="button"
                onClick={() => setShowTreasurerLogForm((v) => !v)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] sm:px-5"
              >
                <div className="flex items-center gap-2">
                  <Plus className="h-4 w-4 text-white" />
                  <span className="text-xs font-bold uppercase tracking-wider text-white">
                    Log Payment or Wallet Top-Up
                  </span>
                </div>
                {showTreasurerLogForm ? (
                  <ChevronUp className="h-4 w-4 text-zinc-400" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-zinc-400" />
                )}
              </button>

              {(showTreasurerLogForm ||
                treasurerPayState?.error ||
                treasurerPayState?.success) && (
                <div className="border-t border-white/[0.08] p-4 sm:p-5">
                  <p className="text-xs text-zinc-400">
                    Log custom bank transfers, matchday cash, or upfront prepaid
                    wallet credits directly into the Team Pot.
                  </p>

                  {treasurerPayState?.error && (
                    <p className="mt-3 text-xs text-[#EF4444]">
                      {treasurerPayState.error}
                    </p>
                  )}
                  {treasurerPayState?.success && (
                    <p className="mt-3 text-xs text-zinc-200">
                      {treasurerPayState.success}
                    </p>
                  )}

                  <form
                    action={treasurerPayAction}
                    className="mt-4 space-y-3"
                  >
                    <input type="hidden" name="teamId" value={teamId} />
                    <input type="hidden" name="teamSlug" value={teamSlug} />

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Squad Player
                        </label>
                        <select
                          name="squadMemberId"
                          className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs text-white"
                        >
                          {squad.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.shirtNumber != null
                                ? `#${m.shirtNumber} ${m.displayName}`
                                : m.displayName}{" "}
                              ({formatPlayerBalance(m.balancePence).formatted})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Amount Received (£)
                        </label>
                        <input
                          type="text"
                          name="amountPounds"
                          required
                          placeholder="e.g. 50.00"
                          className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-bold text-white placeholder:text-zinc-500"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Credit Type
                        </label>
                        <select
                          name="category"
                          defaultValue="PLAYER_PAYMENT"
                          className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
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
                        <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                          Method
                        </label>
                        <select
                          name="paymentProvider"
                          defaultValue="MANUAL_BANK"
                          className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                        >
                          <option value="MANUAL_BANK">Bank Transfer</option>
                          <option value="PAYMENT_LINK">Payment Link</option>
                          <option value="CASH">Cash</option>
                        </select>
                      </div>
                    </div>

                    <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        name="note"
                        placeholder="Optional note (e.g. Cash after Sunday game)"
                        className="flex-1 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                      />
                      <button
                        type="submit"
                        disabled={isRecordingPay}
                        className="shrink-0 rounded-md bg-white px-4 py-2 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-50"
                      >
                        {isRecordingPay ? "Posting..." : "Log Payment"}
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* Personal History for Non-Managers */}
          {!isTreasurer && (
            <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
              <h2 className="text-base font-bold text-white">
                Your Personal Charges &amp; Payments
              </h2>
              <p className="text-xs text-zinc-400">
                Detailed breakdown of your own fees, fines, and payments.
              </p>
              {ledgerHistory.length === 0 ? (
                <p className="mt-4 text-xs text-zinc-500">
                  No charges or payments on your account yet.
                </p>
              ) : (
                <div className="mt-4 divide-y divide-white/[0.08]">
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
                              <span className="ml-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                                Pending Check
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {item.category.replace(/_/g, " ")} •{" "}
                            {new Date(item.occurredIso).toLocaleDateString(
                              "en-GB"
                            )}
                          </div>
                        </div>
                        <span
                          className={`num text-sm font-extrabold ${
                            isPayment ? "text-emerald-400" : "text-[#EF4444]"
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

      {/* TAB 2: MATCH FEES (Managers & Treasurers only) */}
      {isTreasurer && activeTab === "match-fees" && (
        <MatchFeeSheetPanel
          teamId={teamId}
          teamSlug={teamSlug}
          starterCount={starterCount}
          primaryKitHex={primaryKitHex}
          secondaryKitHex={secondaryKitHex}
          kitPattern={kitPattern}
          policy={policy}
          fixtures={fixtures}
          squad={squad}
          lateDropoutsByFixture={lateDropoutsByFixture}
          initialFixtureId={initialFixtureId}
          defaultNoShowFinePence={defaultNoShowTariff?.amountPence ?? null}
          canEdit={isTreasurer}
        />
      )}

      {/* TAB 3: RAPID FINES & TARIFF */}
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
          lateDropoutsByFixture={lateDropoutsByFixture}
          initialFixtureId={initialFixtureId}
          canDumpFines={isFineMaster}
        />
      )}

      {/* TAB 4: SEASON SIGNING-ON SUB TIERS & COLLAPSIBLE BUDGET CALCULATOR */}
      {isTreasurer && activeTab === "season-subs" && (
        <div className="space-y-5">
          {/* Collapsible Season Budget Split Calculator */}
          <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111114]">
            <button
              type="button"
              onClick={() => setShowBudgetCalc((v) => !v)}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition hover:bg-white/[0.03] sm:px-5"
            >
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
                <Calculator className="h-4 w-4 text-zinc-400" />
                Budget Split Calculator
              </div>
              {showBudgetCalc ? (
                <ChevronUp className="h-4 w-4 text-zinc-400" />
              ) : (
                <ChevronDown className="h-4 w-4 text-zinc-400" />
              )}
            </button>

            {showBudgetCalc && (
              <div className="border-t border-white/[0.08] p-4 sm:p-5">
                <p className="text-xs text-zinc-400">
                  Enter your upfront league, pitch, and kit budget to work out
                  the exact per-player signing-on sub.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Total Upfront Season Costs (£)
                    </label>
                    <input
                      type="text"
                      value={calcBudgetPounds}
                      onChange={(e) => setCalcBudgetPounds(e.target.value)}
                      placeholder="1200.00"
                      className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm font-bold text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Signed-On Squad Players
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={calcHeadcountInput}
                      onChange={(e) =>
                        setCalcHeadcountInput(
                          e.target.value.replace(/[^\d]/g, "")
                        )
                      }
                      placeholder="18"
                      className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-sm font-bold text-white"
                    />
                  </div>

                  <div className="flex flex-col items-center justify-center rounded-md border border-white/[0.12] bg-[#050507] p-3 text-center">
                    <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                      Recommended Sub
                    </div>
                    <div className="num mt-0.5 text-2xl font-black text-white">
                      {formatPence(calcPerHeadPence)}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      per player ({parsedHeadcount}{" "}
                      {parsedHeadcount === 1 ? "player" : "players"})
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setNewTierAmountDraft(
                          penceToInputPounds(calcPerHeadPence)
                        )
                      }
                      className="mt-2.5 rounded-md bg-white px-3 py-1 text-[11px] font-bold tracking-tight text-black transition hover:bg-zinc-200"
                    >
                      Use {formatPence(calcPerHeadPence)} in New Tier
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white">
                  {activeSeasonName ?? "Season"} — Fixed Signing-On Sub Tiers
                </h2>
                <p className="text-xs text-zinc-400">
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
                    className="press rounded-md bg-white px-4 py-2 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200"
                  >
                    Post {totalUnbilledSeasonSubs} Unbilled Season{" "}
                    {totalUnbilledSeasonSubs === 1 ? "Sub" : "Subs"}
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
                    className="rounded-lg border border-white/[0.08] bg-[#050507] p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-white">
                            {t.name}
                          </span>
                          {t.exemptWeeklyMatchFee && (
                            <span className="rounded border border-white/[0.14] bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                              Exempts Weekly Match Fees
                            </span>
                          )}
                        </div>
                        {t.description && (
                          <p className="mt-0.5 text-xs text-zinc-400">
                            {t.description}
                          </p>
                        )}
                        <p className="mt-1 text-[11px] text-zinc-500">
                          {t.assignedCount} assigned • {t.unbilledCount} not yet
                          billed this season
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="num text-lg font-black text-white">
                          {formatPence(t.amountPence)}
                        </div>
                        {isTreasurer && (
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTierId(isEditingTier ? null : t.id)
                            }
                            className="inline-flex items-center gap-1 rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs font-semibold text-zinc-200 hover:border-white/[0.24]"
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
                      <div className="mt-3.5 border-t border-white/[0.08] pt-3.5">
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
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                                Tier Name
                              </label>
                              <input
                                type="text"
                                name="name"
                                required
                                defaultValue={t.name}
                                className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                                Amount (£)
                              </label>
                              <input
                                type="text"
                                name="amountPounds"
                                required
                                defaultValue={penceToInputPounds(t.amountPence)}
                                className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs font-bold text-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                                Description
                              </label>
                              <input
                                type="text"
                                name="description"
                                defaultValue={t.description ?? ""}
                                className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs text-white"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                              <input
                                type="checkbox"
                                name="exemptWeeklyMatchFee"
                                defaultChecked={t.exemptWeeklyMatchFee}
                                className="rounded border-white/20 bg-[#111114] accent-white"
                              />
                              Exempt from weekly match fees
                            </label>

                            <button
                              type="submit"
                              className="rounded-md bg-white px-4 py-1.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200"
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
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 transition hover:text-[#EF4444]"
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
                className="mt-5 space-y-3 border-t border-white/[0.08] pt-5"
              >
                <input type="hidden" name="teamId" value={teamId} />
                <input type="hidden" name="teamSlug" value={teamSlug} />
                <input type="hidden" name="seasonId" value={activeSeasonId} />
                <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                  + Add New Signing-On Tier
                </div>
                {tierState?.error && (
                  <p className="text-xs text-[#EF4444]">{tierState.error}</p>
                )}
                {tierState?.success && (
                  <p className="text-xs text-zinc-200">{tierState.success}</p>
                )}
                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    type="text"
                    name="name"
                    required
                    placeholder="Tier name (e.g. Half-Season Joiner)"
                    className="rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                  />
                  <input
                    type="text"
                    name="amountPounds"
                    required
                    value={newTierAmountDraft}
                    onChange={(e) => setNewTierAmountDraft(e.target.value)}
                    placeholder="Amount (£ e.g. 30.00)"
                    className="rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                  />
                  <input
                    type="text"
                    name="description"
                    placeholder="Optional description"
                    className="rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      name="exemptWeeklyMatchFee"
                      className="rounded border-white/20 bg-[#050507] accent-white"
                    />
                    All-inclusive tier (exempt from weekly match fees)
                  </label>
                  <button
                    type="submit"
                    disabled={isAddingTier}
                    className="rounded-md bg-white px-4 py-2 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-50"
                  >
                    Add Sub Tier
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* TAB 5: TEAM EXPENSES, PAYMENT SETTINGS & FULL LEDGER LOG */}
      {isTreasurer && activeTab === "expenses-settings" && (
        <div className="space-y-6">
          <div className="grid gap-6 lg:grid-cols-2">
            {/* Log Outgoing Expense / External Income */}
            <form
              action={expenseAction}
              className="space-y-4 rounded-lg border border-white/[0.08] bg-[#111114] p-5"
            >
              <input type="hidden" name="teamId" value={teamId} />
              <input type="hidden" name="teamSlug" value={teamSlug} />

              <div>
                <h2 className="text-base font-bold text-white">
                  Log Outgoing Team Expense (or Sponsorship)
                </h2>
                <p className="text-xs text-zinc-400">
                  Deduct referee fees, pitch hire, FA registration, or kit
                  purchases from your Unified Team Pot Cash.
                </p>
              </div>

              {expenseState?.error && (
                <p className="text-xs text-[#EF4444]">{expenseState.error}</p>
              )}
              {expenseState?.success && (
                <p className="text-xs text-zinc-200">{expenseState.success}</p>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Direction
                  </label>
                  <select
                    name="kind"
                    defaultValue="EXPENSE"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white"
                  >
                    <option value="EXPENSE">Outgoing Team Expense (-)</option>
                    <option value="TEAM_INCOME">
                      Sponsorship / Grant Income (+)
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Category
                  </label>
                  <select
                    name="category"
                    defaultValue="EXPENSE_REF"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white"
                  >
                    <option value="EXPENSE_REF">Referee Fee</option>
                    <option value="EXPENSE_PITCH">Pitch / 3G Hire</option>
                    <option value="EXPENSE_LEAGUE">
                      League / County FA Reg
                    </option>
                    <option value="EXPENSE_KIT">Kit, Balls &amp; Bibs</option>
                    <option value="EXPENSE_OTHER">Other Expense</option>
                    <option value="SPONSORSHIP_INCOME">
                      Sponsorship / Bonus Pot Income
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Title / Description
                  </label>
                  <input
                    type="text"
                    name="title"
                    required
                    placeholder="e.g. Referee cash vs Red Lion"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Amount (£)
                  </label>
                  <input
                    type="text"
                    name="amountPounds"
                    required
                    defaultValue=""
                    placeholder="40.00"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs font-bold text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <select
                  name="fixtureId"
                  defaultValue=""
                  className="w-full flex-1 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs text-white"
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
                  className="shrink-0 rounded-md bg-white px-4 py-2 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-50"
                >
                  {isLoggingExpense ? "Saving..." : "Log to Team Pot"}
                </button>
              </div>
            </form>

            {/* Payment Links, Bank Info & Fee Rules */}
            <form
              action={settingsAction}
              className="space-y-4 rounded-lg border border-white/[0.08] bg-[#111114] p-5"
            >
              <input type="hidden" name="teamId" value={teamId} />
              <input type="hidden" name="teamSlug" value={teamSlug} />

              <div>
                <h2 className="text-base font-bold text-white">
                  Payment Details &amp; Fee Rules
                </h2>
                <p className="text-xs text-zinc-400">
                  Bank details, Monzo/PayPal link &amp; default fee tariffs
                </p>
              </div>

              {settingsState?.error && (
                <p className="text-xs text-[#EF4444]">{settingsState.error}</p>
              )}
              {settingsState?.success && (
                <p className="text-xs text-zinc-200">{settingsState.success}</p>
              )}

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Default Match Fee Mode
                </label>
                <select
                  name="matchFeeMode"
                  defaultValue={policy.matchFeeMode}
                  className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white"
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

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Match / Starter (£)
                  </label>
                  <input
                    type="text"
                    name="starterFeePounds"
                    defaultValue={penceToInputPounds(policy.starterFeePence)}
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Sub Fee (£)
                  </label>
                  <input
                    type="text"
                    name="subPlayedFeePounds"
                    defaultValue={penceToInputPounds(policy.subPlayedFeePence)}
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Concession (£)
                  </label>
                  <input
                    type="text"
                    name="concessionFeePounds"
                    defaultValue={penceToInputPounds(policy.concessionFeePence)}
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Guest Rate (£)
                  </label>
                  <input
                    type="text"
                    name="guestFeePounds"
                    defaultValue={penceToInputPounds(policy.guestFeePence)}
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Pitch Split (£)
                  </label>
                  <input
                    type="text"
                    name="defaultPitchCostPounds"
                    defaultValue={penceToInputPounds(
                      policy.defaultPitchCostPence
                    )}
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Debt Alert (£)
                  </label>
                  <input
                    type="text"
                    name="debtAlertThresholdPounds"
                    defaultValue={penceToInputPounds(debtAlertThresholdPence)}
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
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
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Account Name
                  </label>
                  <input
                    type="text"
                    name="bankAccountName"
                    defaultValue={bankDetails.bankAccountName ?? ""}
                    placeholder="Club Account Name"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Sort Code
                  </label>
                  <input
                    type="text"
                    name="bankSortCode"
                    defaultValue={bankDetails.bankSortCode ?? ""}
                    placeholder="04-00-04"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Account Number
                  </label>
                  <input
                    type="text"
                    name="bankAccountNumber"
                    defaultValue={bankDetails.bankAccountNumber ?? ""}
                    placeholder="12345678"
                    className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Payment Link (Monzo / PayPal / Revolut)
                </label>
                <div className="mt-1 flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="url"
                    name="paymentLinkUrl"
                    defaultValue={bankDetails.paymentLinkUrl ?? ""}
                    placeholder="https://monzo.me/yourclub"
                    className="w-full flex-1 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                  />
                  <button
                    type="submit"
                    disabled={isSavingSettings}
                    className="shrink-0 rounded-md bg-white px-4 py-2 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-50"
                  >
                    {isSavingSettings ? "Saving..." : "Save Policy"}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Complete Integer-Pence Ledger Audit Trail */}
          <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-bold text-white">
                Full Unified Team Pot Audit Ledger ({filteredLedgerHistory.length})
              </h2>

              <a
                href={`/api/teams/${teamSlug}/finances/export?scope=team`}
                download
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-white/[0.24]"
              >
                <Download className="h-3.5 w-3.5" />
                Export CSV
              </a>
            </div>

            {/* Category Filter Pills */}
            <div className="mt-3 flex flex-nowrap items-center gap-1.5 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {(
                [
                  ["ALL", "All"],
                  ["FEES", "Fees"],
                  ["PAYMENTS", "Payments"],
                  ["FINES", "Fines"],
                  ["EXPENSES", "Expenses"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setLedgerFilter(key)}
                  className={`shrink-0 rounded-md px-3 py-1 text-xs font-bold transition ${
                    ledgerFilter === key
                      ? "bg-white text-black"
                      : "border border-white/[0.08] bg-[#050507] text-zinc-400 hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-4 divide-y divide-white/[0.08] border-t border-white/[0.08]">
              {filteredLedgerHistory.length === 0 ? (
                <div className="py-6 text-center text-xs text-zinc-500">
                  No ledger entries match this filter.
                </div>
              ) : (
                filteredLedgerHistory.map((item) => {
                  const isVoid = item.status === "VOIDED";
                  const isInflow =
                    item.kind === "PAYMENT" || item.kind === "TEAM_INCOME";
                  const isExpense = item.kind === "EXPENSE";
                  const isConfirmingVoid = confirmVoidId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs ${
                        isVoid ? "opacity-45 line-through" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-white">
                          {item.title}{" "}
                          {item.status === "PENDING_VERIFICATION" && (
                            <span className="ml-2 text-[11px] font-medium uppercase tracking-wider text-zinc-400">
                              Pending Check
                            </span>
                          )}
                          {isVoid && (
                            <span className="ml-2 text-[11px] font-medium uppercase tracking-wider text-zinc-500 no-underline">
                              Voided
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {item.memberName ?? "Club Team Pot"} •{" "}
                          {item.category.replace(/_/g, " ")} •{" "}
                          {new Date(item.occurredIso).toLocaleDateString(
                            "en-GB"
                          )}
                          {item.note ? ` • "${item.note}"` : ""}
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-3">
                        <span
                          className={`num text-sm font-extrabold ${
                            isInflow
                              ? "text-emerald-400"
                              : isExpense
                              ? "text-[#EF4444]"
                              : "text-zinc-200"
                          }`}
                        >
                          {isInflow ? "+" : isExpense ? "-" : ""}
                          {formatPence(item.amountPence)}
                        </span>

                        {isTreasurer && !isVoid && (
                          isConfirmingVoid ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-zinc-400">
                                Void?
                              </span>
                              <form
                                action={async (fd) => {
                                  await voidLedgerEntryAction(fd);
                                  setConfirmVoidId(null);
                                }}
                              >
                                <input
                                  type="hidden"
                                  name="teamId"
                                  value={teamId}
                                />
                                <input
                                  type="hidden"
                                  name="teamSlug"
                                  value={teamSlug}
                                />
                                <input
                                  type="hidden"
                                  name="entryId"
                                  value={item.id}
                                />
                                <button
                                  type="submit"
                                  className="rounded bg-[#EF4444] px-2 py-0.5 text-[11px] font-bold text-white transition hover:opacity-90"
                                >
                                  Confirm
                                </button>
                              </form>
                              <button
                                type="button"
                                onClick={() => setConfirmVoidId(null)}
                                className="rounded border border-white/[0.12] px-1.5 py-0.5 text-[11px] font-semibold text-zinc-400 hover:text-white"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              title="Void entry"
                              onClick={() => setConfirmVoidId(item.id)}
                              className="inline-flex items-center gap-1 text-zinc-500 transition hover:text-[#EF4444]"
                            >
                              <Ban className="h-3.5 w-3.5" />
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
