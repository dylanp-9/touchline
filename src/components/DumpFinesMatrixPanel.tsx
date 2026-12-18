"use client";

import React, { useActionState, useState, useTransition } from "react";
import { Gavel, Plus, Minus, Trash2, Check, Clock } from "lucide-react";
import {
  createFineTariffAction,
  deleteFineTariffAction,
  dumpFinesBatchAction,
} from "@/app/actions/finances";
import { formatPence, parsePoundsToPence } from "@/lib/money";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import type { LateDropoutInfo } from "@/components/MatchFeeSheetPanel";
import type { KitPattern } from "@prisma/client";

export interface FineTariffItem {
  id: string;
  title: string;
  description: string | null;
  amountPence: number;
  isNoShowDefault: boolean;
}

export function DumpFinesMatrixPanel({
  teamId,
  teamSlug,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  tariffs,
  squad,
  fixtures,
  lateDropoutsByFixture = {},
  initialFixtureId,
  canDumpFines,
}: {
  teamId: string;
  teamSlug: string;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  tariffs: FineTariffItem[];
  squad: Array<{ id: string; displayName: string; shirtNumber: number | null }>;
  fixtures: Array<{ id: string; opponent: string; kickoffLabel: string }>;
  lateDropoutsByFixture?: Record<string, LateDropoutInfo[]>;
  initialFixtureId?: string | null;
  canDumpFines: boolean;
}) {
  const [tariffState, addTariffAction, isAddingTariff] = useActionState(
    createFineTariffAction,
    null
  );
  const [selectedFixtureId, setSelectedFixtureId] = useState<string>(
    initialFixtureId ?? ""
  );
  const [selectedMemberIds, setSelectedMemberIds] = useState<Set<string>>(
    () => new Set()
  );
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [customFineTitle, setCustomFineTitle] = useState("");
  const [customFinePounds, setCustomFinePounds] = useState("");
  const [note, setNote] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const [showManageTariff, setShowManageTariff] = useState(false);
  const [isPending, startTransition] = useTransition();

  const toggleMember = (id: string) => {
    setSelectedMemberIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const adjustQty = (tariffId: string, delta: number) => {
    setQuantities((prev) => {
      const nextQty = Math.max(0, (prev[tariffId] ?? 0) + delta);
      return { ...prev, [tariffId]: nextQty };
    });
  };

  const defaultNoShowTariff =
    tariffs.find((t) => t.isNoShowDefault) ?? null;

  const unfinedLateDropouts = selectedFixtureId
    ? (lateDropoutsByFixture[selectedFixtureId] ?? []).filter(
        (d) => !d.alreadyFined
      )
    : [];

  const handleSelectLateDropouts = () => {
    if (unfinedLateDropouts.length === 0) return;
    setSelectedMemberIds(
      new Set(unfinedLateDropouts.map((d) => d.squadMemberId))
    );
    if (defaultNoShowTariff) {
      setQuantities((prev) => ({
        ...prev,
        [defaultNoShowTariff.id]: Math.max(1, prev[defaultNoShowTariff.id] ?? 0),
      }));
    }
  };

  let customFinePence = 0;
  if (customFineTitle.trim() && customFinePounds.trim()) {
    try {
      customFinePence = Math.max(0, parsePoundsToPence(customFinePounds));
    } catch {
      customFinePence = 0;
    }
  }

  const perPlayerTotalPence =
    tariffs.reduce(
      (sum, t) => sum + t.amountPence * (quantities[t.id] ?? 0),
      0
    ) + customFinePence;

  const grandTotalPence = perPlayerTotalPence * selectedMemberIds.size;

  const handleDumpFines = () => {
    const items: Array<{
      fineTariffId: string | null;
      title: string;
      unitAmountPence: number;
      quantity: number;
    }> = tariffs
      .filter((t) => (quantities[t.id] ?? 0) > 0)
      .map((t) => ({
        fineTariffId: t.id,
        title: t.title,
        unitAmountPence: t.amountPence,
        quantity: quantities[t.id],
      }));

    if (customFineTitle.trim() && customFinePence > 0) {
      items.push({
        fineTariffId: null,
        title: customFineTitle.trim(),
        unitAmountPence: customFinePence,
        quantity: 1,
      });
    }

    startTransition(async () => {
      const res = await dumpFinesBatchAction({
        teamId,
        teamSlug,
        fixtureId: selectedFixtureId || null,
        memberIds: Array.from(selectedMemberIds),
        items,
        note: note || null,
      });
      setToast(res.error ?? res.success ?? null);
      if (!res.error) {
        setSelectedMemberIds(new Set());
        setQuantities({});
        setCustomFineTitle("");
        setCustomFinePounds("");
        setNote("");
      }
    });
  };

  const selectedCount = selectedMemberIds.size;

  return (
    <div className="space-y-6">
      {canDumpFines ? (
        <div className="space-y-6 rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-extrabold text-white">
                Rapid Post-Match Fines Sheet
              </h2>
              <p className="text-xs text-zinc-400">
                Tap squad members, pick offences from your tariff, and issue
                fines straight into the unified Team Pot.
              </p>
            </div>

            <select
              value={selectedFixtureId}
              onChange={(e) => setSelectedFixtureId(e.target.value)}
              className="rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs font-semibold text-white"
            >
              <option value="">Standalone / Training Fine</option>
              {fixtures.map((f) => (
                <option key={f.id} value={f.id}>
                  vs {f.opponent} ({f.kickoffLabel})
                </option>
              ))}
            </select>
          </div>

          {unfinedLateDropouts.length > 0 && (
            <div className="flex flex-col justify-between gap-3 rounded-lg border border-[#EF4444]/35 bg-[#050507] px-4 py-3 text-xs sm:flex-row sm:items-center">
              <div className="flex items-start gap-2.5 text-zinc-200">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" />
                <div>
                  <div className="font-bold text-white">
                    Late Dropouts Detected ({unfinedLateDropouts.length})
                  </div>
                  <div className="mt-0.5 text-[11px] text-zinc-400">
                    {unfinedLateDropouts.map((d) => d.displayName).join(", ")}{" "}
                    dropped out after RSVP cut-off.
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleSelectLateDropouts}
                className="shrink-0 rounded-md bg-white px-3 py-1.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200"
              >
                {defaultNoShowTariff
                  ? "Select Late Dropouts + No-Show Fine"
                  : "Select Late Dropouts"}
              </button>
            </div>
          )}

          {toast && (
            <div className="rounded-lg border border-white/[0.15] bg-[#050507] px-4 py-2.5 text-xs font-semibold text-white">
              {toast}
            </div>
          )}

          {/* Step 1: Tap Players */}
          <div>
            <div className="mb-2.5 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                1. Tap Players ({selectedCount} selected)
              </span>
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedMemberIds(new Set())}
                  className="text-xs text-zinc-400 hover:text-white"
                >
                  Clear players
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {squad.map((m) => {
                const active = selectedMemberIds.has(m.id);
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => toggleMember(m.id)}
                    className={`flex items-center justify-between rounded-lg border p-2.5 text-left transition ${
                      active
                        ? "border-white/50 bg-white/[0.08]"
                        : "border-white/[0.08] bg-[#050507] hover:border-white/[0.2]"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <JerseyIcon
                        number={m.shirtNumber ?? "—"}
                        primaryHex={primaryKitHex}
                        secondaryHex={secondaryKitHex}
                        kitPattern={kitPattern}
                        size="sm"
                      />
                      <span className="truncate text-xs font-bold text-white">
                        {m.displayName}
                      </span>
                    </div>
                    {active && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-white" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 2: Tap Fine Tariff Offences */}
          <div>
            <span className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
              2. Tap Offences from Team Tariff
            </span>
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
              {tariffs.map((t) => {
                const qty = quantities[t.id] ?? 0;
                return (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between rounded-lg border p-3 transition ${
                      qty > 0
                        ? "border-white/50 bg-white/[0.08]"
                        : "border-white/[0.08] bg-[#050507]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => adjustQty(t.id, 1)}
                      className="flex-1 text-left"
                    >
                      <div className="text-xs font-bold text-white">
                        {t.title}
                      </div>
                      <div className="num text-xs font-extrabold text-zinc-300">
                        {formatPence(t.amountPence)}
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5">
                      {qty > 0 && (
                        <>
                          <button
                            type="button"
                            onClick={() => adjustQty(t.id, -1)}
                            className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.12] bg-[#111114] text-white transition hover:border-white/[0.28]"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="num w-5 text-center text-xs font-black text-white">
                            {qty}
                          </span>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => adjustQty(t.id, 1)}
                        className="flex h-7 w-7 items-center justify-center rounded-md border border-white/[0.15] bg-[#111114] text-white transition hover:bg-white hover:text-black"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Ad-Hoc Custom Fine + Banter Note */}
          <div className="grid gap-3 rounded-lg border border-white/[0.08] bg-[#050507] p-3.5 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Ad-Hoc Custom Offence
              </label>
              <input
                type="text"
                value={customFineTitle}
                onChange={(e) => setCustomFineTitle(e.target.value)}
                placeholder="e.g. Blazed penalty over fence"
                className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Ad-Hoc Amount (£)
              </label>
              <input
                type="text"
                value={customFinePounds}
                onChange={(e) => setCustomFinePounds(e.target.value)}
                placeholder="3.00"
                className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Court / Banter Note
              </label>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. Turned up at 10:18 with Starbucks"
                className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.08] pt-4">
            <div className="text-xs text-zinc-400">
              Summary:{" "}
              <strong className="num text-white">
                {selectedCount} {selectedCount === 1 ? "player" : "players"}
              </strong>{" "}
              ×{" "}
              <strong className="num text-zinc-200">
                {formatPence(perPlayerTotalPence)}
              </strong>{" "}
              ={" "}
              <strong className="num text-base text-white">
                {formatPence(grandTotalPence)}
              </strong>
            </div>

            <button
              type="button"
              disabled={isPending || grandTotalPence <= 0}
              onClick={handleDumpFines}
              className="inline-flex items-center gap-2 rounded-md bg-white px-5 py-2.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-40"
            >
              <Gavel className="h-4 w-4" />
              {isPending
                ? "Issuing Fines..."
                : `Issue Fines (${formatPence(grandTotalPence)})`}
            </button>
          </div>
        </div>
      ) : null}

      {/* Fine Tariff Reference & Editor */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-white">
              Team Fine Tariff ({tariffs.length}{" "}
              {tariffs.length === 1 ? "rule" : "rules"})
            </h3>
            <p className="text-xs text-zinc-400">
              Official squad fine menu stored to the exact penny
            </p>
          </div>

          {canDumpFines && (
            <button
              type="button"
              onClick={() => setShowManageTariff((v) => !v)}
              className="rounded-md border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white transition hover:border-white/[0.24]"
            >
              {showManageTariff ? "Done Editing" : "+ Add Fine Rule"}
            </button>
          )}
        </div>

        {canDumpFines && showManageTariff && (
          <form
            action={addTariffAction}
            className="mt-4 space-y-3 rounded-lg border border-white/[0.08] bg-[#050507] p-4"
          >
            <input type="hidden" name="teamId" value={teamId} />
            <input type="hidden" name="teamSlug" value={teamSlug} />
            {tariffState?.error && (
              <p className="text-xs text-[#EF4444]">{tariffState.error}</p>
            )}
            {tariffState?.success && (
              <p className="text-xs text-zinc-200">{tariffState.success}</p>
            )}

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Offence Title
                </label>
                <input
                  type="text"
                  name="title"
                  required
                  placeholder="e.g. Phone ringing in team talk"
                  className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Fine Amount (£)
                </label>
                <input
                  type="text"
                  name="amountPounds"
                  required
                  placeholder="5.00"
                  className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Rule Description
                </label>
                <input
                  type="text"
                  name="description"
                  placeholder="Optional note"
                  className="mt-1 w-full rounded-md border border-white/[0.12] bg-[#111114] px-3 py-1.5 text-xs text-white placeholder:text-zinc-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300">
                <input
                  type="checkbox"
                  name="isNoShowDefault"
                  className="rounded border-white/20 bg-[#111114] accent-white"
                />
                Use as default Matchday No-Show fine
              </label>

              <button
                type="submit"
                disabled={isAddingTariff}
                className="rounded-md bg-white px-4 py-1.5 text-xs font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-50"
              >
                Save Tariff Rule
              </button>
            </div>
          </form>
        )}

        <div className="mt-4 divide-y divide-white/[0.08]">
          {tariffs.map((t) => (
            <div
              key={t.id}
              className="flex items-center justify-between gap-3 py-2.5 text-xs"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2 font-bold text-white">
                  <span>{t.title}</span>
                  {t.isNoShowDefault && (
                    <span className="rounded border border-white/[0.15] bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-200">
                      Default No-Show
                    </span>
                  )}
                </div>
                {t.description && (
                  <div className="text-[11px] text-zinc-400">
                    {t.description}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3">
                <span className="num text-sm font-extrabold text-white">
                  {formatPence(t.amountPence)}
                </span>
                {canDumpFines && showManageTariff && (
                  <form action={deleteFineTariffAction}>
                    <input type="hidden" name="teamId" value={teamId} />
                    <input type="hidden" name="teamSlug" value={teamSlug} />
                    <input type="hidden" name="tariffId" value={t.id} />
                    <button
                      type="submit"
                      aria-label={`Delete ${t.title}`}
                      className="text-zinc-500 transition hover:text-[#EF4444]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </form>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
