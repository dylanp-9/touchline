"use client";

import React, { useRef, useState, useTransition } from "react";
import { toPng } from "html-to-image";
import {
  Save,
  Eye,
  Lock,
  Download,
  Wand2,
  Plus,
  Trash2,
  ArrowLeftRight,
  Crown,
  Target,
  Shield,
  Sparkles,
} from "lucide-react";
import {
  addRotationPeriodAction,
  deleteRotationPeriodAction,
  saveLineupPeriodAction,
  setLineupVisibilityAction,
  type SaveLineupSlotInput,
} from "@/app/actions/lineups";
import {
  MATCH_FORMATS,
  POSITION_SLOTS_BY_GROUP,
  derivePositionGroup,
  formatPositionLabel,
  isSmallSidedFormat,
} from "@/lib/formats";
import {
  JerseyIcon,
  TeamCrestBadge,
} from "@/components/TeamBadgeAndKitVisuals";
import {
  getPrimaryPlayerName,
  hasDistinctNickname,
  shortPitchName,
} from "@/lib/names";
import type {
  KitPattern,
  LineupVisibility,
  MatchFormat,
  PositionGroup,
  RsvpStatus,
} from "@prisma/client";

export interface LineupCandidatePlayer {
  id: string;
  displayName: string;
  nickname: string | null;
  shirtNumber: number | null;
  preferredGroup: PositionGroup;
  preferredSlot: string;
  rsvpStatus: RsvpStatus | null;
  isSelected: boolean;
}

export interface SerializedLineupPeriod {
  id: string;
  label: string;
  periodOrder: number;
  formationCode: string;
  rotationNotes: string | null;
  slots: SaveLineupSlotInput[];
}

const ALL_SLOTS = [
  ...POSITION_SLOTS_BY_GROUP.GK,
  ...POSITION_SLOTS_BY_GROUP.DEF,
  ...POSITION_SLOTS_BY_GROUP.MID,
  ...POSITION_SLOTS_BY_GROUP.FWD,
];

const SMALL_SIDED_SLOTS: Array<{
  group: PositionGroup;
  slot: string;
  label: string;
}> = [
  { group: "GK", slot: "GK", label: "GK" },
  { group: "DEF", slot: "CB", label: "DEF" },
  { group: "MID", slot: "CM", label: "MID" },
  { group: "FWD", slot: "ST", label: "FWD" },
];

export function PitchLineupBuilder({
  teamId,
  teamSlug,
  teamName,
  clubName,
  format,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  badgeDataUrl,
  fixtureId,
  opponent,
  competitionName,
  venueType,
  venueName,
  kickoffLabel,
  initialVisibility,
  initialPeriods,
  candidates,
  canManage,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  clubName: string;
  format: MatchFormat;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  badgeDataUrl: string | null;
  fixtureId: string;
  opponent: string;
  competitionName: string;
  venueType: string;
  venueName: string | null;
  kickoffLabel: string;
  initialVisibility: LineupVisibility;
  initialPeriods: SerializedLineupPeriod[];
  candidates: LineupCandidatePlayer[];
  canManage: boolean;
}) {
  const fmtDef = MATCH_FORMATS[format];
  const isSmallSided = isSmallSidedFormat(format);

  const [visibility, setVisibility] =
    useState<LineupVisibility>(initialVisibility);
  const [periods, setPeriods] =
    useState<SerializedLineupPeriod[]>(initialPeriods);
  const [activePeriodId, setActivePeriodId] = useState<string>(
    initialPeriods[0]?.id ?? ""
  );
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [draggingMemberId, setDraggingMemberId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [isPending, startTransition] = useTransition();

  const pitchRef = useRef<HTMLDivElement | null>(null);
  const exportPosterRef = useRef<HTMLDivElement | null>(null);
  const dragMovedRef = useRef(false);

  const activePeriod =
    periods.find((p) => p.id === activePeriodId) ?? periods[0];

  if (!canManage && visibility === "DRAFT") {
    return (
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-10 text-center">
        <Lock className="mx-auto h-10 w-10 text-zinc-400" />
        <h3 className="mt-3 text-lg font-bold text-white">
          Lineup in Manager Draft Mode
        </h3>
        <p className="mx-auto mt-1.5 max-w-md text-xs text-zinc-400">
          Your manager is still finalizing the starting {fmtDef.playersOnPitch}{" "}
          and sub rotations vs {opponent}. Once published, the full visual pitch
          and team sheet will appear right here.
        </p>
      </div>
    );
  }

  if (!activePeriod) {
    return null;
  }

  const starters = activePeriod.slots.filter((s) => !s.isBench);
  const bench = activePeriod.slots
    .filter((s) => s.isBench)
    .sort((a, b) => (a.benchOrder ?? 0) - (b.benchOrder ?? 0));

  const assignedIds = new Set(activePeriod.slots.map((s) => s.squadMemberId));
  const unassignedPool = candidates.filter((c) => !assignedIds.has(c.id));

  const candidateById = new Map(candidates.map((c) => [c.id, c]));

  const updateActivePeriod = (
    updater: (prev: SerializedLineupPeriod) => SerializedLineupPeriod
  ) => {
    setPeriods((all) =>
      all.map((p) => (p.id === activePeriod.id ? updater(p) : p))
    );
  };

  // Apply formation preset coordinates to current starters
  const handleFormationChange = (formationCode: string) => {
    const preset =
      fmtDef.formations.find((f) => f.code === formationCode) ??
      fmtDef.formations[0];
    if (!preset) return;

    updateActivePeriod((prev) => {
      const currStarters = prev.slots.filter((s) => !s.isBench);
      const currBench = prev.slots.filter((s) => s.isBench);

      const remappedStarters = currStarters.map((st, idx) => {
        const target = preset.slots[idx];
        if (!target) return st;
        return {
          ...st,
          slotCode: target.slotCode,
          pitchXPermille: target.pitchXPermille,
          pitchYPermille: target.pitchYPermille,
          isGoalkeeper: Boolean(target.isGoalkeeper),
        };
      });

      return {
        ...prev,
        formationCode,
        slots: [...remappedStarters, ...currBench],
      };
    });
  };

  // Smart 1-click Auto-Fill from Selected / Available Squad
  const handleAutoFillLineup = () => {
    const preset =
      fmtDef.formations.find((f) => f.code === activePeriod.formationCode) ??
      fmtDef.formations[0];
    if (!preset) return;

    const pool = [...candidates].sort((a, b) => {
      const score = (p: LineupCandidatePlayer) =>
        (p.isSelected ? 100 : 0) +
        (p.rsvpStatus === "AVAILABLE"
          ? 50
          : p.rsvpStatus === "MAYBE"
          ? 20
          : p.rsvpStatus === "UNAVAILABLE"
          ? -100
          : 10);
      return score(b) - score(a);
    });

    const eligible = pool.filter((p) => p.rsvpStatus !== "UNAVAILABLE");
    const used = new Set<string>();
    const newSlots: SaveLineupSlotInput[] = [];

    for (let i = 0; i < preset.slots.length; i++) {
      const slotPreset = preset.slots[i];
      const exactMatch = eligible.find(
        (p) =>
          !used.has(p.id) &&
          p.preferredSlot.toUpperCase() === slotPreset.slotCode.toUpperCase()
      );
      const groupMatch =
        exactMatch ??
        eligible.find(
          (p) => !used.has(p.id) && p.preferredGroup === slotPreset.positionGroup
        );
      const chosen = groupMatch ?? eligible.find((p) => !used.has(p.id));
      if (!chosen) break;

      used.add(chosen.id);
      newSlots.push({
        squadMemberId: chosen.id,
        isBench: false,
        benchOrder: null,
        slotCode: slotPreset.slotCode,
        pitchXPermille: slotPreset.pitchXPermille,
        pitchYPermille: slotPreset.pitchYPermille,
        shirtNumber: chosen.shirtNumber,
        isCaptain: i === 1,
        isGoalkeeper: Boolean(slotPreset.isGoalkeeper),
        isPenaltyTaker:
          slotPreset.positionGroup === "FWD" && i === preset.slots.length - 1,
        isLeftCorner: false,
        isRightCorner: false,
        isFreeKickTaker: false,
        tacticalNote: null,
      });
    }

    const benchCandidates = eligible
      .filter((p) => !used.has(p.id))
      .slice(0, 7);

    benchCandidates.forEach((b, idx) => {
      newSlots.push({
        squadMemberId: b.id,
        isBench: true,
        benchOrder: idx,
        slotCode: b.preferredSlot,
        pitchXPermille: 500,
        pitchYPermille: 500,
        shirtNumber: b.shirtNumber,
        isCaptain: false,
        isGoalkeeper: b.preferredGroup === "GK",
        isPenaltyTaker: false,
        isLeftCorner: false,
        isRightCorner: false,
        isFreeKickTaker: false,
        tacticalNote: null,
      });
    });

    updateActivePeriod((prev) => ({
      ...prev,
      slots: newSlots,
    }));
    setToast(
      `Auto-filled ${activePeriod.formationCode} lineup (${
        newSlots.filter((s) => !s.isBench).length
      } starters, ${
        newSlots.filter((s) => s.isBench).length
      } subs) — click Save Lineup when happy.`
    );
  };

  // Add an unassigned player onto Pitch (if under format limit) or Bench
  const handleAddPlayerToSheet = (
    player: LineupCandidatePlayer,
    toBench: boolean
  ) => {
    if (!canManage) return;
    const preset =
      fmtDef.formations.find((f) => f.code === activePeriod.formationCode) ??
      fmtDef.formations[0];

    const currStarters = activePeriod.slots.filter((s) => !s.isBench);
    const shouldBench =
      toBench || currStarters.length >= fmtDef.playersOnPitch;
    const targetPreset = !shouldBench
      ? preset?.slots[currStarters.length]
      : undefined;

    const newSlot: SaveLineupSlotInput = {
      squadMemberId: player.id,
      isBench: shouldBench,
      benchOrder: shouldBench ? bench.length : null,
      slotCode: targetPreset?.slotCode ?? player.preferredSlot,
      pitchXPermille: targetPreset?.pitchXPermille ?? 500,
      pitchYPermille: targetPreset?.pitchYPermille ?? 500,
      shirtNumber: player.shirtNumber,
      isCaptain: false,
      isGoalkeeper:
        targetPreset?.isGoalkeeper ?? player.preferredGroup === "GK",
      isPenaltyTaker: false,
      isLeftCorner: false,
      isRightCorner: false,
      isFreeKickTaker: false,
      tacticalNote: null,
    };

    updateActivePeriod((prev) => ({
      ...prev,
      slots: [...prev.slots, newSlot],
    }));
    setSelectedMemberId(player.id);
  };

  // Tap-to-Swap two players on the sheet (Pitch <-> Bench)
  const handleSelectOrSwapSlot = (clickedMemberId: string) => {
    if (!canManage) {
      setSelectedMemberId(
        selectedMemberId === clickedMemberId ? null : clickedMemberId
      );
      return;
    }

    if (!selectedMemberId || selectedMemberId === clickedMemberId) {
      setSelectedMemberId(
        selectedMemberId === clickedMemberId ? null : clickedMemberId
      );
      return;
    }

    const slotA = activePeriod.slots.find(
      (s) => s.squadMemberId === selectedMemberId
    );
    const slotB = activePeriod.slots.find(
      (s) => s.squadMemberId === clickedMemberId
    );

    if (slotA && slotB && slotA.isBench !== slotB.isBench) {
      updateActivePeriod((prev) => ({
        ...prev,
        slots: prev.slots.map((s) => {
          if (s.squadMemberId === slotA.squadMemberId) {
            return {
              ...s,
              isBench: slotB.isBench,
              benchOrder: slotB.benchOrder,
              slotCode: slotB.isBench ? s.slotCode : slotB.slotCode,
              pitchXPermille: slotB.pitchXPermille,
              pitchYPermille: slotB.pitchYPermille,
              isGoalkeeper: slotB.isBench ? false : slotB.isGoalkeeper,
            };
          }
          if (s.squadMemberId === slotB.squadMemberId) {
            return {
              ...s,
              isBench: slotA.isBench,
              benchOrder: slotA.benchOrder,
              slotCode: slotA.isBench ? s.slotCode : slotA.slotCode,
              pitchXPermille: slotA.pitchXPermille,
              pitchYPermille: slotA.pitchYPermille,
              isGoalkeeper: slotA.isBench ? false : slotA.isGoalkeeper,
            };
          }
          return s;
        }),
      }));
      setSelectedMemberId(null);
      return;
    }

    setSelectedMemberId(clickedMemberId);
  };

  // Pointer Dragging on Visual Pitch
  const handlePitchPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!canManage || !draggingMemberId || !pitchRef.current) return;
    dragMovedRef.current = true;
    const rect = pitchRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * 1000;
    const relY = ((e.clientY - rect.top) / rect.height) * 1000;
    const clampedX = Math.max(70, Math.min(930, Math.round(relX)));
    const clampedY = Math.max(85, Math.min(925, Math.round(relY)));

    updateActivePeriod((prev) => ({
      ...prev,
      slots: prev.slots.map((s) =>
        s.squadMemberId === draggingMemberId
          ? { ...s, pitchXPermille: clampedX, pitchYPermille: clampedY }
          : s
      ),
    }));
  };

  const handlePitchPointerUp = () => {
    if (draggingMemberId) {
      setDraggingMemberId(null);
    }
  };

  const selectedSlot =
    activePeriod.slots.find((s) => s.squadMemberId === selectedMemberId) ??
    null;
  const selectedPlayerInfo = selectedMemberId
    ? candidateById.get(selectedMemberId) ?? null
    : null;

  const updateSelectedSlot = (
    patch: Partial<SaveLineupSlotInput>,
    exclusiveFlag?: "isCaptain" | "isGoalkeeper"
  ) => {
    if (!selectedSlot) return;
    updateActivePeriod((prev) => ({
      ...prev,
      slots: prev.slots.map((s) => {
        if (s.squadMemberId === selectedSlot.squadMemberId) {
          return { ...s, ...patch };
        }
        if (exclusiveFlag && patch[exclusiveFlag]) {
          return { ...s, [exclusiveFlag]: false };
        }
        return s;
      }),
    }));
  };

  const removeSlot = (memberId: string) => {
    updateActivePeriod((prev) => ({
      ...prev,
      slots: prev.slots.filter((s) => s.squadMemberId !== memberId),
    }));
    if (selectedMemberId === memberId) setSelectedMemberId(null);
  };

  const handleSaveLineup = () => {
    startTransition(async () => {
      const res = await saveLineupPeriodAction({
        teamId,
        teamSlug,
        fixtureId,
        periodId: activePeriod.id,
        label: activePeriod.label,
        formationCode: activePeriod.formationCode,
        rotationNotes: activePeriod.rotationNotes,
        slots: activePeriod.slots,
      });
      setToast(res.error ?? res.success ?? null);
    });
  };

  const handleTogglePublish = () => {
    const nextVis: LineupVisibility =
      visibility === "PUBLISHED" ? "DRAFT" : "PUBLISHED";
    startTransition(async () => {
      await saveLineupPeriodAction({
        teamId,
        teamSlug,
        fixtureId,
        periodId: activePeriod.id,
        label: activePeriod.label,
        formationCode: activePeriod.formationCode,
        rotationNotes: activePeriod.rotationNotes,
        slots: activePeriod.slots,
      });
      const res = await setLineupVisibilityAction(
        teamId,
        teamSlug,
        fixtureId,
        nextVis
      );
      if (!res.error) setVisibility(nextVis);
      setToast(res.error ?? res.success ?? null);
    });
  };

  const handleAddRotationTab = () => {
    startTransition(async () => {
      await saveLineupPeriodAction({
        teamId,
        teamSlug,
        fixtureId,
        periodId: activePeriod.id,
        label: activePeriod.label,
        formationCode: activePeriod.formationCode,
        rotationNotes: activePeriod.rotationNotes,
        slots: activePeriod.slots,
      });
      const nextNum = periods.length + 1;
      const defaultLabel =
        format === "ELEVEN_A_SIDE"
          ? `60m / 2nd Half Plan`
          : `Rolling Sub Block ${nextNum}`;
      const res = await addRotationPeriodAction(
        teamId,
        teamSlug,
        fixtureId,
        activePeriod.id,
        defaultLabel
      );
      if (res.periodId) {
        const cloned: SerializedLineupPeriod = {
          id: res.periodId,
          label: defaultLabel,
          periodOrder: periods.length,
          formationCode: activePeriod.formationCode,
          rotationNotes: "Planned half-time / rolling substitution swaps",
          slots: activePeriod.slots.map((s) => ({ ...s })),
        };
        setPeriods((prev) => [...prev, cloned]);
        setActivePeriodId(res.periodId);
      }
      setToast(res.error ?? res.success ?? null);
    });
  };

  const handleDeleteRotationTab = (periodId: string) => {
    if (periods.length <= 1) return;
    startTransition(async () => {
      const res = await deleteRotationPeriodAction(
        teamId,
        teamSlug,
        fixtureId,
        periodId
      );
      if (!res.error) {
        const remaining = periods.filter((p) => p.id !== periodId);
        setPeriods(remaining);
        setActivePeriodId(remaining[0].id);
      }
      setToast(res.error ?? res.success ?? null);
    });
  };

  const handleExportWhatsAppGraphic = async () => {
    if (!exportPosterRef.current) return;
    // Clear active selection and enter export mode, then wait a frame so selection ring is never baked into PNG
    setSelectedMemberId(null);
    setIsExporting(true);
    try {
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );

      const dataUrl = await toPng(exportPosterRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#050507",
      });

      const fileName = `${teamSlug}-vs-${opponent
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}-lineup.png`;

      if (
        typeof navigator !== "undefined" &&
        "canShare" in navigator &&
        typeof window !== "undefined" &&
        window.innerWidth < 768
      ) {
        try {
          const blob = await (await fetch(dataUrl)).blob();
          const file = new File([blob], fileName, { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `${teamName} vs ${opponent} — Starting Lineup`,
              text: `${teamName} vs ${opponent} (${kickoffLabel})`,
              files: [file],
            });
            setIsExporting(false);
            return;
          }
        } catch {
          // Fall back to direct PNG download
        }
      }

      const link = document.createElement("a");
      link.download = fileName;
      link.href = dataUrl;
      link.click();
      setToast(
        `Downloaded matchday team-sheet graphic (${fileName}) — ready to share.`
      );
    } catch {
      setToast("Could not export lineup graphic — try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const captainSlot = starters.find((s) => s.isCaptain);
  const captainPlayer = captainSlot
    ? candidateById.get(captainSlot.squadMemberId) ?? null
    : null;
  const penSlot = starters.find((s) => s.isPenaltyTaker);
  const penPlayer = penSlot
    ? candidateById.get(penSlot.squadMemberId) ?? null
    : null;

  const hasPosterFooterContent =
    bench.length > 0 ||
    Boolean(captainPlayer) ||
    Boolean(penPlayer) ||
    Boolean(activePeriod.rotationNotes?.trim());

  const roleToggleChips = (
    [
      ["isCaptain", "Captain (C)", Crown, true],
      ["isGoalkeeper", "GK Shirt", Shield, true],
      ["isPenaltyTaker", "Penalties", Target, false],
      ["isFreeKickTaker", "Free Kicks", Sparkles, false],
      ...(!isSmallSided
        ? ([
            ["isLeftCorner", "Left Corners", Target, false],
            ["isRightCorner", "Right Corners", Target, false],
          ] as const)
        : []),
    ] as const
  );

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Rotation Period Tabs + Formation + Auto-Fill + Save + Publish + Export PNG */}
      <div className="flex flex-col justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#111114] p-4 lg:flex-row lg:items-center">
        {/* Planned Sub Rotation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5">
          {periods.map((p) => {
            const active = p.id === activePeriod.id;
            return (
              <div key={p.id} className="inline-flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setActivePeriodId(p.id);
                    setSelectedMemberId(null);
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? "bg-white text-black"
                      : "border border-white/[0.08] bg-[#050507] text-zinc-300 hover:border-white/25 hover:text-white"
                  }`}
                >
                  {p.label} ({p.formationCode})
                </button>
                {canManage &&
                  periods.length > 1 &&
                  active &&
                  p.periodOrder > 0 && (
                    <button
                      type="button"
                      title="Delete rotation tab"
                      onClick={() => handleDeleteRotationTab(p.id)}
                      className="ml-1 rounded-lg p-1 text-rose-400 hover:bg-rose-500/15"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
              </div>
            );
          })}

          {canManage && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleAddRotationTab}
              className="inline-flex items-center gap-1 rounded-lg border border-dashed border-white/[0.14] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-white/30 hover:text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              Sub Rotation Plan
            </button>
          )}
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <>
              <select
                value={activePeriod.formationCode}
                onChange={(e) => handleFormationChange(e.target.value)}
                aria-label="Select formation preset"
                className="rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-xs font-bold text-white"
              >
                {fmtDef.formations.map((f) => (
                  <option key={f.code} value={f.code}>
                    {f.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={handleAutoFillLineup}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
              >
                <Wand2 className="h-3.5 w-3.5 text-zinc-400" />
                Auto-Fill {fmtDef.shortBadge}
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={handleSaveLineup}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {isPending ? "Saving..." : "Save Lineup"}
              </button>

              <button
                type="button"
                disabled={isPending}
                onClick={handleTogglePublish}
                className="inline-flex items-center gap-2 rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white disabled:opacity-60"
              >
                {visibility === "PUBLISHED" ? (
                  <>
                    <Eye className="h-3.5 w-3.5 text-zinc-400" />
                    <span className="rounded border border-white/[0.14] bg-white/[0.08] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                      Published
                    </span>
                  </>
                ) : (
                  <>
                    <Lock className="h-3.5 w-3.5 text-zinc-400" />
                    <span className="rounded border border-white/[0.1] bg-white/[0.04] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      Draft
                    </span>
                    <span>Publish</span>
                  </>
                )}
              </button>
            </>
          )}

          <button
            type="button"
            disabled={isExporting || starters.length === 0}
            onClick={handleExportWhatsAppGraphic}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#050507] px-3.5 py-2 text-xs font-bold text-white transition hover:border-white/30 hover:bg-white/[0.06] disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" />
            {isExporting ? "Rendering PNG..." : "Team-Sheet PNG"}
          </button>
        </div>
      </div>

      {toast && (
        <div className="rounded-lg border border-white/[0.14] bg-[#111114] px-4 py-2.5 text-xs font-medium text-zinc-100">
          {toast}
        </div>
      )}

      {/* Main Pitch + Sidebar Tactical & Bench Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left 7 cols: Branded Matchday Poster + Interactive Visual Pitch */}
        <div className="lg:col-span-7">
          <div
            ref={exportPosterRef}
            className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#050507] shadow-2xl"
          >
            {/* Poster Header (Included in exported PNG) */}
            <div
              className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4"
              style={{
                background: `linear-gradient(125deg, ${primaryKitHex}33 0%, #050507 65%, ${secondaryKitHex}1f 100%)`,
              }}
            >
              <div className="flex min-w-0 items-center gap-3.5">
                <TeamCrestBadge
                  teamName={teamName}
                  badgeDataUrl={badgeDataUrl}
                  primaryHex={primaryKitHex}
                  secondaryHex={secondaryKitHex}
                  kitPattern={kitPattern}
                  size="md"
                />
                <div className="min-w-0">
                  <div className="truncate text-[10px] font-bold uppercase tracking-widest text-zinc-300">
                    {clubName} • {competitionName}
                  </div>
                  <div className="text-lg font-black tracking-tight text-white sm:text-xl">
                    {teamName}{" "}
                    <span className="font-semibold text-zinc-400">vs</span>{" "}
                    {opponent}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    {kickoffLabel}
                    {!isSmallSided ? ` • ${venueType}` : ""}
                    {venueName ? ` • ${venueName}` : ""}
                  </div>
                </div>
              </div>

              <div className="shrink-0 text-right">
                <span className="rounded-lg border border-white/[0.12] bg-white/10 px-2.5 py-1 text-xs font-black text-white">
                  {activePeriod.formationCode}
                </span>
                <div className="mt-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                  {activePeriod.label}
                </div>
              </div>
            </div>

            {/* Interactive Visual Grass Pitch */}
            <div className="p-3 sm:p-4">
              <div
                ref={pitchRef}
                onPointerMove={handlePitchPointerMove}
                onPointerUp={handlePitchPointerUp}
                onPointerLeave={handlePitchPointerUp}
                className="pitch-stripes relative aspect-[3/4] w-full select-none overflow-hidden rounded-lg border-2 border-white/75 shadow-inner touch-none"
              >
                {/* Crisp White Pitch Markings SVG */}
                <svg
                  viewBox="0 0 600 800"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-75"
                >
                  {/* Halfway line & centre circle */}
                  <line
                    x1="0"
                    y1="400"
                    x2="600"
                    y2="400"
                    stroke="white"
                    strokeWidth="2.5"
                  />
                  <circle
                    cx="300"
                    cy="400"
                    r="72"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  />
                  <circle cx="300" cy="400" r="4" fill="white" />

                  {/* Top Opponent Penalty Area */}
                  <rect
                    x="135"
                    y="0"
                    width="330"
                    height="130"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  />
                  <rect
                    x="215"
                    y="0"
                    width="170"
                    height="48"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  />
                  <path
                    d="M 240 130 A 65 65 0 0 0 360 130"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  />

                  {/* Bottom Our Goal Penalty Area */}
                  <rect
                    x="135"
                    y="670"
                    width="330"
                    height="130"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  />
                  <rect
                    x="215"
                    y="752"
                    width="170"
                    height="48"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  />
                  <path
                    d="M 240 670 A 65 65 0 0 1 360 670"
                    fill="none"
                    stroke="white"
                    strokeWidth="2.5"
                  />
                </svg>

                {starters.length === 0 && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                    <div className="rounded-lg border border-white/[0.1] bg-[#050507]/90 px-5 py-4 backdrop-blur">
                      <p className="text-sm font-bold text-white">
                        No starters placed on the pitch yet
                      </p>
                      <p className="mt-1 text-xs text-zinc-300">
                        {canManage
                          ? `Click "Auto-Fill ${fmtDef.shortBadge}" above or tap players from your squad pool on the right.`
                          : "Lineup slots have not been assigned yet."}
                      </p>
                    </div>
                  </div>
                )}

                {/* Draggable Player Jerseys on Pitch */}
                {starters.map((slot) => {
                  const player = candidateById.get(slot.squadMemberId);
                  if (!player) return null;
                  const showSelected =
                    !isExporting && selectedMemberId === slot.squadMemberId;
                  const effectiveShirtNum =
                    slot.shirtNumber ?? player.shirtNumber;

                  return (
                    <div
                      key={slot.squadMemberId}
                      style={{
                        left: `${slot.pitchXPermille / 10}%`,
                        top: `${slot.pitchYPermille / 10}%`,
                      }}
                      onPointerDown={(e) => {
                        if (!canManage) return;
                        e.stopPropagation();
                        (e.currentTarget as HTMLElement).setPointerCapture(
                          e.pointerId
                        );
                        dragMovedRef.current = false;
                        setDraggingMemberId(slot.squadMemberId);
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!dragMovedRef.current) {
                          handleSelectOrSwapSlot(slot.squadMemberId);
                        }
                        dragMovedRef.current = false;
                      }}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 cursor-grab active:cursor-grabbing ${
                        showSelected
                          ? "z-20 scale-110"
                          : "z-10 hover:scale-105"
                      } flex flex-col items-center transition-transform`}
                    >
                      <div
                        className={`relative rounded-lg p-0.5 ${
                          showSelected
                            ? "ring-2 ring-white bg-[#050507]/60"
                            : ""
                        }`}
                      >
                        <JerseyIcon
                          number={effectiveShirtNum ?? ""}
                          primaryHex={
                            slot.isGoalkeeper ? "#f59e0b" : primaryKitHex
                          }
                          secondaryHex={
                            slot.isGoalkeeper ? "#050507" : secondaryKitHex
                          }
                          kitPattern={slot.isGoalkeeper ? "SOLID" : kitPattern}
                          size="md"
                        />

                        {slot.isCaptain && (
                          <span
                            title="Captain"
                            className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 text-[9px] font-black text-black shadow"
                          >
                            C
                          </span>
                        )}

                        {(slot.isPenaltyTaker ||
                          slot.isFreeKickTaker ||
                          (!isSmallSided &&
                            (slot.isLeftCorner || slot.isRightCorner))) && (
                          <span className="absolute -left-1 -top-1 rounded bg-white px-1 py-0.2 text-[8px] font-black text-black shadow">
                            SP
                          </span>
                        )}
                      </div>

                      <div className="mt-0.5 flex items-center gap-1.5 rounded-md bg-[#050507]/90 px-2 py-0.5 text-[11px] font-bold text-white shadow ring-1 ring-white/15">
                        <span className="text-[9px] font-extrabold uppercase text-zinc-400">
                          {formatPositionLabel(format, slot.slotCode)}
                        </span>
                        <span className="truncate">
                          {shortPitchName(player.displayName, player.nickname)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Poster Footer: Substitutes Bench & Captain / Set-Pieces (Hidden when empty) */}
            {hasPosterFooterContent && (
              <div className="border-t border-white/[0.08] bg-[#050507] px-5 py-3.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  {bench.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold uppercase tracking-wider text-zinc-400">
                        Subs ({bench.length}):
                      </span>
                      {bench.map((b) => {
                        const bp = candidateById.get(b.squadMemberId);
                        if (!bp) return null;
                        const num = b.shirtNumber ?? bp.shirtNumber;
                        return (
                          <span
                            key={b.squadMemberId}
                            className="rounded-md border border-white/[0.08] bg-[#111114] px-2 py-0.5 font-semibold text-zinc-200"
                          >
                            {num != null ? `#${num} ` : ""}
                            {shortPitchName(bp.displayName, bp.nickname)}
                          </span>
                        );
                      })}
                    </div>
                  )}

                  {(captainPlayer || penPlayer) && (
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-400">
                      {captainPlayer && (
                        <span>
                          <strong className="text-amber-400">Capt:</strong>{" "}
                          {shortPitchName(
                            captainPlayer.displayName,
                            captainPlayer.nickname
                          )}
                        </span>
                      )}
                      {penPlayer && (
                        <span>
                          <strong className="text-white">Pens:</strong>{" "}
                          {shortPitchName(
                            penPlayer.displayName,
                            penPlayer.nickname
                          )}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {activePeriod.rotationNotes?.trim() && (
                  <div className="mt-2 border-t border-white/[0.06] pt-2 text-[11px] text-zinc-400">
                    <strong className="text-zinc-200">Rotation Plan:</strong>{" "}
                    {activePeriod.rotationNotes}
                  </div>
                )}
              </div>
            )}
          </div>

          {canManage && (
            <p className="mt-2 text-center text-[11px] text-zinc-400">
              Tip: Drag any shirt freely on the pitch, or tap a starter then tap
              a sub to swap them instantly.{" "}
              <strong className="text-zinc-200">
                ({starters.length}/{fmtDef.playersOnPitch} starters placed)
              </strong>
            </p>
          )}
        </div>

        {/* Right 5 cols: Tactical Inspector + Bench Manager + Unassigned Squad Pool */}
        <div className="space-y-5 lg:col-span-5">
          {/* Selected Player Tactical Roles & Instructions Inspector */}
          {selectedSlot && selectedPlayerInfo && (
            <div className="rounded-lg border border-white/[0.16] bg-[#111114] p-4 shadow-lg">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                    Player Tactical Role & Instructions
                  </div>
                  <h3 className="mt-0.5 flex flex-wrap items-baseline gap-x-1.5 text-base font-extrabold text-white">
                    <span>
                      {(selectedSlot.shirtNumber ??
                        selectedPlayerInfo.shirtNumber) != null
                        ? `#${
                            selectedSlot.shirtNumber ??
                            selectedPlayerInfo.shirtNumber
                          } `
                        : ""}
                      {getPrimaryPlayerName(
                        selectedPlayerInfo.displayName,
                        selectedPlayerInfo.nickname
                      )}
                    </span>
                    {hasDistinctNickname(
                      selectedPlayerInfo.displayName,
                      selectedPlayerInfo.nickname
                    ) && (
                      <span className="text-xs font-medium text-zinc-400">
                        ({selectedPlayerInfo.displayName})
                      </span>
                    )}
                    <span className="text-xs font-semibold text-zinc-400">
                      (
                      {selectedSlot.isBench
                        ? "Bench Sub"
                        : formatPositionLabel(format, selectedSlot.slotCode)}
                      )
                    </span>
                  </h3>
                </div>

                {canManage && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateSelectedSlot({
                          isBench: !selectedSlot.isBench,
                          benchOrder: !selectedSlot.isBench
                            ? bench.length
                            : null,
                        })
                      }
                      disabled={
                        selectedSlot.isBench &&
                        starters.length >= fmtDef.playersOnPitch
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white disabled:opacity-40"
                    >
                      <ArrowLeftRight className="h-3 w-3" />
                      {selectedSlot.isBench ? "Move to Pitch" : "Send to Bench"}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeSlot(selectedSlot.squadMemberId)}
                      className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>

              {canManage ? (
                <div className="mt-3.5 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400">
                        Position ({derivePositionGroup(selectedSlot.slotCode)})
                      </label>
                      {isSmallSided ? (
                        <select
                          value={derivePositionGroup(selectedSlot.slotCode)}
                          onChange={(e) => {
                            const nextGroup = e.target.value as PositionGroup;
                            const mapped = SMALL_SIDED_SLOTS.find(
                              (o) => o.group === nextGroup
                            );
                            updateSelectedSlot({
                              slotCode: mapped?.slot ?? "CM",
                              isGoalkeeper: nextGroup === "GK",
                            });
                          }}
                          className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-bold text-white"
                        >
                          {SMALL_SIDED_SLOTS.map((opt) => (
                            <option key={opt.group} value={opt.group}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <select
                          value={selectedSlot.slotCode}
                          onChange={(e) =>
                            updateSelectedSlot({
                              slotCode: e.target.value,
                              isGoalkeeper: e.target.value === "GK",
                            })
                          }
                          className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-bold text-white"
                        >
                          {ALL_SLOTS.map((sl) => (
                            <option key={sl} value={sl}>
                              {sl} ({derivePositionGroup(sl)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-zinc-400">
                        Matchday Shirt #
                      </label>
                      <input
                        type="number"
                        value={selectedSlot.shirtNumber ?? ""}
                        onChange={(e) =>
                          updateSelectedSlot({
                            shirtNumber: e.target.value
                              ? parseInt(e.target.value, 10)
                              : null,
                          })
                        }
                        className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                      />
                    </div>
                  </div>

                  {/* Role & Set-Piece Chips */}
                  <div className="flex flex-wrap gap-1.5 pt-1 text-[11px]">
                    {roleToggleChips.map(([field, lbl, Icon, exclusive]) => {
                      const active = selectedSlot[field];
                      return (
                        <button
                          key={field}
                          type="button"
                          onClick={() =>
                            updateSelectedSlot(
                              { [field]: !active },
                              exclusive ? field : undefined
                            )
                          }
                          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-semibold transition ${
                            active
                              ? "bg-white text-black"
                              : "border border-white/[0.1] bg-[#050507] text-zinc-300 hover:border-white/25 hover:text-white"
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                          {lbl}
                        </button>
                      );
                    })}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-zinc-400">
                      Individual Tactical Instruction
                    </label>
                    <input
                      type="text"
                      value={selectedSlot.tacticalNote ?? ""}
                      onChange={(e) =>
                        updateSelectedSlot({ tacticalNote: e.target.value })
                      }
                      placeholder="e.g. Track runner on far post"
                      className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-600"
                    />
                  </div>
                </div>
              ) : (
                <div className="mt-3 text-xs text-zinc-300">
                  {selectedSlot.tacticalNote ? (
                    <p>
                      <strong>Instruction:</strong> {selectedSlot.tacticalNote}
                    </p>
                  ) : (
                    <p className="text-zinc-500">
                      No specific tactical note set for this player.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Planned Sub Rotation Notes */}
          {canManage && (
            <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Tab Name
                  </label>
                  <input
                    type="text"
                    value={activePeriod.label}
                    onChange={(e) =>
                      updateActivePeriod((p) => ({
                        ...p,
                        label: e.target.value,
                      }))
                    }
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                    Planned Sub Swaps / Notes
                  </label>
                  <input
                    type="text"
                    value={activePeriod.rotationNotes ?? ""}
                    onChange={(e) =>
                      updateActivePeriod((p) => ({
                        ...p,
                        rotationNotes: e.target.value,
                      }))
                    }
                    placeholder="e.g. 60m: Alex on for Marcus"
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-600"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Substitutes Bench Interactive List */}
          <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
              Substitutes Bench ({bench.length})
            </h3>
            {bench.length === 0 ? (
              <p className="mt-2 text-xs text-zinc-500">
                No substitutes on the bench yet.
              </p>
            ) : (
              <div className="mt-3 space-y-2">
                {bench.map((b) => {
                  const player = candidateById.get(b.squadMemberId);
                  if (!player) return null;
                  const isSel = selectedMemberId === b.squadMemberId;
                  const num = b.shirtNumber ?? player.shirtNumber;
                  return (
                    <div
                      key={b.squadMemberId}
                      onClick={() => handleSelectOrSwapSlot(b.squadMemberId)}
                      className={`flex cursor-pointer items-center justify-between rounded-lg border p-2.5 transition ${
                        isSel
                          ? "border-white bg-white/[0.06]"
                          : "border-white/[0.08] bg-[#050507] hover:border-white/25"
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <JerseyIcon
                          number={num ?? ""}
                          primaryHex={primaryKitHex}
                          secondaryHex={secondaryKitHex}
                          kitPattern={kitPattern}
                          size="sm"
                        />
                        <div>
                          <div className="text-xs font-bold text-white">
                            {getPrimaryPlayerName(
                              player.displayName,
                              player.nickname
                            )}
                            {hasDistinctNickname(
                              player.displayName,
                              player.nickname
                            ) && (
                              <span className="ml-1 font-normal text-zinc-400">
                                ({player.displayName})
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            {formatPositionLabel(format, b.slotCode)}
                            {b.tacticalNote ? ` • "${b.tacticalNote}"` : ""}
                          </div>
                        </div>
                      </div>

                      {canManage && (
                        <span className="text-[11px] font-semibold text-zinc-300">
                          {selectedMemberId && !isSel
                            ? "Tap to Swap"
                            : "Edit / Swap"}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Unassigned Squad Pool (Managers Only) */}
          {canManage && (
            <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                Squad Pool ({unassignedPool.length} unassigned)
              </h3>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Tap <strong className="text-white">+ Pitch</strong> or{" "}
                <strong className="text-white">+ Bench</strong> to add players
                onto this team sheet.
              </p>

              <div className="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
                {unassignedPool.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#050507] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-xs font-bold text-white">
                          {p.shirtNumber != null ? `#${p.shirtNumber} ` : ""}
                          {getPrimaryPlayerName(p.displayName, p.nickname)}
                          {hasDistinctNickname(p.displayName, p.nickname) && (
                            <span className="ml-1 font-normal text-zinc-400">
                              ({p.displayName})
                            </span>
                          )}
                        </span>
                        <span className="shrink-0 rounded border border-white/[0.08] bg-[#111114] px-1.5 py-0.5 text-[10px] font-bold text-zinc-300">
                          {isSmallSided ? p.preferredGroup : p.preferredSlot}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-zinc-400">
                        {p.isSelected ? "Selected • " : ""}
                        {p.rsvpStatus === "AVAILABLE"
                          ? "Available"
                          : p.rsvpStatus === "MAYBE"
                          ? "Maybe"
                          : p.rsvpStatus === "UNAVAILABLE"
                          ? "Out"
                          : "No RSVP"}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {starters.length < fmtDef.playersOnPitch && (
                        <button
                          type="button"
                          onClick={() => handleAddPlayerToSheet(p, false)}
                          className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-black transition hover:bg-zinc-200"
                        >
                          + Pitch
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAddPlayerToSheet(p, true)}
                        className="rounded-lg border border-white/[0.12] bg-[#111114] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
                      >
                        + Bench
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
