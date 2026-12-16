"use client";

import React, { useMemo, useState, useTransition } from "react";
import { Coins, CheckCircle2, AlertTriangle, Wallet } from "lucide-react";
import {
  calculateMatchFeesPence,
  type TeamFeePolicyPence,
} from "@/lib/fee-calculator";
import { postFixtureMatchFeesAction } from "@/app/actions/finances";
import {
  formatPence,
  parsePoundsToPence,
  penceToInputPounds,
} from "@/lib/money";
import { POSITION_SLOTS_BY_GROUP } from "@/lib/formats";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import type {
  AppearanceType,
  FeeExemptionType,
  KitPattern,
  MatchFeeMode,
} from "@prisma/client";

export interface MatchFeeFixtureData {
  id: string;
  opponent: string;
  competitionName: string;
  kickoffLabel: string;
  matchFeeModeOverride: MatchFeeMode | null;
  pitchCostOverridePence: number | null;
  // Derived from existing AppearanceStats or LineupPeriod slots
  presetPlayers: Array<{
    squadMemberId: string;
    appearanceType: AppearanceType;
    startingSlot: string;
  }>;
  alreadyPostedCount: number;
}

export interface MatchFeeSquadMemberInfo {
  id: string;
  displayName: string;
  shirtNumber: number | null;
  preferredSlot: string;
  feeExemptionType: FeeExemptionType;
  seasonTierExemptWeekly: boolean;
  balancePence: number;
}

type RowStatus = "NONE" | AppearanceType;

const ALL_SLOTS = [
  ...POSITION_SLOTS_BY_GROUP.GK,
  ...POSITION_SLOTS_BY_GROUP.DEF,
  ...POSITION_SLOTS_BY_GROUP.MID,
  ...POSITION_SLOTS_BY_GROUP.FWD,
];

export function MatchFeeSheetPanel({
  teamId,
  teamSlug,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  policy,
  fixtures,
  squad,
  initialFixtureId,
  defaultNoShowFinePence,
  canEdit,
}: {
  teamId: string;
  teamSlug: string;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  policy: TeamFeePolicyPence;
  fixtures: MatchFeeFixtureData[];
  squad: MatchFeeSquadMemberInfo[];
  initialFixtureId?: string | null;
  defaultNoShowFinePence: number | null;
  canEdit: boolean;
}) {
  const initialFix =
    fixtures.find((f) => f.id === initialFixtureId) ?? fixtures[0] ?? null;

  const [selectedFixtureId, setSelectedFixtureId] = useState<string>(
    initialFix?.id ?? ""
  );
  const [mode, setMode] = useState<MatchFeeMode>(
    initialFix?.matchFeeModeOverride ?? policy.matchFeeMode
  );
  const [pitchCostInput, setPitchCostInput] = useState<string>(
    penceToInputPounds(
      initialFix?.pitchCostOverridePence ?? policy.defaultPitchCostPence
    )
  );
  const [roundUpStepPence, setRoundUpStepPence] = useState<number>(
    policy.pitchSplitRoundUpPence
  );
  const [applyNoShowFines, setApplyNoShowFines] = useState<boolean>(true);
  const [toast, setToast] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const buildRowMapForFixture = (fix: MatchFeeFixtureData | null) => {
    const map: Record<
      string,
      { status: RowStatus; slot: string; customPounds: string | null }
    > = {};
    const presetByMember = new Map(
      (fix?.presetPlayers ?? []).map((p) => [p.squadMemberId, p])
    );
    for (const m of squad) {
      const pre = presetByMember.get(m.id);
      map[m.id] = {
        status: pre ? pre.appearanceType : "NONE",
        slot: pre?.startingSlot || m.preferredSlot,
        customPounds: null,
      };
    }
    return map;
  };

  const [rowsState, setRowsState] = useState(() =>
    buildRowMapForFixture(initialFix)
  );

  const handleSelectFixture = (fixId: string) => {
    setSelectedFixtureId(fixId);
    const fix = fixtures.find((f) => f.id === fixId) ?? null;
    setMode(fix?.matchFeeModeOverride ?? policy.matchFeeMode);
    setPitchCostInput(
      penceToInputPounds(
        fix?.pitchCostOverridePence ?? policy.defaultPitchCostPence
      )
    );
    setRowsState(buildRowMapForFixture(fix));
    setToast(null);
  };

  let parsedPitchCostPence = policy.defaultPitchCostPence;
  try {
    parsedPitchCostPence = Math.max(0, parsePoundsToPence(pitchCostInput));
  } catch {
    parsedPitchCostPence = policy.defaultPitchCostPence;
  }

  const calculation = useMemo(() => {
    const activePlayers = squad
      .filter((m) => rowsState[m.id] && rowsState[m.id].status !== "NONE")
      .map((m) => ({
        squadMemberId: m.id,
        appearanceType: rowsState[m.id].status as AppearanceType,
        feeExemptionType: m.feeExemptionType,
        seasonTierExemptWeekly: m.seasonTierExemptWeekly,
      }));

    return calculateMatchFeesPence({
      mode,
      policy,
      pitchCostPenceOverride: parsedPitchCostPence,
      roundUpStepPenceOverride: roundUpStepPence,
      players: activePlayers,
    });
  }, [squad, rowsState, mode, policy, parsedPitchCostPence, roundUpStepPence]);

  const calcByMember = new Map(
    calculation.rows.map((r) => [r.squadMemberId, r])
  );

  if (fixtures.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#111114]/60 p-8 text-center text-sm text-slate-400">
        Schedule a fixture on the <strong>Fixtures & Lineups</strong> tab first
        to generate and reconcile match fees.
      </div>
    );
  }

  const handleQuickMarkAllStarters = () => {
    setRowsState((prev) => {
      const next = { ...prev };
      squad.slice(0, 11).forEach((m) => {
        next[m.id] = {
          status: "STARTER",
          slot: prev[m.id]?.slot || m.preferredSlot,
          customPounds: null,
        };
      });
      return next;
    });
  };

  const handlePostMatchFees = () => {
    if (!selectedFixtureId) return;
    const entries: Array<{
      squadMemberId: string;
      appearanceType: AppearanceType;
      startingSlot: string;
      amountPence: number;
      reason: string;
    }> = [];

    for (const m of squad) {
      const row = rowsState[m.id];
      if (!row || row.status === "NONE") continue;
      const autoCalc = calcByMember.get(m.id);
      let amountPence = autoCalc?.amountPence ?? 0;

      if (row.customPounds !== null && row.customPounds.trim() !== "") {
        try {
          amountPence = Math.max(0, parsePoundsToPence(row.customPounds));
        } catch {
          // fallback to autoCalc
        }
      }

      entries.push({
        squadMemberId: m.id,
        appearanceType: row.status as AppearanceType,
        startingSlot: row.slot,
        amountPence,
        reason: autoCalc?.reason ?? "Match fee",
      });
    }

    startTransition(async () => {
      const res = await postFixtureMatchFeesAction({
        teamId,
        teamSlug,
        fixtureId: selectedFixtureId,
        modeUsed: mode,
        applyNoShowFines,
        entries,
      });
      setToast(res.error ?? res.success ?? null);
    });
  };

  const noShowCount = Object.values(rowsState).filter(
    (r) => r.status === "NO_SHOW"
  ).length;

  return (
    <div className="space-y-6">
      {/* Top Controls: Pick Fixture + Pick Fee Model */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
        <div className="grid gap-4 lg:grid-cols-3">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              1. Select Matchday Fixture
            </label>
            <select
              value={selectedFixtureId}
              onChange={(e) => handleSelectFixture(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm font-semibold text-white"
            >
              {fixtures.map((f) => (
                <option key={f.id} value={f.id}>
                  vs {f.opponent} ({f.kickoffLabel})
                  {f.alreadyPostedCount > 0
                    ? ` • ${f.alreadyPostedCount} fees posted`
                    : ""}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-400">
              2. Match Fee Calculation Mode (Integer Pence)
            </label>
            <div className="mt-1.5 grid gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setMode("FLAT_MATCH_FEE")}
                className={`rounded-xl border p-3 text-left transition ${
                  mode === "FLAT_MATCH_FEE"
                    ? "border-team-accent bg-team-accent/15 ring-1 ring-team-accent"
                    : "border-slate-800 bg-slate-950/70"
                }`}
              >
                <div className="text-xs font-bold text-white">
                  Flat Match Fee
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {formatPence(policy.starterFeePence)} for everyone who plays
                </div>
              </button>

              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setMode("TIERED_APPEARANCE")}
                className={`rounded-xl border p-3 text-left transition ${
                  mode === "TIERED_APPEARANCE"
                    ? "border-team-accent bg-team-accent/15 ring-1 ring-team-accent"
                    : "border-slate-800 bg-slate-950/70"
                }`}
              >
                <div className="text-xs font-bold text-white">
                  Starter / Sub Tiers
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Start {formatPence(policy.starterFeePence)} • Sub{" "}
                  {formatPence(policy.subPlayedFeePence)}
                </div>
              </button>

              <button
                type="button"
                disabled={!canEdit}
                onClick={() => setMode("PITCH_COST_SPLIT")}
                className={`rounded-xl border p-3 text-left transition ${
                  mode === "PITCH_COST_SPLIT"
                    ? "border-team-accent bg-team-accent/15 ring-1 ring-team-accent"
                    : "border-slate-800 bg-slate-950/70"
                }`}
              >
                <div className="text-xs font-bold text-white">
                  Pitch-Cost Splitter
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  Split pitch hire + optional round-up
                </div>
              </button>
            </div>
          </div>
        </div>

        {mode === "PITCH_COST_SPLIT" && (
          <div className="mt-4 grid gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Total Match Pitch Cost (£)
              </label>
              <input
                type="text"
                disabled={!canEdit}
                value={pitchCostInput}
                onChange={(e) => setPitchCostInput(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm font-bold text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Round-Up Rule (Boost Team Pot)
              </label>
              <select
                disabled={!canEdit}
                value={roundUpStepPence}
                onChange={(e) => setRoundUpStepPence(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-sm text-white"
              >
                <option value={1}>Exact Penny Ceiling (1p)</option>
                <option value={50}>Round up to nearest £0.50</option>
                <option value={100}>Round up to nearest £1.00</option>
              </select>
            </div>

            <div className="flex flex-col justify-center rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3.5 py-2">
              <div className="text-[11px] text-emerald-300">
                Total Billed vs Pitch Cost
              </div>
              <div className="text-sm font-extrabold text-white">
                {formatPence(calculation.totalBilledPence)} billed{" "}
                {calculation.kittySurplusPence > 0 && (
                  <span className="text-xs text-emerald-400">
                    (+{formatPence(calculation.kittySurplusPence)} pot boost!)
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {noShowCount > 0 && canEdit && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2 text-amber-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>{noShowCount} player(s) marked No-Show:</strong> Any
                pending match fee on their account will be automatically voided
                / reassigned.
              </span>
            </div>
            {defaultNoShowFinePence !== null && (
              <label className="inline-flex items-center gap-2 font-bold text-white">
                <input
                  type="checkbox"
                  checked={applyNoShowFines}
                  onChange={(e) => setApplyNoShowFines(e.target.checked)}
                  className="rounded border-slate-600 bg-slate-900 accent-amber-500"
                />
                Also apply No-Show Fine ({formatPence(defaultNoShowFinePence)})
              </label>
            )}
          </div>
        )}
      </div>

      {toast && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-200">
          {toast}
        </div>
      )}

      {/* Player Appearance, Position Slot & Live Fee Preview Sheet */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">
              Appearance, Finalized Position & Match Fee Sheet
            </h3>
            <p className="text-xs text-slate-400">
              Pre-filled from your saved pitch lineup. Player exemptions (GK
              Free, Student, Guest, All-In Pass) and prepaid wallet credits
              apply automatically.
            </p>
          </div>

          {canEdit && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleQuickMarkAllStarters}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
              >
                Quick-Fill First 11 Starters
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handlePostMatchFees}
                className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow transition hover:opacity-90 disabled:opacity-60"
              >
                <Coins className="h-3.5 w-3.5" />
                {isPending
                  ? "Posting Fees..."
                  : `Post & Reconcile Fees (${formatPence(
                      calculation.totalBilledPence
                    )})`}
              </button>
            </div>
          )}
        </div>

        <div className="space-y-2.5">
          {squad.map((m) => {
            const row = rowsState[m.id] ?? {
              status: "NONE" as RowStatus,
              slot: m.preferredSlot,
              customPounds: null,
            };
            const autoFee = calcByMember.get(m.id);
            const active = row.status !== "NONE";

            let effectivePence = autoFee?.amountPence ?? 0;
            if (row.customPounds !== null && row.customPounds.trim() !== "") {
              try {
                effectivePence = Math.max(
                  0,
                  parsePoundsToPence(row.customPounds)
                );
              } catch {
                // ignore invalid partial typing
              }
            }

            const coveredByWallet =
              active && effectivePence > 0 && m.balancePence >= effectivePence;

            return (
              <div
                key={m.id}
                className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 lg:flex-row lg:items-center ${
                  row.status === "NO_SHOW"
                    ? "border-rose-500/35 bg-rose-950/15"
                    : active
                    ? "border-team-accent/40 bg-slate-950/90"
                    : "border-slate-800/80 bg-slate-950/40 opacity-75"
                }`}
              >
                <div className="flex items-center gap-3">
                  <JerseyIcon
                    number={m.shirtNumber ?? "—"}
                    primaryHex={primaryKitHex}
                    secondaryHex={secondaryKitHex}
                    kitPattern={kitPattern}
                    size="sm"
                  />
                  <div>
                    <div className="text-sm font-bold text-white">
                      {m.displayName}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                      {active && autoFee && <span>{autoFee.reason}</span>}
                      {coveredByWallet && (
                        <span className="inline-flex items-center gap-1 font-semibold text-emerald-400">
                          <Wallet className="h-3 w-3" />
                          Deducts from +{formatPence(m.balancePence)} wallet
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Appearance Type Pills */}
                  <div className="inline-flex flex-wrap rounded-lg border border-white/[0.08] bg-[#111114] p-0.5 text-[11px]">
                    {(
                      [
                        ["NONE", "Off Sheet"],
                        ["STARTER", "Starter"],
                        ["SUB_PLAYED", "Sub Played"],
                        ["UNUSED_SUB", "Unused"],
                        ["NO_SHOW", "No-Show"],
                      ] as const
                    ).map(([st, lbl]) => (
                      <button
                        key={st}
                        type="button"
                        disabled={!canEdit}
                        onClick={() =>
                          setRowsState((prev) => ({
                            ...prev,
                            [m.id]: {
                              ...row,
                              status: st,
                              customPounds: null,
                            },
                          }))
                        }
                        className={`rounded-md px-2 py-1 font-semibold transition ${
                          row.status === st
                            ? st === "NO_SHOW"
                              ? "bg-rose-600 text-white"
                              : st === "NONE"
                              ? "bg-slate-700 text-white"
                              : "bg-team-accent text-team-ink"
                            : "text-slate-400 hover:text-white"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {/* Finalized Position Slot (stored on AppearanceStat!) */}
                  {active && row.status !== "NO_SHOW" && (
                    <select
                      disabled={!canEdit}
                      value={row.slot}
                      aria-label={`Position played for ${m.displayName}`}
                      onChange={(e) =>
                        setRowsState((prev) => ({
                          ...prev,
                          [m.id]: { ...row, slot: e.target.value },
                        }))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-team-text"
                    >
                      {ALL_SLOTS.map((sl) => (
                        <option key={sl} value={sl}>
                          {sl}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Fee Amount (Auto or Custom Override in £) */}
                  {active && row.status !== "NO_SHOW" && (
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold text-slate-400">
                        £
                      </span>
                      <input
                        type="text"
                        disabled={!canEdit}
                        value={
                          row.customPounds !== null
                            ? row.customPounds
                            : penceToInputPounds(autoFee?.amountPence ?? 0)
                        }
                        onChange={(e) =>
                          setRowsState((prev) => ({
                            ...prev,
                            [m.id]: { ...row, customPounds: e.target.value },
                          }))
                        }
                        className="w-20 rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-right text-xs font-extrabold text-white"
                      />
                    </div>
                  )}

                  {row.status === "NO_SHOW" && (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 px-2.5 py-1 text-xs font-bold text-rose-300">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Fee Voided
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
