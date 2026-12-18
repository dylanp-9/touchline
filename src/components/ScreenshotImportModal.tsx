"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Upload,
  Loader2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  X,
  Plus,
  ClipboardPaste,
  Copy,
  Check,
  Sparkles,
} from "lucide-react";
import { syncParsedLeagueBundleAction } from "@/app/actions/league";
import {
  matchesOurTeam,
  normalizeName,
  type ParsedDivisionResultRow,
  type ParsedFixtureRow,
  type ParsedStandingRow,
} from "@/lib/league-sync";
import type {
  ScreenshotFixtureRow,
  ScreenshotImportMode,
  ScreenshotLeagueTableRow,
  ScreenshotResultRow,
} from "@/app/api/ai/parse-screenshot/route";

export interface ScreenshotImportCompetitionOption {
  id: string;
  name: string;
}

const MODE_LABELS: Record<ScreenshotImportMode, string> = {
  league_table: "League Table",
  fixtures: "Fixtures",
  results: "Results",
};

function buildExternalAiPrompt(
  mode: ScreenshotImportMode,
  teamName: string
): string {
  if (mode === "league_table") {
    return [
      "Extract every row from this football league standings table screenshot as clean tab-separated (TSV) text.",
      "Use this exact header row:",
      "Pos\tTeam\tP\tW\tD\tL\tGF\tGA\tGD\tPts\tForm",
      "Rules:",
      "- Strip any club badge initials/icons or rank prefixes from the Team column.",
      "- If GF or GA are not shown, put 0 for GF and 0 for GA and keep the exact GD.",
      "- Format Form as up to 5 uppercase W/D/L letters (e.g. WWDLW), reading green=W, grey/amber=D, red=L left to right. Leave blank if not shown.",
      "- Return ONLY the raw tab-separated rows inside a single code block with no commentary.",
    ].join("\n");
  }

  if (mode === "fixtures") {
    return [
      `Extract every upcoming football fixture from this screenshot as clean tab-separated (TSV) text. Our team is "${teamName}".`,
      "Use this exact header row:",
      "Date\tTime\tHome Team\tAway Team\tVenue\tCompetition",
      "Rules:",
      "- Use YYYY-MM-DD for Date and 24-hour HH:MM for Time (default 10:30 if unknown).",
      "- Strip any club badge initials/icons from team names.",
      "- Leave Venue or Competition blank if not shown.",
      "- Return ONLY the raw tab-separated rows inside a single code block with no commentary.",
    ].join("\n");
  }

  return [
    `Extract every completed football match result from this screenshot as clean tab-separated (TSV) text. Our team is "${teamName}".`,
    "Use this exact format (one match per line):",
    "Date\tHome Team\tScore\tAway Team",
    "Example: 2026-12-06\tOakwood Rovers\t3 - 1\tRed Lion Athletic",
    "Rules:",
    "- Use YYYY-MM-DD or DD/MM/YYYY for Date.",
    "- Strip any club badge initials/icons from team names.",
    "- Return ONLY the raw tab-separated rows inside a single code block with no commentary.",
  ].join("\n");
}

const ALLOWED_IMAGE_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
]);

function buildKickoffIso(dateStr: string, timeStr: string): {
  iso: string;
  display: string;
} {
  const cleanDate = dateStr.trim();
  const cleanTime = timeStr.trim() || "10:30";
  const timeMatch = cleanTime.match(/^(\d{1,2}):(\d{2})$/);
  const hh = timeMatch ? timeMatch[1].padStart(2, "0") : "10";
  const mm = timeMatch ? timeMatch[2] : "30";

  let parsedDate: Date | null = null;

  // ISO YYYY-MM-DD
  const isoMatch = cleanDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    parsedDate = new Date(
      `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}T${hh}:${mm}:00`
    );
  }

  // UK DD/MM/YYYY or DD/MM/YY
  if (!parsedDate) {
    const ukMatch = cleanDate.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
    if (ukMatch) {
      const year = ukMatch[3].length === 2 ? `20${ukMatch[3]}` : ukMatch[3];
      parsedDate = new Date(
        `${year}-${ukMatch[2].padStart(2, "0")}-${ukMatch[1].padStart(2, "0")}T${hh}:${mm}:00`
      );
    }
  }

  // Natural date fallback (e.g. "12 Jan 2027")
  if (!parsedDate && cleanDate) {
    const attempt = new Date(`${cleanDate} ${hh}:${mm}`);
    if (!Number.isNaN(attempt.getTime())) {
      parsedDate = attempt;
    }
  }

  if (!parsedDate || Number.isNaN(parsedDate.getTime())) {
    parsedDate = new Date();
    parsedDate.setDate(parsedDate.getDate() + 7);
    parsedDate.setHours(Number(hh), Number(mm), 0, 0);
  }

  return {
    iso: parsedDate.toISOString(),
    display: parsedDate.toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }) + ` ${hh}:${mm}`,
  };
}

function parseOptionalIsoDate(dateStr: string): string | null {
  const cleanDate = dateStr.trim();
  if (!cleanDate) return null;
  const isoMatch = cleanDate.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (isoMatch) {
    const d = new Date(
      `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}-${isoMatch[3].padStart(2, "0")}T12:00:00Z`
    );
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const ukMatch = cleanDate.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (ukMatch) {
    const year = ukMatch[3].length === 2 ? `20${ukMatch[3]}` : ukMatch[3];
    const d = new Date(
      `${year}-${ukMatch[2].padStart(2, "0")}-${ukMatch[1].padStart(2, "0")}T12:00:00Z`
    );
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const attempt = new Date(cleanDate);
  return Number.isNaN(attempt.getTime()) ? null : attempt.toISOString();
}

export function ScreenshotImportModal({
  open,
  onClose,
  teamId,
  teamSlug,
  teamName,
  clubName,
  teamAlias,
  competitions,
  defaultCompetitionId,
  initialMode = "league_table",
  onSaved,
  onSwitchToSmartPaste,
}: {
  open: boolean;
  onClose: () => void;
  teamId: string;
  teamSlug: string;
  teamName: string;
  clubName?: string;
  teamAlias?: string | null;
  competitions: ScreenshotImportCompetitionOption[];
  defaultCompetitionId?: string;
  initialMode?: ScreenshotImportMode;
  onSaved?: (message: string) => void;
  onSwitchToSmartPaste?: (mode: ScreenshotImportMode) => void;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<ScreenshotImportMode>(initialMode);
  const [selectedCompId, setSelectedCompId] = useState<string>(
    defaultCompetitionId || competitions[0]?.id || ""
  );
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isSaving, startSaveTransition] = useTransition();

  const [tableRows, setTableRows] = useState<ScreenshotLeagueTableRow[]>([]);
  const [fixtureRows, setFixtureRows] = useState<ScreenshotFixtureRow[]>([]);
  const [resultRows, setResultRows] = useState<ScreenshotResultRow[]>([]);
  const [hasParsed, setHasParsed] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);

  const aliases = useMemo(
    () => [teamAlias ?? "", teamName, clubName ?? ""].filter(Boolean),
    [teamAlias, teamName, clubName]
  );

  useEffect(() => {
    if (open) {
      setMode(initialMode);
      setSelectedCompId(defaultCompetitionId || competitions[0]?.id || "");
      setError(null);
      setSuccessMsg(null);
    }
  }, [open, initialMode, defaultCompetitionId, competitions]);

  // Clean up object URL on change/unmount
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const parseFile = useCallback(
    async (file: File, targetMode: ScreenshotImportMode) => {
      if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
        setError("Please upload a PNG, JPEG, or WebP screenshot.");
        return;
      }

      setError(null);
      setSuccessMsg(null);
      setIsParsing(true);
      setHasParsed(false);

      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("mode", targetMode);
        formData.append("teamId", teamId);
        formData.append("teamName", teamAlias?.trim() || teamName);

        const res = await fetch("/api/ai/parse-screenshot", {
          method: "POST",
          body: formData,
        });

        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) {
          setError(data.error || "Failed to parse screenshot.");
          return;
        }

        const rows = Array.isArray(data.rows) ? data.rows : [];
        if (targetMode === "league_table") {
          setTableRows(rows as ScreenshotLeagueTableRow[]);
        } else if (targetMode === "fixtures") {
          setFixtureRows(rows as ScreenshotFixtureRow[]);
        } else {
          setResultRows(rows as ScreenshotResultRow[]);
        }
        setHasParsed(true);

        if (rows.length === 0) {
          setError(
            `No ${MODE_LABELS[targetMode].toLowerCase()} rows were detected in this image. Try cropping closer to the table or switching modes.`
          );
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Network error while parsing screenshot."
        );
      } finally {
        setIsParsing(false);
      }
    },
    [teamId, teamAlias, teamName]
  );

  const handleIncomingFile = useCallback(
    (file: File) => {
      if (!ALLOWED_IMAGE_TYPES.has(file.type.toLowerCase())) {
        setError("Only PNG, JPEG, and WebP images are supported.");
        return;
      }
      setSelectedFile(file);
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return URL.createObjectURL(file);
      });
      void parseFile(file, mode);
    },
    [mode, parseFile]
  );

  // Support Ctrl+V / Cmd+V clipboard paste while modal is open
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of Array.from(items)) {
        if (item.type.startsWith("image/")) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            handleIncomingFile(blob);
            return;
          }
        }
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, handleIncomingFile]);

  if (!open) return null;

  const activeRowCount =
    mode === "league_table"
      ? tableRows.length
      : mode === "fixtures"
      ? fixtureRows.length
      : resultRows.length;

  const handleSwitchMode = (nextMode: ScreenshotImportMode) => {
    setMode(nextMode);
    setError(null);
    setSuccessMsg(null);
    setHasParsed(false);
    setTableRows([]);
    setFixtureRows([]);
    setResultRows([]);
    if (selectedFile) {
      void parseFile(selectedFile, nextMode);
    }
  };

  const handleConfirmAndSave = () => {
    if (!selectedCompId) {
      setError("Please select a competition before saving.");
      return;
    }
    setError(null);
    setSuccessMsg(null);

    const effectiveTeamName = teamAlias?.trim() || teamName;
    const activeCompName =
      competitions.find((c) => c.id === selectedCompId)?.name ?? null;

    startSaveTransition(async () => {
      let standings: ParsedStandingRow[] | undefined;
      let fixtures: ParsedFixtureRow[] | undefined;
      let results: ParsedDivisionResultRow[] | undefined;

      if (mode === "league_table") {
        standings = tableRows
          .filter((r) => r.teamName.trim())
          .map((r, idx) => ({
            position: idx + 1,
            teamName: r.teamName.trim(),
            isOurTeam: matchesOurTeam(r.teamName, aliases),
            played: Math.max(0, Math.trunc(r.played)),
            won: Math.max(0, Math.trunc(r.won)),
            drawn: Math.max(0, Math.trunc(r.drawn)),
            lost: Math.max(0, Math.trunc(r.lost)),
            goalsFor: Math.max(0, Math.trunc(r.goalsFor)),
            goalsAgainst: Math.max(0, Math.trunc(r.goalsAgainst)),
            goalDiff: Math.trunc(r.goalDifference),
            points: Math.trunc(r.points),
            form: r.form ?? null,
          }));
      } else if (mode === "fixtures") {
        fixtures = fixtureRows
          .filter((r) => r.opponent.trim())
          .map((r) => {
            const kickoff = buildKickoffIso(r.date, r.time);
            const opp = r.opponent.trim();
            const key = `ss-fix-${kickoff.iso.slice(0, 10)}-${normalizeName(opp).replace(/\s+/g, "-")}`;
            return {
              kickoffIso: kickoff.iso,
              kickoffDisplay: kickoff.display,
              opponent: opp,
              homeTeam: r.isHome ? effectiveTeamName : opp,
              awayTeam: r.isHome ? opp : effectiveTeamName,
              venueType: r.isHome ? "HOME" : "AWAY",
              venueName: null,
              competitionName: r.competition.trim() || activeCompName,
              externalFixtureKey: key,
            };
          });
      } else {
        results = resultRows
          .filter((r) => r.opponent.trim())
          .map((r) => {
            const opp = r.opponent.trim();
            const homeTeam = r.isHome ? effectiveTeamName : opp;
            const awayTeam = r.isHome ? opp : effectiveTeamName;
            const homeGoals = r.isHome
              ? Math.max(0, Math.trunc(r.ourGoals))
              : Math.max(0, Math.trunc(r.theirGoals));
            const awayGoals = r.isHome
              ? Math.max(0, Math.trunc(r.theirGoals))
              : Math.max(0, Math.trunc(r.ourGoals));
            const playedIso = parseOptionalIsoDate(r.date);
            const dateSlug = (r.date.trim() || "undated").replace(
              /[^a-z0-9]+/gi,
              "-"
            );
            const externalKey = `ss-res-${dateSlug}-${normalizeName(homeTeam).replace(/\s+/g, "-")}-${normalizeName(awayTeam).replace(/\s+/g, "-")}`;

            return {
              dateLabel: r.date.trim() || null,
              playedIso,
              homeTeam,
              awayTeam,
              homeGoals,
              awayGoals,
              involvesOurTeam: true,
              externalKey,
            };
          });
      }

      const res = await syncParsedLeagueBundleAction({
        teamId,
        teamSlug,
        competitionId: selectedCompId,
        provider: "MANUAL_PASTE",
        teamAlias: effectiveTeamName,
        standings,
        fixtures,
        results,
      });

      if (res.error) {
        setError(res.error);
        return;
      }

      const msg = res.success ?? "Saved screenshot data!";
      setSuccessMsg(msg);
      onSaved?.(msg);
      router.refresh();
      setTimeout(() => {
        onClose();
      }, 600);
    });
  };

  const handleCopyExternalPrompt = async () => {
    const promptText = buildExternalAiPrompt(
      mode,
      teamAlias?.trim() || teamName
    );
    try {
      await navigator.clipboard.writeText(promptText);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      setError("Could not copy to clipboard — please allow clipboard access.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/80 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Upload Screenshot Import"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[85dvh] w-full max-w-5xl flex-col overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111114] shadow-2xl sm:rounded-lg">
        {/* Sticky Header */}
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#050507] text-white">
              <Camera className="h-4 w-4" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold uppercase tracking-tight text-white">
                Screenshot-to-Data Import
              </h2>
              <p className="text-xs text-zinc-400">
                Upload, drag-and-drop, or paste (Ctrl+V) a screenshot of your
                league table, fixtures, or results to preview and edit before
                saving.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#050507] text-zinc-400 transition hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {/* Controls Row: Mode Selector + Competition */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#050507] p-1 text-xs">
              {(["league_table", "fixtures", "results"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleSwitchMode(m)}
                  disabled={isParsing || isSaving}
                  className={`rounded-md px-3.5 py-1.5 font-bold transition ${
                    mode === m
                      ? "bg-white text-black"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {MODE_LABELS[m]}
                </button>
              ))}
            </div>

            {competitions.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-400">Save to:</span>
                <select
                  value={selectedCompId}
                  onChange={(e) => setSelectedCompId(e.target.value)}
                  className="rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-white focus:border-white/30 focus:outline-none"
                >
                  {competitions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Dropzone / File Picker / Paste Target */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const f = e.dataTransfer.files?.[0];
              if (f) handleIncomingFile(f);
            }}
            onClick={() => fileInputRef.current?.click()}
            className={`cursor-pointer rounded-lg border border-dashed p-5 text-center transition ${
              isDragging
                ? "border-white/50 bg-white/[0.06]"
                : "border-white/[0.14] bg-[#050507] hover:border-white/30"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleIncomingFile(f);
                e.target.value = "";
              }}
            />

            <div className="flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
              {previewUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={previewUrl}
                  alt="Uploaded screenshot preview"
                  className="h-20 w-auto max-w-[160px] rounded-lg border border-white/[0.12] object-cover"
                />
              )}

              <div className="space-y-1">
                {isParsing ? (
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-white">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Scanning screenshot with AI...
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 text-sm font-bold text-white">
                    <Upload className="h-4 w-4 text-zinc-300" />
                    {selectedFile
                      ? `Replace "${selectedFile.name}"`
                      : "Click to upload or drag & drop screenshot"}
                  </div>
                )}
                <p className="flex items-center justify-center gap-1.5 text-[11px] text-zinc-400">
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  Supports PNG, JPEG, WebP — or press Ctrl+V / Cmd+V to paste
                  from clipboard
                </p>
              </div>
            </div>
          </div>

          {/* Alerts + "Use Your Own AI" Smart Paste Fallback */}
          {error && (
            <div className="space-y-3">
              <div className="flex items-start gap-2 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>

              <div className="rounded-lg border border-white/[0.1] bg-[#050507] p-4">
                <div className="flex items-start gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.08] bg-[#111114] text-white">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        Use Your Own AI Fallback
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-zinc-300">
                        AI scanner is temporarily busy. Upload your screenshot to
                        ChatGPT, Gemini, or Claude with this prompt, then paste
                        the reply into Smart Paste.
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleCopyExternalPrompt}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black transition hover:bg-zinc-200"
                      >
                        {copiedPrompt ? (
                          <>
                            <Check className="h-3.5 w-3.5" />
                            Copied AI Prompt
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy AI Prompt
                          </>
                        )}
                      </button>

                      {onSwitchToSmartPaste && (
                        <button
                          type="button"
                          onClick={() => onSwitchToSmartPaste(mode)}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.14] bg-[#111114] px-3.5 py-2 text-xs font-bold text-white transition hover:border-white/30"
                        >
                          <Sparkles className="h-3.5 w-3.5 text-zinc-400" />
                          Switch to Smart Paste
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {successMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-white/[0.14] bg-white/[0.04] px-4 py-3 text-xs text-zinc-100">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-white" />
              <span>{successMsg}</span>
            </div>
          )}

          {/* Editable Preview Table */}
          {(hasParsed || activeRowCount > 0) && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                  Editable Preview ({activeRowCount}{" "}
                  {activeRowCount === 1 ? "row" : "rows"})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (mode === "league_table") {
                      setTableRows((prev) => [
                        ...prev,
                        {
                          teamName: "",
                          played: 0,
                          won: 0,
                          drawn: 0,
                          lost: 0,
                          goalsFor: 0,
                          goalsAgainst: 0,
                          goalDifference: 0,
                          points: 0,
                          form: null,
                        },
                      ]);
                    } else if (mode === "fixtures") {
                      setFixtureRows((prev) => [
                        ...prev,
                        {
                          date: "",
                          time: "10:30",
                          opponent: "",
                          isHome: true,
                          competition: "",
                        },
                      ]);
                    } else {
                      setResultRows((prev) => [
                        ...prev,
                        {
                          date: "",
                          opponent: "",
                          ourGoals: 0,
                          theirGoals: 0,
                          isHome: true,
                          competition: "",
                        },
                      ]);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-[#050507] px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
                >
                  <Plus className="h-3 w-3" />
                  Add Row
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#050507]">
                {mode === "league_table" && (
                  <table className="w-full min-w-[700px] text-left text-xs">
                    <thead className="border-b border-white/[0.08] bg-[#111114] text-[10px] uppercase tracking-wider text-zinc-400">
                      <tr>
                        <th className="w-8 px-2 py-2 text-center">#</th>
                        <th className="px-2 py-2">Team Name</th>
                        <th className="w-14 px-1.5 py-2 text-center">P</th>
                        <th className="w-14 px-1.5 py-2 text-center">W</th>
                        <th className="w-14 px-1.5 py-2 text-center">D</th>
                        <th className="w-14 px-1.5 py-2 text-center">L</th>
                        <th className="w-14 px-1.5 py-2 text-center">GF</th>
                        <th className="w-14 px-1.5 py-2 text-center">GA</th>
                        <th className="w-14 px-1.5 py-2 text-center">GD</th>
                        <th className="w-16 px-1.5 py-2 text-center">Pts</th>
                        <th className="w-20 px-1.5 py-2 text-center">Form</th>
                        <th className="w-10 px-2 py-2 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {tableRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="num px-2 py-1.5 text-center font-bold text-zinc-400">
                            {idx + 1}
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.teamName}
                              onChange={(e) => {
                                const val = e.target.value;
                                setTableRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, teamName: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          {(
                            [
                              "played",
                              "won",
                              "drawn",
                              "lost",
                              "goalsFor",
                              "goalsAgainst",
                              "goalDifference",
                              "points",
                            ] as const
                          ).map((field) => (
                            <td key={field} className="px-1 py-1.5">
                              <input
                                type="number"
                                value={row[field]}
                                onChange={(e) => {
                                  const num = parseInt(e.target.value, 10) || 0;
                                  setTableRows((prev) =>
                                    prev.map((r, i) =>
                                      i === idx ? { ...r, [field]: num } : r
                                    )
                                  );
                                }}
                                className="num w-full rounded-md border border-white/[0.08] bg-[#111114] px-1.5 py-1 text-center text-xs text-white focus:border-white/30 focus:outline-none"
                              />
                            </td>
                          ))}
                          <td className="px-1 py-1.5">
                            <input
                              type="text"
                              maxLength={5}
                              placeholder="WWDLW"
                              value={row.form ?? ""}
                              onChange={(e) => {
                                const val = e.target.value
                                  .toUpperCase()
                                  .replace(/[^WDL]/g, "")
                                  .slice(0, 5);
                                setTableRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx
                                      ? { ...r, form: val.length > 0 ? val : null }
                                      : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-1.5 py-1 text-center text-xs uppercase tracking-wider text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              title="Delete row"
                              onClick={() =>
                                setTableRows((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="rounded p-1 text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {mode === "fixtures" && (
                  <table className="w-full min-w-[640px] text-left text-xs">
                    <thead className="border-b border-white/[0.08] bg-[#111114] text-[10px] uppercase tracking-wider text-zinc-400">
                      <tr>
                        <th className="w-36 px-2 py-2">Date</th>
                        <th className="w-24 px-2 py-2">Time</th>
                        <th className="px-2 py-2">Opponent</th>
                        <th className="w-20 px-2 py-2 text-center">H / A</th>
                        <th className="w-44 px-2 py-2">Competition</th>
                        <th className="w-10 px-2 py-2 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {fixtureRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.date}
                              placeholder="YYYY-MM-DD"
                              onChange={(e) => {
                                const val = e.target.value;
                                setFixtureRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, date: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.time}
                              placeholder="10:30"
                              onChange={(e) => {
                                const val = e.target.value;
                                setFixtureRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, time: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.opponent}
                              onChange={(e) => {
                                const val = e.target.value;
                                setFixtureRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, opponent: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setFixtureRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, isHome: !r.isHome } : r
                                  )
                                )
                              }
                              className={`w-16 rounded-md border px-2 py-1 text-[10px] font-bold transition ${
                                row.isHome
                                  ? "border-white/25 bg-white text-black"
                                  : "border-white/[0.12] bg-[#111114] text-zinc-300"
                              }`}
                            >
                              {row.isHome ? "HOME" : "AWAY"}
                            </button>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.competition}
                              placeholder="Optional"
                              onChange={(e) => {
                                const val = e.target.value;
                                setFixtureRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, competition: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              title="Delete row"
                              onClick={() =>
                                setFixtureRows((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="rounded p-1 text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {mode === "results" && (
                  <table className="w-full min-w-[660px] text-left text-xs">
                    <thead className="border-b border-white/[0.08] bg-[#111114] text-[10px] uppercase tracking-wider text-zinc-400">
                      <tr>
                        <th className="w-32 px-2 py-2">Date</th>
                        <th className="px-2 py-2">Opponent</th>
                        <th className="w-20 px-2 py-2 text-center">Our Gls</th>
                        <th className="w-20 px-2 py-2 text-center">Their Gls</th>
                        <th className="w-20 px-2 py-2 text-center">H / A</th>
                        <th className="w-40 px-2 py-2">Competition</th>
                        <th className="w-10 px-2 py-2 text-center"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.06]">
                      {resultRows.map((row, idx) => (
                        <tr key={idx}>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.date}
                              placeholder="YYYY-MM-DD"
                              onChange={(e) => {
                                const val = e.target.value;
                                setResultRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, date: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.opponent}
                              onChange={(e) => {
                                const val = e.target.value;
                                setResultRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, opponent: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              min={0}
                              value={row.ourGoals}
                              onChange={(e) => {
                                const num = Math.max(
                                  0,
                                  parseInt(e.target.value, 10) || 0
                                );
                                setResultRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, ourGoals: num } : r
                                  )
                                );
                              }}
                              className="num w-full rounded-md border border-white/[0.08] bg-[#111114] px-1.5 py-1 text-center text-xs text-white focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="number"
                              min={0}
                              value={row.theirGoals}
                              onChange={(e) => {
                                const num = Math.max(
                                  0,
                                  parseInt(e.target.value, 10) || 0
                                );
                                setResultRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, theirGoals: num } : r
                                  )
                                );
                              }}
                              className="num w-full rounded-md border border-white/[0.08] bg-[#111114] px-1.5 py-1 text-center text-xs text-white focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              onClick={() =>
                                setResultRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, isHome: !r.isHome } : r
                                  )
                                )
                              }
                              className={`w-16 rounded-md border px-2 py-1 text-[10px] font-bold transition ${
                                row.isHome
                                  ? "border-white/25 bg-white text-black"
                                  : "border-white/[0.12] bg-[#111114] text-zinc-300"
                              }`}
                            >
                              {row.isHome ? "HOME" : "AWAY"}
                            </button>
                          </td>
                          <td className="px-2 py-1.5">
                            <input
                              type="text"
                              value={row.competition}
                              placeholder="Optional"
                              onChange={(e) => {
                                const val = e.target.value;
                                setResultRows((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, competition: val } : r
                                  )
                                );
                              }}
                              className="w-full rounded-md border border-white/[0.08] bg-[#111114] px-2 py-1 text-xs text-white placeholder:text-zinc-600 focus:border-white/30 focus:outline-none"
                            />
                          </td>
                          <td className="px-2 py-1.5 text-center">
                            <button
                              type="button"
                              title="Delete row"
                              onClick={() =>
                                setResultRows((prev) =>
                                  prev.filter((_, i) => i !== idx)
                                )
                              }
                              className="rounded p-1 text-zinc-500 transition hover:bg-rose-500/15 hover:text-rose-400"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] bg-[#111114] px-5 py-3.5">
          <span className="text-xs text-zinc-400">
            {activeRowCount > 0
              ? `Review ${activeRowCount} row${activeRowCount === 1 ? "" : "s"} and click Confirm & Save.`
              : "Upload a screenshot to extract rows automatically."}
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmAndSave}
              disabled={
                isParsing || isSaving || activeRowCount === 0 || !selectedCompId
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:bg-white/15 disabled:text-zinc-500"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Confirm & Save
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
