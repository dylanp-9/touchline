"use client";

import { useActionState, useEffect, useState } from "react";
import { AlertTriangle, Check, Clock, Coins, Save, Trash2 } from "lucide-react";
import {
  deleteTeamAction,
  updateTeamBrandingAction,
} from "@/app/actions/auth-clubs";
import { MATCH_FORMAT_LIST } from "@/lib/formats";
import { KitAndBadgePicker } from "@/components/KitAndBadgePicker";
import { penceToInputPounds } from "@/lib/money";
import type { KitPattern, MatchFeeMode, MatchFormat } from "@prisma/client";

const RSVP_CUTOFF_OPTIONS = [
  { value: "", label: "None / Off" },
  { value: "12", label: "12 hours before KO" },
  { value: "24", label: "24 hours before KO" },
  { value: "48", label: "48 hours before KO" },
  { value: "72", label: "72 hours before KO" },
];

export function TeamSettingsForm({
  team,
  canManage,
  isClubOwner = false,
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
    defaultRsvpCutoffHours: number | null;
  };
  canManage: boolean;
  isClubOwner?: boolean;
}) {
  const [state, action, isPending] = useActionState(
    updateTeamBrandingAction,
    null
  );
  const [deleteState, deleteAction, isDeleting] = useActionState(
    deleteTeamAction,
    null
  );

  const [nameDraft, setNameDraft] = useState(team.name);
  const [selectedFormat, setSelectedFormat] = useState<MatchFormat>(
    team.format
  );
  const [feeMode, setFeeMode] = useState<MatchFeeMode>(team.matchFeeMode);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [confirmDeleteName, setConfirmDeleteName] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    if (state?.success) {
      setHasUnsavedChanges(false);
    }
  }, [state?.success]);

  if (!canManage) {
    return (
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-6 text-sm text-zinc-300">
        Only team managers can edit club crests, kit colours, and match format
        settings.
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      <form
        action={action}
        onChange={() => setHasUnsavedChanges(true)}
        className="space-y-8 rounded-lg border border-white/[0.08] bg-[#111114] p-6 sm:p-8"
      >
        <input type="hidden" name="teamId" value={team.id} />
        <input type="hidden" name="teamSlug" value={team.slug} />

        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Team Configuration
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white">
            Kit, Badge &amp; Team Settings
          </h1>
          <p className="mt-1 text-sm text-zinc-400">
            Upload your club crest, pick your shirt pattern &amp; colours, and
            update your match format, RSVP cutoff, or default match fee policy.
          </p>
        </div>

        {state?.error && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            {state.error}
          </div>
        )}
        {state?.success && (
          <div className="rounded-lg border border-white/[0.14] bg-white/[0.06] px-4 py-3 text-sm text-zinc-100">
            {state.success}
          </div>
        )}

        {/* Badge & Kit Studio */}
        <section className="space-y-4">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            1. Club Badge &amp; Shirt Kit Studio
          </h2>

          <KitAndBadgePicker
            teamNamePreview={nameDraft || team.name}
            defaultPrimaryHex={team.primaryKitHex}
            defaultSecondaryHex={team.secondaryKitHex}
            defaultKitPattern={team.kitPattern}
            defaultBadgeDataUrl={team.badgeDataUrl}
          />
        </section>

        {/* Team Identity, Format & RSVP Cutoff */}
        <section className="space-y-4 border-t border-white/[0.08] pt-6">
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
            2. Team Identity, Format &amp; RSVP Cutoff
          </h2>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Team Name
              </label>
              <input
                type="text"
                name="teamName"
                required
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white focus:border-white/30 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-300">
                Home Pitch / Venue
              </label>
              <input
                type="text"
                name="homeVenue"
                defaultValue={team.homeVenue ?? ""}
                placeholder="e.g. Oakwood Rec Pitch 1 / Goals Pitch 4"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-2 block text-xs font-medium text-zinc-300">
              Match Format
            </label>
            <input type="hidden" name="format" value={selectedFormat} />
            <div className="grid grid-cols-2 gap-2.5">
              {MATCH_FORMAT_LIST.map((fmt) => {
                const active = selectedFormat === fmt.format;
                return (
                  <button
                    key={fmt.format}
                    type="button"
                    onClick={() => {
                      setSelectedFormat(fmt.format);
                      setHasUnsavedChanges(true);
                    }}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-left transition ${
                      active
                        ? "border-white bg-white/[0.08] ring-1 ring-white/40"
                        : "border-white/[0.08] bg-[#050507]/80 hover:border-white/[0.18]"
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="shrink-0 rounded-md bg-white/[0.08] px-2 py-0.5 font-mono text-xs font-bold text-white">
                        {fmt.shortBadge}
                      </span>
                      <span className="truncate text-xs font-semibold text-zinc-200">
                        {fmt.label}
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

          <div className="max-w-sm">
            <label
              htmlFor="defaultRsvpCutoffHours"
              className="flex items-center gap-1.5 text-xs font-medium text-zinc-300"
            >
              <Clock className="h-3.5 w-3.5 text-zinc-400" />
              Default RSVP Cutoff
            </label>
            <select
              id="defaultRsvpCutoffHours"
              name="defaultRsvpCutoffHours"
              defaultValue={
                team.defaultRsvpCutoffHours
                  ? String(team.defaultRsvpCutoffHours)
                  : ""
              }
              className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white focus:border-white/30 focus:outline-none"
            >
              {RSVP_CUTOFF_OPTIONS.map((opt) => (
                <option key={opt.value || "none"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-zinc-500">
              Automatically applied as the default RSVP deadline for new
              fixtures.
            </p>
          </div>
        </section>

        {/* Default Match Fee Policy */}
        <section className="space-y-4 border-t border-white/[0.08] pt-6">
          <div className="flex items-center gap-2">
            <Coins className="h-4 w-4 text-zinc-400" />
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-400">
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
              className={`rounded-lg border p-3.5 text-left transition ${
                feeMode === "FLAT_MATCH_FEE"
                  ? "border-white bg-white/[0.08] ring-1 ring-white/40"
                  : "border-white/[0.08] bg-[#050507]/80 hover:border-white/[0.18]"
              }`}
            >
              <div className="text-sm font-bold text-white">Flat Match Fee</div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Single match fee for everyone who plays.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setFeeMode("TIERED_APPEARANCE");
                setHasUnsavedChanges(true);
              }}
              className={`rounded-lg border p-3.5 text-left transition ${
                feeMode === "TIERED_APPEARANCE"
                  ? "border-white bg-white/[0.08] ring-1 ring-white/40"
                  : "border-white/[0.08] bg-[#050507]/80 hover:border-white/[0.18]"
              }`}
            >
              <div className="text-sm font-bold text-white">
                Starter vs Sub Tiers
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Optional different rates for starters &amp; subs.
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setFeeMode("PITCH_COST_SPLIT");
                setHasUnsavedChanges(true);
              }}
              className={`rounded-lg border p-3.5 text-left transition ${
                feeMode === "PITCH_COST_SPLIT"
                  ? "border-white bg-white/[0.08] ring-1 ring-white/40"
                  : "border-white/[0.08] bg-[#050507]/80 hover:border-white/[0.18]"
              }`}
            >
              <div className="text-sm font-bold text-white">
                Pitch-Cost Splitter
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Divide pitch hire across players who played.
              </p>
            </button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {feeMode === "FLAT_MATCH_FEE" || feeMode === "TIERED_APPEARANCE" ? (
              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  {feeMode === "TIERED_APPEARANCE"
                    ? "Starter Fee (£)"
                    : "Flat Match Fee (£)"}
                </label>
                <input
                  type="text"
                  name="starterFeePounds"
                  defaultValue={penceToInputPounds(team.starterFeePence)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-white/30 focus:outline-none"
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
                <label className="block text-xs font-medium text-zinc-300">
                  Sub Played Fee (£)
                </label>
                <input
                  type="text"
                  name="subPlayedFeePounds"
                  defaultValue={penceToInputPounds(team.subPlayedFeePence)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-white/30 focus:outline-none"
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
                <label className="block text-xs font-medium text-zinc-300">
                  Pitch Split Cost (£)
                </label>
                <input
                  type="text"
                  name="defaultPitchCostPounds"
                  defaultValue={penceToInputPounds(team.defaultPitchCostPence)}
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white focus:border-white/30 focus:outline-none"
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
              <label className="block text-xs font-medium text-zinc-300">
                Matchday No-Show Fine (£)
              </label>
              <input
                type="text"
                name="noShowFinePounds"
                defaultValue={penceToInputPounds(team.noShowFinePence)}
                placeholder="0.00 to disable"
                className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>
        </section>

        <div className="flex justify-end border-t border-white/[0.08] pt-6">
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-2.5 text-sm font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
          >
            <Save className="h-4 w-4" />
            {isPending ? "Saving..." : "Save Settings"}
          </button>
        </div>

        {hasUnsavedChanges && (
          <div className="fixed bottom-16 left-4 right-4 z-40 mx-auto flex max-w-3xl items-center justify-between gap-3 rounded-lg border border-white/[0.14] bg-[#111114]/95 px-4 py-3 shadow-2xl backdrop-blur sm:bottom-4">
            <span className="text-xs font-semibold text-zinc-200">
              You have unsaved changes
            </span>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
            >
              <Save className="h-3.5 w-3.5" />
              {isPending ? "Saving..." : "Save Changes"}
            </button>
          </div>
        )}
      </form>

      {isClubOwner && (
        <section className="rounded-lg border border-rose-500/30 bg-[#111114] p-6 sm:p-8">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-500/30 bg-rose-500/10">
                <AlertTriangle className="h-4 w-4 text-rose-400" />
              </div>
              <div>
                <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-rose-300">
                  Danger Zone
                </h2>
                <p className="mt-1 text-xs text-zinc-400">
                  Permanently delete <strong className="text-zinc-200">{team.name}</strong> and all of its fixtures, squad records, stats, and financial ledger entries. This action cannot be undone.
                </p>
              </div>
            </div>

            {!showDeleteConfirm && (
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(true)}
                className="shrink-0 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-500/20"
              >
                Delete Team
              </button>
            )}
          </div>

          {showDeleteConfirm && (
            <form
              action={deleteAction}
              className="mt-5 space-y-4 border-t border-white/[0.08] pt-5"
            >
              <input type="hidden" name="teamId" value={team.id} />

              {deleteState?.error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  {deleteState.error}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-300">
                  Type{" "}
                  <span className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-white">
                    {team.name}
                  </span>{" "}
                  to confirm permanent deletion
                </label>
                <input
                  type="text"
                  name="confirmTeamName"
                  value={confirmDeleteName}
                  onChange={(e) => setConfirmDeleteName(e.target.value)}
                  placeholder={team.name}
                  autoComplete="off"
                  className="mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white placeholder:text-zinc-600 focus:border-rose-500/60 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteConfirm(false);
                    setConfirmDeleteName("");
                  }}
                  className="rounded-lg border border-white/[0.1] px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-white/[0.05]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isDeleting || confirmDeleteName !== team.name}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isDeleting ? "Deleting..." : "Permanently Delete Team"}
                </button>
              </div>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
