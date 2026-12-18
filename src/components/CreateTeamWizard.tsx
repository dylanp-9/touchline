"use client";

import { useActionState, useCallback, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Coins, Shield } from "lucide-react";
import { createClubAndTeamAction } from "@/app/actions/auth-clubs";
import { MATCH_FORMAT_LIST } from "@/lib/formats";
import {
  KitAndBadgePicker,
  type KitAndBadgeValues,
} from "@/components/KitAndBadgePicker";
import type { KitPattern, MatchFeeMode, MatchFormat } from "@prisma/client";

export interface ManageableClubOption {
  id: string;
  name: string;
  shortName: string | null;
}

const SMALL_SIDED_FORMATS: MatchFormat[] = [
  "FIVE_A_SIDE",
  "SIX_A_SIDE",
  "SEVEN_A_SIDE",
];

const ELEVEN_A_SIDE_POSITIONS = [
  "GK",
  "CB",
  "LB",
  "RB",
  "CDM",
  "CM",
  "CAM",
  "LW",
  "RW",
  "ST",
] as const;

const SMALL_SIDED_POSITIONS = ["GK", "DEF", "MID", "FWD"] as const;

export function CreateTeamWizard({
  existingClubs,
}: {
  existingClubs: ManageableClubOption[];
}) {
  const [state, action, isPending] = useActionState(
    createClubAndTeamAction,
    null
  );

  // Wizard step state
  const [step, setStep] = useState<1 | 2>(1);
  const [stepError, setStepError] = useState<string | null>(null);

  // Step 1 controlled state
  const [clubMode, setClubMode] = useState<"existing" | "new">(
    existingClubs.length > 0 ? "existing" : "new"
  );
  const [existingClubId, setExistingClubId] = useState<string>(
    existingClubs[0]?.id ?? ""
  );
  const [clubName, setClubName] = useState("");
  const [clubShortName, setClubShortName] = useState("");
  const [selectedFormat, setSelectedFormat] =
    useState<MatchFormat>("ELEVEN_A_SIDE");
  const [teamName, setTeamName] = useState("");
  const [homeVenue, setHomeVenue] = useState("");
  const [seasonName, setSeasonName] = useState("2026/27 Season");
  const [competitionName, setCompetitionName] = useState(
    "Sunday Premier Division"
  );

  // Step 2 controlled state (preserved if user clicks Back)
  const [kitValues, setKitValues] = useState<KitAndBadgeValues>({
    primaryKitHex: "#059669",
    secondaryKitHex: "#ffffff",
    kitPattern: "SOLID" as KitPattern,
    badgeDataUrl: "",
  });
  const [feeMode, setFeeMode] = useState<MatchFeeMode>("FLAT_MATCH_FEE");
  const [hasManuallyChangedFeeMode, setHasManuallyChangedFeeMode] =
    useState(false);
  const [flatMatchFeePounds, setFlatMatchFeePounds] = useState("5.00");
  const [tieredStarterFeePounds, setTieredStarterFeePounds] = useState("7.00");
  const [subPlayedFeePounds, setSubPlayedFeePounds] = useState("4.00");
  const [defaultPitchCostPounds, setDefaultPitchCostPounds] = useState("68.00");
  const [noShowFinePounds, setNoShowFinePounds] = useState("10.00");
  const [defaultSigningOnPounds, setDefaultSigningOnPounds] = useState("");
  const [addSelfAsPlayingManager, setAddSelfAsPlayingManager] = useState(true);
  const [managerPreferredSlot, setManagerPreferredSlot] = useState("CM");

  const isSmallSided = SMALL_SIDED_FORMATS.includes(selectedFormat);
  const positionOptions = isSmallSided
    ? SMALL_SIDED_POSITIONS
    : ELEVEN_A_SIDE_POSITIONS;

  const handleKitValuesChange = useCallback((vals: KitAndBadgeValues) => {
    setKitValues(vals);
  }, []);

  const handleFormatSelect = (fmt: MatchFormat) => {
    setSelectedFormat(fmt);
    const nextIsSmallSided = SMALL_SIDED_FORMATS.includes(fmt);

    if (!hasManuallyChangedFeeMode) {
      setFeeMode(nextIsSmallSided ? "PITCH_COST_SPLIT" : "FLAT_MATCH_FEE");
    }

    const nextOptions: readonly string[] = nextIsSmallSided
      ? SMALL_SIDED_POSITIONS
      : ELEVEN_A_SIDE_POSITIONS;
    if (!nextOptions.includes(managerPreferredSlot)) {
      setManagerPreferredSlot(nextIsSmallSided ? "MID" : "CM");
    }
  };

  const handleManualFeeModeSelect = (nextMode: MatchFeeMode) => {
    setHasManuallyChangedFeeMode(true);
    setFeeMode(nextMode);
  };

  const handleContinueToStep2 = () => {
    if (clubMode === "new" || existingClubs.length === 0) {
      if (!clubName.trim()) {
        setStepError("Please enter a club name before continuing.");
        return;
      }
    }
    if (!teamName.trim()) {
      setStepError("Please enter a team name before continuing.");
      return;
    }
    setStepError(null);
    setStep(2);
  };

  const inputClasses =
    "mt-1.5 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-white/30 focus:outline-none";
  const labelClasses =
    "block text-[11px] font-semibold uppercase tracking-wider text-zinc-400";

  return (
    <form
      action={action}
      className="mx-auto max-w-3xl space-y-6 rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-8"
    >
      {/* Header & Monochrome Step Indicator */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
              {step === 1
                ? "Step 1 of 2 · Club & Format"
                : "Step 2 of 2 · Kit, Fees & Role"}
            </p>
            <h1 className="mt-1 font-display text-2xl font-bold uppercase tracking-tight text-white sm:text-3xl">
              Create a New Team
            </h1>
          </div>
          <span className="rounded-md border border-white/[0.08] bg-white/[0.06] px-2.5 py-1 text-xs font-semibold tabular-nums text-zinc-300">
            {step} / 2
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setStepError(null);
              setStep(1);
            }}
            className="group text-left"
          >
            <div
              className={`h-1 rounded-full transition ${
                step >= 1 ? "bg-white" : "bg-white/[0.1]"
              }`}
            />
            <span
              className={`mt-1.5 block text-[11px] font-semibold ${
                step === 1
                  ? "text-white"
                  : "text-zinc-400 group-hover:text-zinc-200"
              }`}
            >
              1. Club &amp; Format
            </span>
          </button>

          <button
            type="button"
            onClick={handleContinueToStep2}
            className="group text-left"
          >
            <div
              className={`h-1 rounded-full transition ${
                step === 2 ? "bg-white" : "bg-white/[0.1]"
              }`}
            />
            <span
              className={`mt-1.5 block text-[11px] font-semibold ${
                step === 2
                  ? "text-white"
                  : "text-zinc-500 group-hover:text-zinc-300"
              }`}
            >
              2. Kit, Fees &amp; Role
            </span>
          </button>
        </div>
      </div>

      {(state?.error || stepError) && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
          {stepError ?? state?.error}
        </div>
      )}

      {step === 1 ? (
        <div className="space-y-6">
          {/* Club Ownership */}
          <section className="space-y-4 border-t border-white/[0.08] pt-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-300">
                Club Details
              </h2>
              {existingClubs.length > 0 && (
                <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#050507] p-1 text-xs">
                  <button
                    type="button"
                    onClick={() => setClubMode("existing")}
                    className={`rounded-md px-3 py-1 font-semibold transition ${
                      clubMode === "existing"
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    Existing Club
                  </button>
                  <button
                    type="button"
                    onClick={() => setClubMode("new")}
                    className={`rounded-md px-3 py-1 font-semibold transition ${
                      clubMode === "new"
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    + New Club
                  </button>
                </div>
              )}
            </div>

            {clubMode === "existing" && existingClubs.length > 0 ? (
              <div>
                <label className={labelClasses}>Select Club</label>
                <select
                  name="existingClubId"
                  value={existingClubId}
                  onChange={(e) => setExistingClubId(e.target.value)}
                  className={inputClasses}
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
                  <label className={labelClasses}>Club Name</label>
                  <input
                    type="text"
                    name="clubName"
                    required
                    value={clubName}
                    onChange={(e) => setClubName(e.target.value)}
                    placeholder="e.g. Parkside Athletic FC"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Short Initials</label>
                  <input
                    type="text"
                    name="clubShortName"
                    maxLength={5}
                    value={clubShortName}
                    onChange={(e) => setClubShortName(e.target.value)}
                    placeholder="PAFC"
                    className={`${inputClasses} uppercase`}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Match Format (Compact 2x2 grid) */}
          <section className="space-y-3 border-t border-white/[0.08] pt-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-300">
              Match Format
            </h2>
            <div className="grid grid-cols-2 gap-2.5">
              {MATCH_FORMAT_LIST.map((fmt) => {
                const active = selectedFormat === fmt.format;
                return (
                  <button
                    key={fmt.format}
                    type="button"
                    onClick={() => handleFormatSelect(fmt.format)}
                    className={`flex flex-col items-start rounded-lg border p-3.5 text-left transition ${
                      active
                        ? "border-white/40 bg-white/[0.06]"
                        : "border-white/[0.08] bg-[#050507]/70 hover:border-white/[0.18]"
                    }`}
                  >
                    <div className="flex w-full items-center justify-between">
                      <span
                        className={`rounded-sm px-1.5 py-0.5 text-[10px] font-bold uppercase leading-none ${
                          active
                            ? "bg-white text-black"
                            : "bg-white/[0.08] text-zinc-300"
                        }`}
                      >
                        {fmt.shortBadge}
                      </span>
                      {active && <Check className="h-4 w-4 text-white" />}
                    </div>
                    <div className="mt-2 text-sm font-bold text-white">
                      {fmt.label}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">
                      {fmt.playersOnPitch} on pitch • {fmt.defaultDurationMins}m
                      • {fmt.rollingSubs ? "Rolling subs" : "Standard subs"}
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Team Identity & League */}
          <section className="space-y-4 border-t border-white/[0.08] pt-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-300">
              Team &amp; Competition
            </h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClasses}>Team Name</label>
                <input
                  type="text"
                  name="teamName"
                  required
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="e.g. Parkside Sunday First XI"
                  className={inputClasses}
                />
              </div>

              <div>
                <label className={labelClasses}>Home Pitch / Venue</label>
                <input
                  type="text"
                  name="homeVenue"
                  value={homeVenue}
                  onChange={(e) => setHomeVenue(e.target.value)}
                  placeholder="e.g. Hackney Marshes Pitch 12 / Goals Pitch 3"
                  className={inputClasses}
                />
              </div>

              <div>
                <label className={labelClasses}>Active Season</label>
                <input
                  type="text"
                  name="seasonName"
                  value={seasonName}
                  onChange={(e) => setSeasonName(e.target.value)}
                  className={inputClasses}
                />
              </div>

              <div>
                <label className={labelClasses}>
                  Primary League / Division Name
                </label>
                <input
                  type="text"
                  name="competitionName"
                  value={competitionName}
                  onChange={(e) => setCompetitionName(e.target.value)}
                  className={inputClasses}
                />
              </div>
            </div>
          </section>

          <div className="flex items-center justify-end border-t border-white/[0.08] pt-6">
            <button
              type="button"
              onClick={handleContinueToStep2}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold tracking-tight text-black transition hover:bg-zinc-200"
            >
              Continue to Kit &amp; Fees
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Hidden inputs to preserve Step 1 payload on submit */}
          {clubMode === "existing" && existingClubs.length > 0 ? (
            <input
              type="hidden"
              name="existingClubId"
              value={existingClubId}
            />
          ) : (
            <>
              <input type="hidden" name="clubName" value={clubName} />
              <input type="hidden" name="clubShortName" value={clubShortName} />
            </>
          )}
          <input type="hidden" name="format" value={selectedFormat} />
          <input type="hidden" name="teamName" value={teamName} />
          <input type="hidden" name="homeVenue" value={homeVenue} />
          <input type="hidden" name="seasonName" value={seasonName} />
          <input type="hidden" name="competitionName" value={competitionName} />

          {/* Kit & Badge Studio */}
          <section className="space-y-3 border-t border-white/[0.08] pt-6">
            <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-300">
              Kit &amp; Crest
            </h2>
            <KitAndBadgePicker
              teamNamePreview={teamName || "FC"}
              defaultPrimaryHex={kitValues.primaryKitHex}
              defaultSecondaryHex={kitValues.secondaryKitHex}
              defaultKitPattern={kitValues.kitPattern}
              defaultBadgeDataUrl={kitValues.badgeDataUrl || null}
              onValuesChange={handleKitValuesChange}
            />
          </section>

          {/* Default Match Fee Model */}
          <section className="space-y-4 border-t border-white/[0.08] pt-6">
            <div className="flex items-center gap-2">
              <Coins className="h-4 w-4 text-zinc-400" />
              <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-zinc-300">
                Default Match Fee Mode (Changeable Anytime)
              </h2>
            </div>

            <input type="hidden" name="matchFeeMode" value={feeMode} />
            <div className="grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => handleManualFeeModeSelect("FLAT_MATCH_FEE")}
                className={`rounded-lg border p-3.5 text-left transition ${
                  feeMode === "FLAT_MATCH_FEE"
                    ? "border-white/40 bg-white/[0.06]"
                    : "border-white/[0.08] bg-[#050507]/70 hover:border-white/[0.18]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white">
                    Flat Match Fee
                  </span>
                  {feeMode === "FLAT_MATCH_FEE" && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-white" />
                  )}
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  One simple match fee for everyone who plays (standard for most
                  Sunday League teams).
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleManualFeeModeSelect("TIERED_APPEARANCE")}
                className={`rounded-lg border p-3.5 text-left transition ${
                  feeMode === "TIERED_APPEARANCE"
                    ? "border-white/40 bg-white/[0.06]"
                    : "border-white/[0.08] bg-[#050507]/70 hover:border-white/[0.18]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white">
                    Starter vs Sub Tiers
                  </span>
                  {feeMode === "TIERED_APPEARANCE" && (
                    <Check className="h-3.5 w-3.5 shrink-0 text-white" />
                  )}
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Optional: charge starters and subs played different rates.
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleManualFeeModeSelect("PITCH_COST_SPLIT")}
                className={`rounded-lg border p-3.5 text-left transition ${
                  feeMode === "PITCH_COST_SPLIT"
                    ? "border-white/40 bg-white/[0.06]"
                    : "border-white/[0.08] bg-[#050507]/70 hover:border-white/[0.18]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-white">
                    Pitch-Cost Splitter
                  </span>
                  {isSmallSided && (
                    <span className="rounded-sm border border-white/[0.12] bg-white/[0.08] px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-200">
                      Recommended
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-zinc-400">
                  Split total pitch hire across whoever plays on the night
                  (ideal for 5s / 7s).
                </p>
              </button>
            </div>

            {feeMode === "FLAT_MATCH_FEE" ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelClasses}>
                    Flat Match Fee (£ per player)
                  </label>
                  <input
                    type="text"
                    name="starterFeePounds"
                    value={flatMatchFeePounds}
                    onChange={(e) => setFlatMatchFeePounds(e.target.value)}
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>
                    Matchday No-Show Fine (£)
                  </label>
                  <input
                    type="text"
                    name="noShowFinePounds"
                    value={noShowFinePounds}
                    onChange={(e) => setNoShowFinePounds(e.target.value)}
                    placeholder="e.g. 10.00 or 0.00"
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>
                    Optional Signing-On Fee (£)
                  </label>
                  <input
                    type="text"
                    name="defaultSigningOnPounds"
                    value={defaultSigningOnPounds}
                    onChange={(e) => setDefaultSigningOnPounds(e.target.value)}
                    placeholder="0.00"
                    className={inputClasses}
                  />
                </div>
              </div>
            ) : feeMode === "TIERED_APPEARANCE" ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className={labelClasses}>Starter Match Fee (£)</label>
                  <input
                    type="text"
                    name="starterFeePounds"
                    value={tieredStarterFeePounds}
                    onChange={(e) => setTieredStarterFeePounds(e.target.value)}
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>Sub Played Fee (£)</label>
                  <input
                    type="text"
                    name="subPlayedFeePounds"
                    value={subPlayedFeePounds}
                    onChange={(e) => setSubPlayedFeePounds(e.target.value)}
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>
                    Matchday No-Show Fine (£)
                  </label>
                  <input
                    type="text"
                    name="noShowFinePounds"
                    value={noShowFinePounds}
                    onChange={(e) => setNoShowFinePounds(e.target.value)}
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>
                    Optional Signing-On Fee (£)
                  </label>
                  <input
                    type="text"
                    name="defaultSigningOnPounds"
                    value={defaultSigningOnPounds}
                    onChange={(e) => setDefaultSigningOnPounds(e.target.value)}
                    placeholder="0.00"
                    className={inputClasses}
                  />
                </div>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className={labelClasses}>
                    Default Pitch Cost to Split (£)
                  </label>
                  <input
                    type="text"
                    name="defaultPitchCostPounds"
                    value={defaultPitchCostPounds}
                    onChange={(e) => setDefaultPitchCostPounds(e.target.value)}
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>
                    Matchday No-Show Fine (£)
                  </label>
                  <input
                    type="text"
                    name="noShowFinePounds"
                    value={noShowFinePounds}
                    onChange={(e) => setNoShowFinePounds(e.target.value)}
                    className={inputClasses}
                  />
                </div>
                <div>
                  <label className={labelClasses}>
                    Optional Signing-On Fee (£)
                  </label>
                  <input
                    type="text"
                    name="defaultSigningOnPounds"
                    value={defaultSigningOnPounds}
                    onChange={(e) => setDefaultSigningOnPounds(e.target.value)}
                    placeholder="0.00"
                    className={inputClasses}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#050507]/70 p-4">
              <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-200">
                <input
                  type="checkbox"
                  name="addSelfAsPlayingManager"
                  checked={addSelfAsPlayingManager}
                  onChange={(e) => setAddSelfAsPlayingManager(e.target.checked)}
                  className="h-4 w-4 rounded border-white/20 bg-[#111114] accent-white"
                />
                I also play in this squad (assign me to Full Member sub tier)
              </label>

              <div className="flex items-center gap-2">
                <span className="text-xs text-zinc-400">My Position:</span>
                <select
                  name="managerPreferredSlot"
                  value={managerPreferredSlot}
                  onChange={(e) => setManagerPreferredSlot(e.target.value)}
                  className="rounded-md border border-white/[0.12] bg-[#111114] px-2.5 py-1.5 text-xs text-white focus:border-white/30 focus:outline-none"
                >
                  {positionOptions.map((pos) => (
                    <option key={pos} value={pos}>
                      {pos}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-6">
            <button
              type="button"
              onClick={() => {
                setStepError(null);
                setStep(1);
              }}
              className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-2.5 text-sm font-semibold text-zinc-200 transition hover:border-white/[0.24] hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>

            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-6 py-2.5 text-sm font-bold tracking-tight text-black transition hover:bg-zinc-200 disabled:opacity-60"
            >
              <Shield className="h-4 w-4" />
              {isPending ? "Creating Team..." : "Create Team & Build Squad"}
            </button>
          </div>
        </div>
      )}
    </form>
  );
}
