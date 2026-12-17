"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X, Check, Minus, Plus, Award } from "lucide-react";
import {
  saveMatchStatsBatchAction,
  type MatchStatBatchEntry,
} from "@/app/actions/post-match";
import type { TeamStatConfig } from "@/lib/stat-config";
import type { AppearanceType } from "@prisma/client";

export interface BatchStatsSquadMember {
  id: string;
  displayName: string;
  shirtNumber: number | null;
}

export interface BatchStatsExistingAppearance {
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
}

export interface BatchStatsFixtureInfo {
  id: string;
  opponent: string;
  teamGoals: number | null;
  opponentGoals: number | null;
  appearances: BatchStatsExistingAppearance[];
}

interface PlayerDraftRow {
  squadMemberId: string;
  played: boolean;
  appearanceType: AppearanceType;
  minutesPlayed: number;
  goals: number;
  assists: number;
  cleanSheet: boolean;
  yellowCards: number;
  redCards: number;
  sinBins: number;
  isMotm: boolean;
}

function StepperControl({
  label,
  value,
  onChange,
  step = 1,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  step?: number;
  disabled?: boolean;
}) {
  return (
    <div className="inline-flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#111114]/90 px-1.5 py-1">
      <span className="px-1 text-[11px] font-semibold text-slate-400">
        {label}
      </span>
      <button
        type="button"
        disabled={disabled || value <= 0}
        onClick={() => onChange(Math.max(0, value - step))}
        aria-label={`Decrease ${label}`}
        className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-800 text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
      >
        <Minus className="h-3 w-3" />
      </button>
      <span className="min-w-[1.5rem] text-center text-xs font-bold tabular-nums text-white">
        {value}
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(value + step)}
        aria-label={`Increase ${label}`}
        className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-800 text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
      >
        <Plus className="h-3 w-3" />
      </button>
    </div>
  );
}

export function MatchStatsBatchModal({
  teamId,
  fixture,
  squadMembers,
  statConfig,
  defaultDurationMins,
  onClose,
}: {
  teamId: string;
  fixture: BatchStatsFixtureInfo;
  squadMembers: BatchStatsSquadMember[];
  statConfig: TeamStatConfig;
  defaultDurationMins: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const existingByMember = new Map(
    fixture.appearances.map((a) => [a.squadMemberId, a])
  );

  const [rows, setRows] = useState<PlayerDraftRow[]>(() =>
    squadMembers.map((member) => {
      const existing = existingByMember.get(member.id);
      const played = Boolean(
        existing && existing.appearanceType !== "NO_SHOW"
      );
      return {
        squadMemberId: member.id,
        played,
        appearanceType:
          existing && existing.appearanceType !== "NO_SHOW"
            ? existing.appearanceType
            : "STARTER",
        minutesPlayed: existing?.minutesPlayed ?? defaultDurationMins,
        goals: existing?.goals ?? 0,
        assists: existing?.assists ?? 0,
        cleanSheet: existing?.cleanSheet ?? false,
        yellowCards: existing?.yellowCards ?? 0,
        redCards: existing?.redCards ?? 0,
        sinBins: existing?.sinBins ?? 0,
        isMotm: existing?.isMotm ?? false,
      };
    })
  );

  const updateRow = (
    squadMemberId: string,
    patch: Partial<PlayerDraftRow>
  ) => {
    setRows((prev) =>
      prev.map((row) =>
        row.squadMemberId === squadMemberId ? { ...row, ...patch } : row
      )
    );
  };

  const ourGoals = fixture.teamGoals ?? 0;
  const oppGoals = fixture.opponentGoals ?? 0;
  const playedCount = rows.filter((r) => r.played).length;
  const totalGoalsLogged = rows
    .filter((r) => r.played)
    .reduce((sum, r) => sum + r.goals, 0);

  const tallyBadgeClass =
    totalGoalsLogged === ourGoals
      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
      : totalGoalsLogged < ourGoals
      ? "border-amber-500/40 bg-amber-500/15 text-amber-200"
      : "border-rose-500/40 bg-rose-500/15 text-rose-200";

  const handleSave = () => {
    setError(null);
    const entries: MatchStatBatchEntry[] = rows.map((r) => ({
      squadMemberId: r.squadMemberId,
      played: r.played,
      ...(statConfig.starterSub ? { appearanceType: r.appearanceType } : {}),
      ...(statConfig.minutes ? { minutesPlayed: r.minutesPlayed } : {}),
      ...(statConfig.goals ? { goals: r.goals } : {}),
      ...(statConfig.assists ? { assists: r.assists } : {}),
      ...(statConfig.cleanSheets ? { cleanSheet: r.cleanSheet } : {}),
      ...(statConfig.cards
        ? {
            yellowCards: r.yellowCards,
            redCards: r.redCards,
            sinBins: r.sinBins,
          }
        : {}),
      ...(statConfig.motm ? { isMotm: r.isMotm } : {}),
    }));

    startTransition(async () => {
      const res = await saveMatchStatsBatchAction(teamId, fixture.id, entries);
      if (res.error) {
        setError(res.error);
      } else {
        router.refresh();
        onClose();
      }
    });
  };

  const memberById = new Map(squadMembers.map((m) => [m.id, m]));

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="batch-stats-modal-title"
    >
      <div className="flex max-h-[85dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111114] shadow-2xl sm:rounded-lg">
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-white/[0.08] px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3
                id="batch-stats-modal-title"
                className="truncate text-base font-extrabold text-white"
              >
                vs {fixture.opponent}
              </h3>
              <span className="rounded-lg bg-slate-800 px-2.5 py-0.5 text-xs font-black text-white">
                {ourGoals} – {oppGoals}
              </span>
            </div>
            {statConfig.goals && (
              <div className="mt-2">
                <span
                  className={`inline-flex items-center rounded-lg border px-2.5 py-0.5 text-xs font-bold ${tallyBadgeClass}`}
                >
                  Goals logged: {totalGoalsLogged} / {ourGoals}
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            disabled={isPending}
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:opacity-50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Squad list */}
        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3 sm:px-5">
          {squadMembers.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              No active squad members found.
            </p>
          ) : (
            rows.map((row) => {
              const member = memberById.get(row.squadMemberId);
              if (!member) return null;

              return (
                <div
                  key={row.squadMemberId}
                  className={`rounded-xl border px-3 py-2.5 transition ${
                    row.played
                      ? "border-slate-700 bg-slate-900/90"
                      : "border-slate-800/80 bg-slate-900/35 opacity-70"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {member.shirtNumber !== null && (
                        <span className="inline-flex h-6 min-w-[1.5rem] items-center justify-center rounded-md bg-slate-800 px-1 text-[11px] font-bold text-slate-300">
                          {member.shirtNumber}
                        </span>
                      )}
                      <span className="truncate text-sm font-semibold text-white">
                        {member.displayName}
                      </span>
                    </div>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() =>
                        updateRow(row.squadMemberId, { played: !row.played })
                      }
                      aria-pressed={row.played}
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                        row.played
                          ? "border-emerald-500/50 bg-emerald-500/20 text-emerald-300"
                          : "border-slate-700 bg-slate-800 text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <Check
                        className={`h-3.5 w-3.5 ${
                          row.played ? "opacity-100" : "opacity-30"
                        }`}
                      />
                      Played
                    </button>
                  </div>

                  {row.played && (
                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      {statConfig.starterSub && (
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() =>
                            updateRow(row.squadMemberId, {
                              appearanceType:
                                row.appearanceType === "STARTER"
                                  ? "SUB_PLAYED"
                                  : "STARTER",
                            })
                          }
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                            row.appearanceType === "STARTER"
                              ? "border-sky-500/40 bg-sky-500/15 text-sky-200"
                              : "border-slate-700 bg-slate-800 text-slate-300"
                          }`}
                        >
                          {row.appearanceType === "STARTER" ? "Starter" : "Sub"}
                        </button>
                      )}

                      {statConfig.goals && (
                        <StepperControl
                          label="Goals"
                          value={row.goals}
                          disabled={isPending}
                          onChange={(goals) =>
                            updateRow(row.squadMemberId, { goals })
                          }
                        />
                      )}

                      {statConfig.assists && (
                        <StepperControl
                          label="Assists"
                          value={row.assists}
                          disabled={isPending}
                          onChange={(assists) =>
                            updateRow(row.squadMemberId, { assists })
                          }
                        />
                      )}

                      {statConfig.minutes && (
                        <StepperControl
                          label="Mins"
                          value={row.minutesPlayed}
                          step={5}
                          disabled={isPending}
                          onChange={(minutesPlayed) =>
                            updateRow(row.squadMemberId, { minutesPlayed })
                          }
                        />
                      )}

                      {statConfig.cleanSheets && (
                        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#111114]/90 px-2.5 py-1 text-[11px] font-semibold text-slate-200">
                          <input
                            type="checkbox"
                            disabled={isPending}
                            checked={row.cleanSheet}
                            onChange={(e) =>
                              updateRow(row.squadMemberId, {
                                cleanSheet: e.target.checked,
                              })
                            }
                            className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 accent-emerald-500"
                          />
                          CS
                        </label>
                      )}

                      {statConfig.motm && (
                        <label
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
                            row.isMotm
                              ? "border-amber-500/50 bg-amber-500/20 text-amber-200"
                              : "border-white/[0.08] bg-[#111114]/90 text-slate-300"
                          }`}
                        >
                          <input
                            type="checkbox"
                            disabled={isPending}
                            checked={row.isMotm}
                            onChange={(e) =>
                              updateRow(row.squadMemberId, {
                                isMotm: e.target.checked,
                              })
                            }
                            className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 accent-amber-400"
                          />
                          <Award className="h-3.5 w-3.5" />
                          MOTM
                        </label>
                      )}

                      {statConfig.cards && (
                        <>
                          <StepperControl
                            label="YC"
                            value={row.yellowCards}
                            disabled={isPending}
                            onChange={(yellowCards) =>
                              updateRow(row.squadMemberId, { yellowCards })
                            }
                          />
                          <StepperControl
                            label="RC"
                            value={row.redCards}
                            disabled={isPending}
                            onChange={(redCards) =>
                              updateRow(row.squadMemberId, { redCards })
                            }
                          />
                          <StepperControl
                            label="SB"
                            value={row.sinBins}
                            disabled={isPending}
                            onChange={(sinBins) =>
                              updateRow(row.squadMemberId, { sinBins })
                            }
                          />
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-white/[0.08] bg-[#111114] px-4 py-3 sm:px-5">
          {error && (
            <div className="mb-2.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-medium text-slate-400">
              {playedCount} {playedCount === 1 ? "player" : "players"} selected
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isPending}
                onClick={onClose}
                className="rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={handleSave}
                className="rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow-sm transition hover:opacity-90 disabled:opacity-50"
              >
                {isPending ? "Saving..." : "Save Stats"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
