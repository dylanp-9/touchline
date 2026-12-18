"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Upload,
  Trash2,
  ArrowLeftRight,
  Sliders,
  Palette,
  Image as ImageIcon,
  ChevronDown,
} from "lucide-react";
import { buildTeamThemeStyle } from "@/lib/theme";
import {
  JerseyIcon,
  TeamCrestBadge,
} from "@/components/TeamBadgeAndKitVisuals";
import type { KitPattern } from "@prisma/client";

const KIT_SWATCHES: Array<{ name: string; hex: string }> = [
  { name: "Pitch Emerald", hex: "#059669" },
  { name: "Home Red", hex: "#dc2626" },
  { name: "Royal Blue", hex: "#1d4ed8" },
  { name: "Sky Blue", hex: "#0284c7" },
  { name: "Midnight Navy", hex: "#1e293b" },
  { name: "Claret", hex: "#7f1d1d" },
  { name: "Amber Gold", hex: "#d97706" },
  { name: "Yellow", hex: "#eab308" },
  { name: "Celtic Green", hex: "#16a34a" },
  { name: "Purple", hex: "#7c3aed" },
  { name: "Tangerine", hex: "#ea580c" },
  { name: "Flamingo Pink", hex: "#db2777" },
  { name: "Teal", hex: "#0d9488" },
  { name: "All Black", hex: "#111827" },
  { name: "Crisp White", hex: "#ffffff" },
  { name: "Silver Grey", hex: "#cbd5e1" },
];

const KIT_PATTERNS: Array<{ code: KitPattern; label: string }> = [
  { code: "SOLID", label: "Solid" },
  { code: "STRIPES", label: "Stripes" },
  { code: "HOOPS", label: "Hoops" },
  { code: "HALVES", label: "Halves" },
];

function hslToHex(h: number, s: number, l: number): string {
  const sNorm = s / 100;
  const lNorm = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sNorm * Math.min(lNorm, 1 - lNorm);
  const f = (n: number) =>
    lNorm - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const toHex = (x: number) =>
    Math.round(255 * x)
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(f(0))}${toHex(f(8))}${toHex(f(4))}`;
}

async function resizeImageFileToDataUrl(file: File): Promise<string> {
  if (file.type === "image/svg+xml" && file.size <= 120_000) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error("Could not read SVG file."));
      reader.readAsDataURL(file);
    });
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL("image/png", 0.92));
    };
    img.onerror = () => reject(new Error("Unsupported image format."));
    img.src = rawDataUrl;
  });
}

export interface KitAndBadgeValues {
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  badgeDataUrl: string;
}

export function KitAndBadgePicker({
  teamNamePreview = "FC",
  defaultPrimaryHex = "#059669",
  defaultSecondaryHex = "#ffffff",
  defaultKitPattern = "SOLID",
  defaultBadgeDataUrl = null,
  onValuesChange,
}: {
  teamNamePreview?: string;
  defaultPrimaryHex?: string;
  defaultSecondaryHex?: string;
  defaultKitPattern?: KitPattern;
  defaultBadgeDataUrl?: string | null;
  onValuesChange?: (values: KitAndBadgeValues) => void;
}) {
  const [primaryHex, setPrimaryHex] = useState(defaultPrimaryHex);
  const [secondaryHex, setSecondaryHex] = useState(defaultSecondaryHex);
  const [kitPattern, setKitPattern] = useState<KitPattern>(defaultKitPattern);
  const [badgeDataUrl, setBadgeDataUrl] = useState<string>(
    defaultBadgeDataUrl ?? ""
  );
  const [activeSlot, setActiveSlot] = useState<"primary" | "secondary">(
    "primary"
  );
  const [showCustomControls, setShowCustomControls] = useState(false);
  const [hue, setHue] = useState(158);
  const [sat, setSat] = useState(85);
  const [light, setLight] = useState(38);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const currentHex = activeSlot === "primary" ? primaryHex : secondaryHex;

  const applyColor = (hex: string) => {
    if (activeSlot === "primary") {
      setPrimaryHex(hex);
    } else {
      setSecondaryHex(hex);
    }
  };

  const handleSliderChange = (nextH: number, nextS: number, nextL: number) => {
    setHue(nextH);
    setSat(nextS);
    setLight(nextL);
    applyColor(hslToHex(nextH, nextS, nextL));
  };

  const handleHexInput = (raw: string) => {
    const val = raw.startsWith("#") ? raw : `#${raw}`;
    if (/^#[0-9a-fA-F]{0,6}$/.test(val)) {
      applyColor(val);
    }
  };

  const handleSwapColors = () => {
    const prevPrimary = primaryHex;
    setPrimaryHex(secondaryHex);
    setSecondaryHex(prevPrimary);
  };

  const processBadgeFile = async (file?: File | null) => {
    if (!file) return;
    setUploadError(null);
    if (!file.type.startsWith("image/")) {
      setUploadError("Please choose a PNG, JPG, SVG, or WebP image file.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setUploadError("Image must be under 8MB.");
      return;
    }
    try {
      const optimized = await resizeImageFileToDataUrl(file);
      if (new Blob([optimized]).size > 350 * 1024) {
        setUploadError(
          "Processed crest exceeds the 350 KB limit — please choose a simpler SVG or smaller image."
        );
        return;
      }
      setBadgeDataUrl(optimized);
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Could not process image."
      );
    }
  };

  const normalizedPrimary = /^#[0-9a-fA-F]{6}$/.test(primaryHex)
    ? primaryHex
    : "#059669";
  const normalizedSecondary = /^#[0-9a-fA-F]{6}$/.test(secondaryHex)
    ? secondaryHex
    : "#ffffff";

  useEffect(() => {
    onValuesChange?.({
      primaryKitHex: normalizedPrimary,
      secondaryKitHex: normalizedSecondary,
      kitPattern,
      badgeDataUrl,
    });
  }, [
    normalizedPrimary,
    normalizedSecondary,
    kitPattern,
    badgeDataUrl,
    onValuesChange,
  ]);

  // Live-sync the surrounding app shell theme variables as the user tries colours!
  useEffect(() => {
    const shell = document.querySelector(
      ".team-stadium-glow"
    ) as HTMLElement | null;
    if (!shell) return;
    const vars = buildTeamThemeStyle(
      normalizedPrimary,
      normalizedSecondary
    ) as Record<string, string>;
    for (const [k, v] of Object.entries(vars)) {
      shell.style.setProperty(k, v);
    }
  }, [normalizedPrimary, normalizedSecondary]);

  return (
    <div className="space-y-4 rounded-lg border border-white/[0.08] bg-[#050507]/70 p-4 sm:p-5">
      {/* Hidden form fields submitted to Server Actions */}
      <input type="hidden" name="primaryKitHex" value={normalizedPrimary} />
      <input type="hidden" name="secondaryKitHex" value={normalizedSecondary} />
      <input type="hidden" name="kitPattern" value={kitPattern} />
      <input type="hidden" name="badgeDataUrl" value={badgeDataUrl} />

      {/* Live Preview Stage: Uploaded/Generated Crest + Vector Kit Jersey */}
      <div className="flex flex-col items-center justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#111114] p-4 sm:flex-row">
        <div className="flex items-center gap-5">
          <div className="flex flex-col items-center gap-1">
            <TeamCrestBadge
              teamName={teamNamePreview || "FC"}
              badgeDataUrl={badgeDataUrl || null}
              primaryHex={normalizedPrimary}
              secondaryHex={normalizedSecondary}
              kitPattern={kitPattern}
              size="lg"
            />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              {badgeDataUrl ? "Custom Crest" : "Auto Crest"}
            </span>
          </div>

          <div className="h-12 w-px bg-white/[0.08]" />

          <div className="flex items-center gap-2">
            <div className="flex flex-col items-center gap-1">
              <JerseyIcon
                number={10}
                primaryHex={normalizedPrimary}
                secondaryHex={normalizedSecondary}
                kitPattern={kitPattern}
                size="lg"
              />
              <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                Outfield Kit
              </span>
            </div>
          </div>
        </div>

        {/* Kit Pattern Switcher */}
        <div className="w-full sm:w-auto">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
            Shirt Pattern
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {KIT_PATTERNS.map((pat) => (
              <button
                key={pat.code}
                type="button"
                onClick={() => setKitPattern(pat.code)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${
                  kitPattern === pat.code
                    ? "bg-white text-black"
                    : "border border-white/[0.08] bg-[#050507] text-zinc-300 hover:border-white/[0.2] hover:text-white"
                }`}
              >
                {pat.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Club / Team Badge Upload Zone */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex items-start gap-2.5">
            <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-zinc-400" />
            <div>
              <div className="text-xs font-bold text-white">
                Club / Team Badge (Optional)
              </div>
              <p className="text-[11px] text-zinc-400">
                Upload a transparent PNG, SVG, JPG, or WebP crest — used on your
                team hub and WhatsApp matchday lineup graphics.
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              onChange={(e) => processBadgeFile(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black transition hover:bg-zinc-200"
            >
              <Upload className="h-3.5 w-3.5" />
              {badgeDataUrl ? "Change Badge" : "Upload Badge"}
            </button>

            {badgeDataUrl && (
              <button
                type="button"
                onClick={() => {
                  setBadgeDataUrl("");
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-2 text-xs font-semibold text-rose-400 transition hover:border-white/[0.24]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            processBadgeFile(e.dataTransfer.files?.[0]);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`mt-3 flex cursor-pointer items-center justify-center rounded-lg border border-dashed px-4 py-3 text-center text-xs transition ${
            isDragging
              ? "border-white/50 bg-white/[0.06] text-white"
              : "border-white/[0.12] bg-[#050507]/70 text-zinc-400 hover:border-white/[0.24] hover:text-zinc-200"
          }`}
        >
          {badgeDataUrl
            ? "Custom badge loaded! Click or drop another image file here to replace it."
            : "Drag & drop your club crest image here, or click to browse files"}
        </div>

        {uploadError && (
          <p className="mt-2 text-xs text-rose-400">{uploadError}</p>
        )}
      </div>

      {/* In-App Kit Colour Studio */}
      <div className="space-y-3.5 rounded-lg border border-white/[0.08] bg-[#111114] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Palette className="h-4 w-4 text-zinc-400" />
            <span className="text-xs font-bold text-white">
              Kit Colour Picker
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSwapColors}
              className="inline-flex items-center gap-1 rounded-md border border-white/[0.1] bg-[#050507] px-2.5 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-white/[0.22] hover:text-white"
            >
              <ArrowLeftRight className="h-3 w-3" />
              Swap Primary &amp; Trim
            </button>

            <button
              type="button"
              onClick={() => setShowCustomControls((v) => !v)}
              aria-expanded={showCustomControls}
              className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[11px] font-semibold transition ${
                showCustomControls
                  ? "border-white/40 bg-white/[0.08] text-white"
                  : "border-white/[0.1] bg-[#050507] text-zinc-300 hover:border-white/[0.22] hover:text-white"
              }`}
            >
              <Sliders className="h-3 w-3" />
              Custom &amp; Hex
              <ChevronDown
                className={`h-3 w-3 transition-transform ${
                  showCustomControls ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>
        </div>

        {/* Target Slot Tabs: Primary vs Secondary */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveSlot("primary")}
            className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition ${
              activeSlot === "primary"
                ? "border-white/40 bg-white/[0.06]"
                : "border-white/[0.08] bg-[#050507] hover:border-white/[0.18]"
            }`}
          >
            <span
              className="h-7 w-7 shrink-0 rounded-md ring-1 ring-white/25"
              style={{ backgroundColor: normalizedPrimary }}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white">
                1. Primary Shirt
              </div>
              <div className="font-mono text-[11px] uppercase text-zinc-400">
                {normalizedPrimary}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveSlot("secondary")}
            className={`flex items-center gap-2.5 rounded-lg border p-2.5 text-left transition ${
              activeSlot === "secondary"
                ? "border-white/40 bg-white/[0.06]"
                : "border-white/[0.08] bg-[#050507] hover:border-white/[0.18]"
            }`}
          >
            <span
              className="h-7 w-7 shrink-0 rounded-md ring-1 ring-white/25"
              style={{ backgroundColor: normalizedSecondary }}
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-white">
                2. Trim / Stripes / #
              </div>
              <div className="font-mono text-[11px] uppercase text-zinc-400">
                {normalizedSecondary}
              </div>
            </div>
          </button>
        </div>

        {/* 16 Instant Kit Swatches */}
        <div>
          <div className="mb-2 text-[11px] text-zinc-400">
            Tap a colour for{" "}
            <strong className="text-white">
              {activeSlot === "primary"
                ? "Primary Shirt"
                : "Trim / Stripes / Numbers"}
            </strong>
            :
          </div>
          <div className="grid grid-cols-8 gap-2 sm:grid-cols-16">
            {KIT_SWATCHES.map((sw) => {
              const isSelected =
                currentHex.toLowerCase() === sw.hex.toLowerCase();
              return (
                <button
                  key={sw.hex}
                  type="button"
                  title={sw.name}
                  aria-label={`Select ${sw.name}`}
                  onClick={() => applyColor(sw.hex)}
                  className={`h-8 w-full rounded-md transition hover:scale-105 ${
                    isSelected
                      ? "ring-2 ring-white ring-offset-2 ring-offset-[#111114]"
                      : "ring-1 ring-white/20"
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              );
            })}
          </div>
        </div>

        {/* Collapsible Custom Spectrum Sliders + Exact Hex Code */}
        {showCustomControls && (
          <div className="space-y-3 rounded-lg border border-white/[0.08] bg-[#050507] p-3.5">
            <div>
              <div className="flex justify-between text-[11px] text-zinc-400">
                <span>Hue Spectrum</span>
                <span className="tabular-nums">{hue}°</span>
              </div>
              <input
                type="range"
                min={0}
                max={360}
                value={hue}
                onChange={(e) =>
                  handleSliderChange(Number(e.target.value), sat, light)
                }
                className="mt-1 h-2.5 w-full cursor-pointer appearance-none rounded-md"
                style={{
                  background:
                    "linear-gradient(to right, #ef4444, #eab308, #22c55e, #06b6d4, #3b82f6, #a855f7, #ef4444)",
                }}
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Richness (Saturation)</span>
                  <span className="tabular-nums">{sat}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sat}
                  onChange={(e) =>
                    handleSliderChange(hue, Number(e.target.value), light)
                  }
                  className="mt-1 h-2 w-full cursor-pointer accent-white"
                />
              </div>

              <div>
                <div className="flex justify-between text-[11px] text-zinc-400">
                  <span>Brightness</span>
                  <span className="tabular-nums">{light}%</span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={96}
                  value={light}
                  onChange={(e) =>
                    handleSliderChange(hue, sat, Number(e.target.value))
                  }
                  className="mt-1 h-2 w-full cursor-pointer accent-white"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-white/[0.08] pt-3">
              <span className="text-[11px] font-medium text-zinc-400">
                Exact Hex Code:
              </span>
              <input
                type="text"
                value={currentHex}
                onChange={(e) => handleHexInput(e.target.value)}
                maxLength={7}
                className="w-28 rounded-md border border-white/[0.1] bg-[#111114] px-2.5 py-1 font-mono text-xs uppercase text-white focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
