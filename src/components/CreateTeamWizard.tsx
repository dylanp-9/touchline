"use client";

import { useActionState, useState } from "react";
import { Shield, Check, Coins } from "lucide-react";
import { createClubAndTeamAction } from "@/app/actions/auth-clubs";
import { MATCH_FORMAT_LIST } from "@/lib/formats";
import { KitAndBadgePicker } from "@/components/KitAndBadgePicker";
import type { MatchFeeMode, MatchFormat } from "@prisma/client";

export interface ManageableClubOption {
  id: string;
  name: string;
  shortName: string | null;
}

export function CreateTeamWizard({
  existingClubs,
}: {
  existingClubs: ManageableClubOption[];
}) {
  const [state, action, isPending] = useActionState(
    createClubAndTeamAction,
    null
  );
  const [clubMode, setClubMode] = useState<"existing" | "new">(
    existingClubs.length > 0 ? "existing" : "new"
  );
  const [selectedFormat, setSelectedFormat] =
    useState<MatchFormat>("ELEVEN_A_SIDE");
  const [feeMode, setFeeMode] = useState<MatchFeeMode>("FLAT_MATCH_FEE");
  const [teamNameDraft, setTeamNameDraft] = useState("");

  const handleFormatSelect = (fmt: MatchFormat) => {
    setSelectedFormat(fmt);
    if (
      fmt === "FIVE_A_SIDE" ||
      fmt === "SIX_A_SIDE" ||
      fmt === "SEVEN_A_SIDE"
    ) {
      setFeeMode("PITCH_COST_SPLIT");
    } else {
      setFeeMode("FLAT_MATCH_FEE");
    }
  };

  return (
    <form
      action={action}
      className="mx-auto max-w-3xl space-y-8 rounded-2xl border border-slate-800 bg-slate-900/80 p-6 sm:p-8"
    >
      <div>
        <h1 className="text-2xl font-bold text-white">Create a New Team</h1>
        <p className="mt-1 text-sm text-slate-400">
          Set up an 11-a-side squad now, or add a midweek 7-a-side / 5-a-side
          team under your club with custom kit colours and your uploaded club
          badge.
        </p>
      </div>

      {state?.error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {state.error}
        </div>
      )}

      {/* Step 1: Club Ownership */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
            1. Club Details
          </h2>
          {existingClubs.length > 0 && (
            <div className="inline-flex rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
              <button
                type="button"
                onClick={() => setClubMode("existing")}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  clubMode === "existing"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                Existing Club
              </button>
              <button
                type="button"
                onClick={() => setClubMode("new")}
                className={`rounded-lg px-3 py-1 font-semibold transition ${
                  clubMode === "new"
                    ? "bg-emerald-600 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                + New Club
              </button>
            </div>
          )}
        </div>

        {clubMode === "existing" && existingClubs.length > 0 ? (
          <div>
            <label className="block text-xs font-medium text-slate-300">
              Select Club
            </label>
            <select
              name="existingClubId"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              {existingClubs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.shortName ? `(${c.shortName})` : ""}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">
                Club Name
              </label>
              <input
                type="text"
                name="clubName"
                required
                placeholder="e.g. Parkside Athletic FC"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Short Initials
              </label>
              <input
                type="text"
                name="clubShortName"
                maxLength={5}
                placeholder="PAFC"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm uppercase text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        )}
      </section>

      {/* Step 2: Match Format */}
      <section className="space-y-3 border-t border-slate-800 pt-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
          2. Match Format (11s Now, 5s / 7s Anytime)
        </h2>
        <input type="hidden" name="format" value={selectedFormat} />
        <div className="grid gap-3 sm:grid-cols-3">
          {MATCH_FORMAT_LIST.map((fmt) => {
            const active = selectedFormat === fmt.format;
            return (
              <button
                key={fmt.format}
                type="button"
                onClick={() => handleFormatSelect(fmt.format)}
                className={`flex flex-col items-start rounded-xl border p-3.5 text-left transition ${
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
                <div className="mt-2 text-sm font-bold text-white">
                  {fmt.label}
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">
                  {fmt.playersOnPitch} on pitch • {fmt.defaultDurationMins}m •{" "}
                  {fmt.rollingSubs ? "Rolling subs" : "Standard subs"}
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 3: Team Identity, Badge & Kit Studio */}
      <section className="space-y-4 border-t border-slate-800 pt-6">
        <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
          3. Team Identity, Badge & Kit Colours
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
              value={teamNameDraft}
              onChange={(e) => setTeamNameDraft(e.target.value)}
              placeholder="e.g. Parkside Sunday First XI"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Home Pitch / Venue
            </label>
            <input
              type="text"
              name="homeVenue"
              placeholder="e.g. Hackney Marshes Pitch 12 / Goals Pitch 3"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Active Season
            </label>
            <input
              type="text"
              name="seasonName"
              defaultValue="2026/27 Season"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300">
              Primary League / Division Name
            </label>
            <input
              type="text"
              name="competitionName"
              defaultValue="Sunday Premier Division"
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <KitAndBadgePicker teamNamePreview={teamNameDraft || "FC"} />
      </section>

      {/* Step 4: Default Match Fee Model (stored strictly in integer pence) */}
      <section className="space-y-4 border-t border-slate-800 pt-6">
        <div className="flex items-center gap-2">
          <Coins className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-emerald-400">
            4. Default Match Fee Mode (Changeable Anytime)
          </h2>
        </div>

        <input type="hidden" name="matchFeeMode" value={feeMode} />
        <div className="grid gap-3 sm:grid-cols-3">
          <button
            type="button"
            onClick={() => setFeeMode("FLAT_MATCH_FEE")}
            className={`rounded-xl border p-4 text-left transition ${
              feeMode === "FLAT_MATCH_FEE"
                ? "border-emerald-500 bg-emerald-500/10"
                : "border-slate-800 bg-slate-950/60"
            }`}
          >
            <div className="text-sm font-bold text-white">Flat Match Fee</div>
            <p className="mt-1 text-xs text-slate-400">
              One simple match fee for everyone who plays (standard for most
              Sunday League teams).
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFeeMode("TIERED_APPEARANCE")}
            className={`rounded-xl border p-4 text-left transition ${
              feeMode === "TIERED_APPEARANCE"
                ? "border-emerald-500 bg-emerald-500/10"
                : "border-slate-800 bg-slate-950/60"
            }`}
          >
            <div className="text-sm font-bold text-white">
              Starter vs Sub Tiers
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Optional: charge starters and subs played different rates.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setFeeMode("PITCH_COST_SPLIT")}
            className={`rounded-xl border p-4 text-left transition ${
              feeMode === "PITCH_COST_SPLIT"
                ? "border-emerald-500 bg-emerald-500/10"
                : "border-slate-800 bg-slate-950/60"
            }`}
          >
            <div className="text-sm font-bold text-white">
              Pitch-Cost Splitter
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Split total pitch hire across whoever plays on the night (ideal
              for 5s / 7s).
            </p>
          </button>
        </div>

        {feeMode === "FLAT_MATCH_FEE" ? (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Flat Match Fee (£ per player)
              </label>
              <input
                type="text"
                name="starterFeePounds"
                defaultValue="5.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Matchday No-Show Fine (£)
              </label>
              <input
                type="text"
                name="noShowFinePounds"
                defaultValue="10.00"
                placeholder="e.g. 10.00 or 0.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Optional Signing-On Fee (£)
              </label>
              <input
                type="text"
                name="defaultSigningOnPounds"
                defaultValue="50.00"
                placeholder="e.g. 50.00 or 0.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        ) : feeMode === "TIERED_APPEARANCE" ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Starter Match Fee (£)
              </label>
              <input
                type="text"
                name="starterFeePounds"
                defaultValue="7.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Sub Played Fee (£)
              </label>
              <input
                type="text"
                name="subPlayedFeePounds"
                defaultValue="4.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Matchday No-Show Fine (£)
              </label>
              <input
                type="text"
                name="noShowFinePounds"
                defaultValue="10.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Optional Signing-On Fee (£)
              </label>
              <input
                type="text"
                name="defaultSigningOnPounds"
                defaultValue="50.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Default Pitch Cost to Split (£)
              </label>
              <input
                type="text"
                name="defaultPitchCostPounds"
                defaultValue="68.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Matchday No-Show Fine (£)
              </label>
              <input
                type="text"
                name="noShowFinePounds"
                defaultValue="10.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-300">
                Optional Signing-On Fee (£)
              </label>
              <input
                type="text"
                name="defaultSigningOnPounds"
                defaultValue="0.00"
                className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
          <label className="flex items-center gap-2.5 text-xs font-medium text-slate-200">
            <input
              type="checkbox"
              name="addSelfAsPlayingManager"
              defaultChecked
              className="h-4 w-4 rounded border-slate-600 bg-slate-900 text-emerald-500"
            />
            I also play in this squad (assign me to Full Member sub tier)
          </label>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400">My Position:</span>
            <select
              name="managerPreferredSlot"
              defaultValue="CM"
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
            >
              <option value="GK">GK</option>
              <option value="CB">CB</option>
              <option value="LB">LB</option>
              <option value="RB">RB</option>
              <option value="CDM">CDM</option>
              <option value="CM">CM</option>
              <option value="CAM">CAM</option>
              <option value="LW">LW</option>
              <option value="RW">RW</option>
              <option value="ST">ST</option>
            </select>
          </div>
        </div>
      </section>

      <div className="flex items-center justify-end gap-3 border-t border-slate-800 pt-6">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-950/60 transition hover:bg-emerald-500 disabled:opacity-60"
        >
          <Shield className="h-4 w-4" />
          {isPending ? "Creating Team..." : "Create Team & Build Squad"}
        </button>
      </div>
    </form>
  );
}
