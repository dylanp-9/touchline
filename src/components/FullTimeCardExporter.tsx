"use client";

import React, { useRef, useState } from "react";
import { toPng } from "html-to-image";
import { Crown, Download, Share2, X } from "lucide-react";
import { isSmallSidedFormat } from "@/lib/formats";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import type { KitPattern, MatchFormat } from "@prisma/client";

export interface FullTimeGoalscorer {
  name: string;
  goals: number;
}

export interface FullTimeCardExporterProps {
  teamName: string;
  teamSlug: string;
  clubName?: string;
  opponent: string;
  format: MatchFormat;
  competitionName?: string;
  venueType?: string;
  kickoffLabel?: string;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  badgeDataUrl?: string | null;
  teamGoals: number;
  opponentGoals: number;
  goalscorers: FullTimeGoalscorer[];
  motmName: string | null;
}

export function FullTimeCardExporter({
  teamName,
  teamSlug,
  clubName,
  opponent,
  format,
  competitionName,
  venueType,
  kickoffLabel,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  badgeDataUrl,
  teamGoals,
  opponentGoals,
  goalscorers,
  motmName,
}: FullTimeCardExporterProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);

  const isSmallSided = isSmallSidedFormat(format);

  const metaParts: string[] = [];
  if (competitionName) metaParts.push(competitionName);
  if (!isSmallSided && venueType) metaParts.push(venueType);
  if (kickoffLabel) metaParts.push(kickoffLabel);
  const metaHeader = metaParts.join(" · ");

  const sortedScorers = [...goalscorers]
    .filter((s) => s.goals > 0)
    .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name));

  const formattedScorers = sortedScorers
    .map((s) => (s.goals > 1 ? `${s.name} ×${s.goals}` : s.name))
    .join(" · ");

  const resultLabel =
    teamGoals > opponentGoals
      ? "WIN"
      : teamGoals < opponentGoals
      ? "DEFEAT"
      : "DRAW";

  const handleExport = async () => {
    if (!exportRef.current) return;
    setIsExporting(true);
    setStatusMsg(null);
    try {
      const dataUrl = await toPng(exportRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#050507",
      });

      const fileName = `${teamSlug}-vs-${opponent
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")}-full-time.png`;

      if (
        typeof navigator !== "undefined" &&
        "canShare" in navigator &&
        typeof navigator.canShare === "function"
      ) {
        try {
          const blob = await (await fetch(dataUrl)).blob();
          const file = new File([blob], fileName, { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              title: `Full Time: ${teamName} ${teamGoals}–${opponentGoals} ${opponent}`,
              text: `Full Time: ${teamName} ${teamGoals}–${opponentGoals} ${opponent}`,
              files: [file],
            });
            setStatusMsg("Shared Full-Time card.");
            setIsExporting(false);
            return;
          }
        } catch (err) {
          if (err instanceof Error && err.name === "AbortError") {
            setIsExporting(false);
            return;
          }
          // Fall through to direct download
        }
      }

      const link = document.createElement("a");
      link.download = fileName;
      link.href = dataUrl;
      link.click();
      setStatusMsg(`Downloaded ${fileName}`);
    } catch {
      setStatusMsg("Could not render Full-Time card — please try again.");
    } finally {
      setIsExporting(false);
    }
  };

  const renderPosterCard = (forExport: boolean) => (
    <div
      ref={forExport ? exportRef : undefined}
      style={forExport ? { width: 540 } : undefined}
      className="relative overflow-hidden rounded-lg border border-white/[0.1] bg-[#050507] text-white"
    >
      {/* Subtle Top Accent Bar */}
      <div
        className="h-1 w-full"
        style={{
          background: `linear-gradient(90deg, ${primaryKitHex} 0%, ${secondaryKitHex} 55%, rgba(255,255,255,0.22) 100%)`,
        }}
      />

      <div className="px-6 pb-6 pt-6 sm:px-8 sm:pb-7 sm:pt-7">
        {/* Top Row: Club Crest + Micro-Header + FULL TIME Badge */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <TeamCrestBadge
              teamName={teamName}
              badgeDataUrl={badgeDataUrl ?? null}
              primaryHex={primaryKitHex}
              secondaryHex={secondaryKitHex}
              kitPattern={kitPattern}
              size="sm"
            />
            <div className="min-w-0">
              {clubName && (
                <div className="truncate text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                  {clubName}
                </div>
              )}
              {metaHeader && (
                <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                  {metaHeader}
                </div>
              )}
            </div>
          </div>

          <span className="shrink-0 rounded border border-white/[0.14] bg-white px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.2em] text-black">
            FULL TIME
          </span>
        </div>

        {/* Hairline Divider */}
        <div className="my-5 h-px w-full bg-white/[0.08]" />

        {/* Oversized Editorial Scoreline */}
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 py-2">
          <div className="min-w-0 text-right">
            <div className="break-words text-sm font-extrabold uppercase tracking-tight text-white sm:text-base">
              {teamName}
            </div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              {resultLabel}
            </div>
          </div>

          <div className="flex items-center justify-center gap-2.5 rounded-lg border border-white/[0.08] bg-[#111114] px-4 py-2.5">
            <span className="font-display text-4xl font-black leading-none tracking-tight text-white tabular-nums sm:text-5xl">
              {teamGoals}
            </span>
            <span className="text-xl font-light text-zinc-600">–</span>
            <span className="font-display text-4xl font-black leading-none tracking-tight text-zinc-300 tabular-nums sm:text-5xl">
              {opponentGoals}
            </span>
          </div>

          <div className="min-w-0 text-left">
            <div className="break-words text-sm font-extrabold uppercase tracking-tight text-zinc-200 sm:text-base">
              {opponent}
            </div>
            <div className="mt-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-500">
              OPPONENT
            </div>
          </div>
        </div>

        {/* Compact Goalscorers & Crowned MOTM */}
        {(formattedScorers || motmName) && (
          <div className="mt-5 space-y-2.5 border-t border-white/[0.08] pt-4">
            {formattedScorers && (
              <div className="text-center">
                <div className="text-[9px] font-bold uppercase tracking-[0.22em] text-zinc-500">
                  GOALSCORERS
                </div>
                <p className="mt-1 text-xs font-semibold tracking-wide text-zinc-200">
                  {formattedScorers}
                </p>
              </div>
            )}

            {motmName && (
              <div className="flex justify-center pt-1">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.14] bg-[#111114] px-3 py-1 text-[11px] font-bold text-white">
                  <Crown className="h-3.5 w-3.5 text-amber-400" />
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-zinc-400">
                    MOTM
                  </span>
                  <span>{motmName}</span>
                </span>
              </div>
            )}
          </div>
        )}

        {/* Minimal TOUCHLINE Footer Mark */}
        <div className="mt-6 flex items-center justify-between border-t border-white/[0.08] pt-3.5">
          <span className="text-[9px] font-black uppercase tracking-[0.28em] text-zinc-500">
            TOUCHLINE
          </span>
          <span className="text-[9px] font-semibold uppercase tracking-[0.18em] text-zinc-600">
            MATCHDAY EDITION
          </span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setStatusMsg(null);
          setIsOpen(true);
        }}
        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black transition hover:bg-zinc-200"
      >
        <Share2 className="h-3.5 w-3.5" />
        Share Full-Time Card
      </button>

      {/* Off-screen fixed-width 540px export poster for consistent 1080px PNG rendering */}
      {isOpen && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed left-[-9999px] top-0 z-[-1]"
        >
          {renderPosterCard(true)}
        </div>
      )}

      {/* Preview & Share Modal */}
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-lg border border-white/[0.1] bg-[#111114] p-4 shadow-2xl sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-zinc-400">
                  Full-Time Graphic
                </div>
                <h3 className="text-sm font-extrabold text-white">
                  Ready for WhatsApp & Social
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close Full-Time card preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-[#050507] text-zinc-400 transition hover:border-white/25 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Live Responsive Preview */}
            <div>{renderPosterCard(false)}</div>

            {statusMsg && (
              <p className="mt-3 text-center text-xs font-medium text-zinc-300">
                {statusMsg}
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-white/25 hover:text-white"
              >
                Close
              </button>
              <button
                type="button"
                disabled={isExporting}
                onClick={handleExport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                {isExporting ? "Rendering PNG..." : "Share / Download PNG"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
