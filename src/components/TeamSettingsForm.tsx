"use client";

import { useActionState, useEffect, useState } from "react";
import { Check, Save, Coins } from "lucide-react";
import { updateTeamBrandingAction } from "@/app/actions/auth-clubs";
import { MATCH_FORMAT_LIST } from "@/lib/formats";
import { KitAndBadgePicker } from "@/components/KitAndBadgePicker";
import { penceToInputPounds } from "@/lib/money";
import type { KitPattern, MatchFeeMode, MatchFormat } from "@prisma/client";

export function TeamSettingsForm({
  team,
  canManage,
}: {
  team: {
    id: string;
    slug: string;
    name: string;
    format: MatchFormat;
    homeVenue: string | null;
    primaryKitHex: string;
    secondaryKitHex: string;
    kitPattern: KitPattern;
    badgeDataUrl: string | null;
    matchFeeMode: MatchFeeMode;
    starterFeePence: number;
    subPlayedFeePence: number;
    defaultPitchCostPence: number;
    noShowFinePence: number;
  };
  canManage: boolean;
}) {
  const [state, action, isPending] = useActionState(
    updateTeamBrandingAction,
    null
  );
  const [nameDraft, setNameDraft] = useState(team.name);
  const [selectedFormat, setSelectedFormat] = useState<MatchFormat>(
    team.format
  );
  const [feeMode, setFeeMode] = useState<MatchFeeMode>(team.matchFeeMode);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);

  useEffect(() => {
    if (state?.success) {
      setHasUnsavedChanges(false);
    }
  }, [state?.success]);

  if (!canManage) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 text-sm text-slate-300">
        Only team managers can edit club crests, kit colours, and match format
        settings.
      </div>
    );
  }

  return (
    <form
      action={action}
      onChange={() => setHasUnsavedChanges(true)}
      className="max-w-3xl space-y-8 rounded-2xl border border-slate-800 bg-slate-900/80 p-6 sm:p-8"
    >
      <input type="hidden" name="teamId" value={team.id} />
      <input type="hidden" name="teamSlug" value={team.slug} />

      <div>
        <h1 className="text-2xl font-extrabold text-white">
          Kit, Badge & Team Settings
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Upload your club crest, pick your shirt pattern & colours, and update
          your match format or default match fee policy.
        </p>
      </div>

      {state?.error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {state.error}
        </div>
      )}
      {state?.success && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {state.success}
        </div>
      )}

      {/* Badge & Kit Studio */}
      <section className="space-y-4">
        <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
          1. Club Badge & Shirt Kit Studio
        </h2>

        <KitAndBadgePicker
          teamNamePreview={nameDraft || team.name}
          defaultPrimaryHex={team.primaryKitHex}
          defaultSecondaryHex={team.secondaryKitHex}
          defaultKitPattern={team.kitPattern}
          defaultBadgeDataUrl={team.badgeDataUrl}
        />
      </section>

      {/* Team Identity & Format */}
      <section className="space-y-4 border-t border-slate-800 pt-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
          2. Team Name, Venue & Match Format
        </h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Team Name
            </label>
            <input
              type="text"
              name="teamName"
              required
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Home Pitch / Venue
            </label>
            <input
              type="text"
              name="homeVenue"
              defaultValue={team.homeVenue ?? ""}
              placeholder="e.g. Oakwood Rec Pitch 1 / Goals Pitch 4"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <input type="hidden" name="format" value={selectedFormat} />
        <div className="grid gap-3 sm:grid-cols-3">
          {MATCH_FORMAT_LIST.map((fmt) => {
            const active = selectedFormat === fmt.format;
            return (
              <button
                key={fmt.format}
                type="button"
                onClick={() => setSelectedFormat(fmt.format)}
                className={`flex flex-col items-start rounded-xl border p-3 text-left transition ${
                  active
                    ? "border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500"
                    : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                }`}
              >
                <div className="flex w-full items-center justify-between">
                  <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-bold text-emerald-300">
                    {fmt.shortBadge}
                  </span>
                  {active && <Check className="h-4 w-4 text-emerald-400" />}
                </div>
                <div className="mt-1.5 text-xs font-bold text-white">
                  {fmt.label}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Default Match Fee Policy */}
      <section className="space-y-4 border-t border-slate-800 pt-6">
        <div className="flex items-center gap-2">
          <Coins className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
            3. Default Match Fee Policy
          </h2>
        </div>

        <input type="hidden" name="matchFeeMode" value={feeMode} />
        <div className="grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setFeeMode("FLAT_MATCH_FEE");
              setHasUnsavedChanges(true);
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              feeMode === "FLAT_MATCH_FEE"
                ? "border-team-accent bg-team-accent/15"
                : "border-slate-800 bg-slate-950/60"
            }`}
          >
            <div className="text-sm font-bold text-white">Flat Match Fee</div>
            <p className="mt-0.5 text-xs text-slate-400">
              Single match fee for everyone who plays.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setFeeMode("TIERED_APPEARANCE");
              setHasUnsavedChanges(true);
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              feeMode === "TIERED_APPEARANCE"
                ? "border-team-accent bg-team-accent/15"
                : "border-slate-800 bg-slate-950/60"
            }`}
          >
            <div className="text-sm font-bold text-white">
              Starter vs Sub Tiers
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Optional different rates for starters & subs.
            </p>
          </button>

          <button
            type="button"
            onClick={() => {
              setFeeMode("PITCH_COST_SPLIT");
              setHasUnsavedChanges(true);
            }}
            className={`rounded-xl border p-3.5 text-left transition ${
              feeMode === "PITCH_COST_SPLIT"
                ? "border-team-accent bg-team-accent/15"
                : "border-slate-800 bg-slate-950/60"
            }`}
          >
            <div className="text-sm font-bold text-white">
              Pitch-Cost Splitter
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Divide pitch hire across players who played.
            </p>
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {feeMode === "FLAT_MATCH_FEE" || feeMode === "TIERED_APPEARANCE" ? (
            <div>
              <label className="block text-xs font-medium text-slate-300">
                {feeMode === "TIERED_APPEARANCE"
                  ? "Starter Fee (£)"
                  : "Flat Match Fee (£)"}
              </label>
              <input
                type="text"
                name="starterFeePounds"
                defaultValue={penceToInputPounds(team.starterFeePence)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
          ) : (
            <input
              type="hidden"
              name="starterFeePounds"
              value={penceToInputPounds(team.starterFeePence)}
            />
          )}

          {feeMode === "TIERED_APPEARANCE" ? (
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Sub Played Fee (£)
              </label>
              <input
                type="text"
                name="subPlayedFeePounds"
                defaultValue={penceToInputPounds(team.subPlayedFeePence)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
          ) : (
            <input
              type="hidden"
              name="subPlayedFeePounds"
              value={penceToInputPounds(team.subPlayedFeePence)}
            />
          )}

          {feeMode === "PITCH_COST_SPLIT" ? (
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Pitch Split Cost (£)
              </label>
              <input
                type="text"
                name="defaultPitchCostPounds"
                defaultValue={penceToInputPounds(team.defaultPitchCostPence)}
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
          ) : (
            <input
              type="hidden"
              name="defaultPitchCostPounds"
              value={penceToInputPounds(team.defaultPitchCostPence)}
            />
          )}

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Matchday No-Show Fine (£)
            </label>
            <input
              type="text"
              name="noShowFinePounds"
              defaultValue={penceToInputPounds(team.noShowFinePence)}
              placeholder="0.00 to disable"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
            />
          </div>
        </div>
      </section>

      <div className="flex justify-end border-t border-slate-800 pt-6">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-team-accent px-6 py-3 text-sm font-bold text-team-ink shadow-lg transition hover:opacity-90 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {isPending ? "Saving..." : "Save Badge, Kit & Settings"}
        </button>
      </div>

      {hasUnsavedChanges && (
        <div className="fixed bottom-16 left-4 right-4 z-40 mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-2xl border border-slate-700/80 bg-slate-900/95 px-4 py-3 shadow-2xl backdrop-blur sm:bottom-4">
          <span className="text-xs font-semibold text-slate-200">
            You have unsaved changes
          </span>
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow transition hover:opacity-90 disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {isPending ? "Saving..." : "Save Changes"}
          </button>
        </div>
      )}
    </form>
  );
}
