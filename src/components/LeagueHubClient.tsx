"use client";

import React, { useMemo, useState, useTransition } from "react";
import {
  Globe,
  Upload,
  RefreshCw,
  CheckCircle2,
  CalendarPlus,
  Sparkles,
  AlertCircle,
  History,
  Trophy,
  Trash2,
  Camera,
  X,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { ScreenshotImportModal } from "@/components/ScreenshotImportModal";
import { OpponentH2HModal } from "@/components/OpponentH2HModal";
import {
  LEAGUE_PROVIDER_META,
  computeStandingsFromResults,
  detectSmartImportKind,
  parseDivisionResultsText,
  parseFixturesText,
  parseIcalFixtures,
  parseStandingsText,
  type ParsedDivisionResultRow,
  type ParsedStandingRow,
} from "@/lib/league-sync";
import {
  deleteDivisionResultAction,
  syncParsedLeagueBundleAction,
} from "@/app/actions/league";
import type { LeagueSourceProvider } from "@prisma/client";

export interface SyncLogItem {
  id: string;
  provider: LeagueSourceProvider;
  triggerType: string;
  status: string;
  standingsCount: number;
  fixturesCount: number;
  resultsCount: number;
  message: string;
  createdIso: string;
}

export interface CompetitionLeagueData {
  id: string;
  name: string;
  externalTeamAlias: string | null;
  source: {
    provider: LeagueSourceProvider;
    sourceUrl: string | null;
    icalFeedUrl: string | null;
    divisionCode: string | null;
    teamAlias: string | null;
    faSnippetCode: string | null;
    syncApiKey: string;
    autoSyncEnabled: boolean;
    syncIntervalHours: number;
    lastSyncedIso: string | null;
    lastSyncStatus: string | null;
    lastSyncNote: string | null;
  };
  standings: ParsedStandingRow[];
  divisionResults: Array<ParsedDivisionResultRow & { id: string }>;
  syncLogs: SyncLogItem[];
}

type StudioTab = "screenshot" | "smart-import";
type ImportKind = "standings" | "fixtures" | "results" | "ical";
type ScreenshotMode = "league_table" | "fixtures" | "results";

function formatSyncTriggerBadge(triggerType: string): string {
  switch (triggerType) {
    case "SMART_PASTE":
      return "Smart Paste";
    case "AUTO_REFRESH":
      return "Auto Sync";
    case "SCREENSHOT":
      return "Screenshot";
    case "URL_FETCH":
      return "URL Sync";
    case "ICAL_SYNC":
      return "iCal Sync";
    case "BOOKMARKLET":
      return "Bookmarklet";
    case "PARTNER_WEBHOOK":
      return "Webhook";
    default:
      return triggerType
        .toLowerCase()
        .split("_")
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
        .join(" ");
  }
}

export function LeagueHubClient({
  teamId,
  teamSlug,
  teamName,
  clubName,
  competitions,
  canManage,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  clubName: string;
  competitions: CompetitionLeagueData[];
  canManage: boolean;
}) {
  const initialComp = competitions[0] ?? null;
  const [selectedCompId, setSelectedCompId] = useState<string>(
    initialComp?.id ?? ""
  );
  const activeComp =
    competitions.find((c) => c.id === selectedCompId) ?? initialComp;

  const [studioTab, setStudioTab] = useState<StudioTab>("screenshot");
  const [screenshotMode, setScreenshotMode] =
    useState<ScreenshotMode>("league_table");
  const [provider, setProvider] = useState<LeagueSourceProvider>(
    activeComp?.source.provider ?? "FA_FULL_TIME"
  );
  const [teamAlias, setTeamAlias] = useState<string>(
    activeComp?.source.teamAlias ??
      activeComp?.externalTeamAlias ??
      teamName
  );

  const [importKind, setImportKind] = useState<ImportKind>("standings");
  const [rawPaste, setRawPaste] = useState<string>("");
  const [deriveTableFromResults, setDeriveTableFromResults] =
    useState<boolean>(false);
  const [toast, setToast] = useState<{
    kind: "ok" | "warn" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [confirmDeleteResultId, setConfirmDeleteResultId] = useState<string | null>(null);
  const [showScreenshotModal, setShowScreenshotModal] = useState(false);
  const [showSyncStudio, setShowSyncStudio] = useState(false);
  const [showSyncHistory, setShowSyncHistory] = useState(false);
  const [showFullTableMobile, setShowFullTableMobile] = useState(false);
  const [h2hOpponent, setH2hOpponent] = useState<string | null>(null);

  const isMissingGfGa = useMemo(() => {
    if (!activeComp || activeComp.standings.length === 0) return false;
    const allZeroGfGa = activeComp.standings.every(
      (r) => r.goalsFor === 0 && r.goalsAgainst === 0
    );
    const hasPlayedWithNonZeroGd = activeComp.standings.some(
      (r) => r.played > 0 && r.goalDiff !== 0
    );
    return allZeroGfGa && hasPlayedWithNonZeroGd;
  }, [activeComp]);

  const aliases = useMemo(
    () => [teamAlias, teamName, clubName].filter(Boolean),
    [teamAlias, teamName, clubName]
  );

  const parsedPreview = useMemo(() => {
    if (!rawPaste.trim()) {
      return { standings: [], fixtures: [], results: [] };
    }
    if (importKind === "ical") {
      return {
        standings: [],
        fixtures: parseIcalFixtures(rawPaste, aliases),
        results: [],
      };
    }
    if (importKind === "fixtures") {
      return {
        standings: [],
        fixtures: parseFixturesText(rawPaste, aliases),
        results: parseDivisionResultsText(rawPaste, aliases),
      };
    }
    if (importKind === "results") {
      const res = parseDivisionResultsText(rawPaste, aliases);
      const fx = parseFixturesText(rawPaste, aliases);
      return {
        standings: deriveTableFromResults
          ? computeStandingsFromResults(res, aliases)
          : [],
        fixtures: fx,
        results: res,
      };
    }
    // standings tab: parse standings first; if 0 standings rows, auto-detect iCal / fixtures / results
    const st = parseStandingsText(rawPaste, aliases);
    if (st.length > 0) {
      return {
        standings: st,
        fixtures: [],
        results: [],
      };
    }
    if (
      rawPaste.includes("BEGIN:VCALENDAR") ||
      rawPaste.includes("BEGIN:VEVENT")
    ) {
      return {
        standings: [],
        fixtures: parseIcalFixtures(rawPaste, aliases),
        results: [],
      };
    }
    return {
      standings: [],
      fixtures: parseFixturesText(rawPaste, aliases),
      results: parseDivisionResultsText(rawPaste, aliases),
    };
  }, [rawPaste, importKind, aliases, deriveTableFromResults]);

  if (!activeComp) {
    return null;
  }

  const handleSelectComp = (compId: string) => {
    setSelectedCompId(compId);
    const next = competitions.find((c) => c.id === compId);
    if (!next) return;
    setProvider(next.source.provider);
    setTeamAlias(
      next.source.teamAlias ?? next.externalTeamAlias ?? teamName
    );
    setToast(null);
  };

  const handleDeleteDivisionResult = (resultId: string) => {
    startTransition(async () => {
      const res = await deleteDivisionResultAction(
        teamId,
        teamSlug,
        activeComp.id,
        resultId
      );
      if (res.error) {
        setToast({ kind: "err", text: res.error });
      } else {
        setConfirmDeleteResultId(null);
        setToast({ kind: "ok", text: res.success ?? "Division result deleted." });
      }
    });
  };

  const handleCommitSmartImport = () => {
    startTransition(async () => {
      const res = await syncParsedLeagueBundleAction({
        teamId,
        teamSlug,
        competitionId: activeComp.id,
        provider: importKind === "ical" ? "ICAL_FEED" : provider,
        teamAlias: teamAlias || null,
        standings: parsedPreview.standings,
        fixtures: parsedPreview.fixtures,
        results: parsedPreview.results,
      });
      if (res.error) {
        setToast({ kind: "err", text: res.error });
      } else {
        setToast({ kind: "ok", text: res.success ?? "Synced!" });
        setRawPaste("");
      }
    });
  };

  const totalPreviewItems =
    parsedPreview.standings.length +
    parsedPreview.fixtures.length +
    parsedPreview.results.length;

  return (
    <div className="space-y-6">
      {/* Top Bar: Competition Picker & Auto-Sync Status */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#111114] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={activeComp.id}
            onChange={(e) => handleSelectComp(e.target.value)}
            className="rounded-md border border-white/[0.12] bg-[#050507] px-3.5 py-2 text-sm font-bold text-white"
          >
            {competitions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {activeComp.source.lastSyncedIso && (
            <span className="text-xs text-zinc-400">
              Last synced:{" "}
              <strong className="text-zinc-200">
                {new Date(activeComp.source.lastSyncedIso).toLocaleDateString(
                  "en-GB",
                  {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  }
                )}
              </strong>{" "}
              • {LEAGUE_PROVIDER_META[activeComp.source.provider].label}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {activeComp.source.autoSyncEnabled && (
            <span className="rounded border border-white/[0.1] bg-[#050507] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-300">
              Auto-Sync: Every {activeComp.source.syncIntervalHours}h
            </span>
          )}
          <span className="num text-[11px] font-medium uppercase tracking-wider text-zinc-400">
            {activeComp.standings.length}{" "}
            {activeComp.standings.length === 1 ? "team" : "teams"} ·{" "}
            {activeComp.divisionResults.length}{" "}
            {activeComp.divisionResults.length === 1 ? "result" : "results"}
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowSyncStudio(true)}
              className="press inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-1.5 text-xs font-bold text-black transition hover:bg-zinc-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync & Import
            </button>
          )}
        </div>
      </div>

      {/* Live League Standings Table */}
      <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111114]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-4 sm:px-5">
          <div>
            <h2 className="font-display text-lg font-bold uppercase tracking-tight text-white">
              {activeComp.name} — Live Division Standings
            </h2>
          </div>
          {activeComp.standings.length > 0 && (
            <button
              type="button"
              onClick={() => setShowFullTableMobile((prev) => !prev)}
              className="rounded-md border border-white/[0.12] bg-[#050507] px-2.5 py-1 text-[11px] font-bold text-zinc-200 transition hover:border-white/[0.24] sm:hidden"
            >
              {showFullTableMobile ? "Compact View" : "Full Table"}
            </button>
          )}
        </div>

        {activeComp.standings.length === 0 ? (
          <div className="p-8 text-center">
            <Globe className="mx-auto h-9 w-9 text-zinc-600" />
            <p className="mt-2 text-sm font-bold text-white">
              No league table synced for {activeComp.name} yet
            </p>
            <p className="mt-1 text-xs text-zinc-400">
              Use Sync &amp; Import above to upload a screenshot or paste your
              league table.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className={`num w-full text-left text-xs ${
                showFullTableMobile ? "min-w-[640px]" : "sm:min-w-[640px]"
              }`}
            >
              <thead className="border-b border-white/[0.08] bg-[#050507] text-[11px] uppercase tracking-wider text-zinc-400">
                <tr>
                  <th className="w-10 px-3 py-3 sm:w-12 sm:px-4">Pos</th>
                  <th className="px-2 py-3 sm:px-3">Team</th>
                  <th className="px-2 py-3 text-center sm:px-3">P</th>
                  <th
                    className={`px-2 py-3 text-center sm:px-3 ${
                      showFullTableMobile ? "" : "hidden sm:table-cell"
                    }`}
                  >
                    W
                  </th>
                  <th
                    className={`px-2 py-3 text-center sm:px-3 ${
                      showFullTableMobile ? "" : "hidden sm:table-cell"
                    }`}
                  >
                    D
                  </th>
                  <th
                    className={`px-2 py-3 text-center sm:px-3 ${
                      showFullTableMobile ? "" : "hidden sm:table-cell"
                    }`}
                  >
                    L
                  </th>
                  <th
                    className={`px-2 py-3 text-center sm:px-3 ${
                      showFullTableMobile ? "" : "hidden sm:table-cell"
                    }`}
                  >
                    GF
                  </th>
                  <th
                    className={`px-2 py-3 text-center sm:px-3 ${
                      showFullTableMobile ? "" : "hidden sm:table-cell"
                    }`}
                  >
                    GA
                  </th>
                  <th className="px-2 py-3 text-center sm:px-3">GD</th>
                  <th className="px-3 py-3 text-center sm:px-3">Pts</th>
                  <th
                    className={`px-4 py-3 text-right ${
                      showFullTableMobile ? "" : "hidden md:table-cell"
                    }`}
                  >
                    Form
                  </th>
                </tr>
              </thead>
              <tbody>
                {activeComp.standings.map((row) => (
                  <tr
                    key={row.teamName}
                    onClick={
                      row.isOurTeam
                        ? undefined
                        : () => setH2hOpponent(row.teamName)
                    }
                    className={`border-b border-white/[0.08] last:border-b-0 transition ${
                      row.isOurTeam
                        ? "bg-white/[0.04] font-bold text-white"
                        : "group cursor-pointer text-zinc-200 hover:bg-white/[0.04]"
                    }`}
                  >
                    <td
                      className={`px-3 py-2.5 font-black sm:px-4 ${
                        row.isOurTeam ? "border-l-2 border-l-white" : ""
                      }`}
                    >
                      {row.position}
                    </td>
                    <td className="px-2 py-2.5 sm:px-3">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="block min-w-0 truncate">
                          {row.teamName}
                        </span>
                        {!row.isOurTeam && (
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-600 transition group-hover:translate-x-0.5 group-hover:text-zinc-300" />
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center sm:px-3">
                      {row.played}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center text-zinc-200 sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.won}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center text-zinc-400 sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.drawn}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center text-zinc-400 sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.lost}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center sm:px-3 ${
                        isMissingGfGa ? "text-zinc-500" : ""
                      } ${showFullTableMobile ? "" : "hidden sm:table-cell"}`}
                    >
                      {isMissingGfGa ? "—" : row.goalsFor}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center sm:px-3 ${
                        isMissingGfGa ? "text-zinc-500" : ""
                      } ${showFullTableMobile ? "" : "hidden sm:table-cell"}`}
                    >
                      {isMissingGfGa ? "—" : row.goalsAgainst}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center font-semibold sm:px-3 ${
                        row.goalDiff > 0
                          ? "text-emerald-400"
                          : row.goalDiff < 0
                          ? "text-rose-400"
                          : "text-zinc-400"
                      }`}
                    >
                      {row.goalDiff > 0 ? `+${row.goalDiff}` : row.goalDiff}
                    </td>
                    <td className="px-3 py-2.5 text-center text-sm font-black text-white sm:px-3">
                      {row.points}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right ${
                        showFullTableMobile ? "" : "hidden md:table-cell"
                      }`}
                    >
                      {row.form ? (
                        <div className="inline-flex items-center gap-0.5">
                          {row.form.split("").map((ch, idx) => (
                            <span
                              key={idx}
                              className={`flex h-3.5 w-3.5 items-center justify-center rounded-[2px] text-[8px] font-black leading-none ${
                                ch === "W"
                                  ? "bg-emerald-500 text-black"
                                  : ch === "D"
                                  ? "bg-zinc-600 text-white"
                                  : "bg-[#EF4444] text-white"
                              }`}
                            >
                              {ch}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-zinc-600">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Latest Division Results & Rival Scores */}
      {activeComp.divisionResults.length > 0 && (
        <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-zinc-400" />
            <h3 className="font-display text-lg font-bold uppercase tracking-tight text-white">
              Latest Division Results & Rival Scores
            </h3>
          </div>
          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {activeComp.divisionResults.map((res) => (
              <div
                key={res.id}
                className={`flex flex-col gap-2 rounded-lg border p-3 text-xs ${
                  res.involvesOurTeam
                    ? "border-white/25 bg-white/[0.04]"
                    : "border-white/[0.08] bg-[#050507]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 truncate text-right font-semibold text-zinc-200">
                    {res.homeTeam}
                  </div>
                  <div className="num shrink-0 rounded-sm border border-white/[0.08] bg-[#111114] px-2.5 py-1 text-xs font-black text-white">
                    {res.homeGoals} – {res.awayGoals}
                  </div>
                  <div className="min-w-0 flex-1 truncate font-semibold text-zinc-200">
                    {res.awayTeam}
                  </div>
                </div>
                {(res.dateLabel || canManage) && (
                  <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[11px] text-zinc-400">
                    <span>{res.dateLabel ?? ""}</span>
                    {canManage &&
                      (confirmDeleteResultId === res.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleDeleteDivisionResult(res.id)}
                            className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => setConfirmDeleteResultId(null)}
                            className="rounded-md border border-white/[0.12] bg-[#111114] px-2 py-0.5 text-[10px] font-semibold text-zinc-300 hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteResultId(res.id)}
                          className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/20"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete Result
                        </button>
                      ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* STREAMLINED LEAGUE & FIXTURE SYNC STUDIO MODAL (Managers Only) */}
      {canManage && showSyncStudio && (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="League & Fixture Sync Studio"
          onClick={() => setShowSyncStudio(false)}
        >
          <div
            className="flex max-h-[85dvh] w-full max-w-3xl flex-col overflow-hidden rounded-t-lg border border-white/[0.08] bg-[#111114] shadow-2xl sm:rounded-lg"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Sticky Header */}
            <div className="shrink-0 space-y-3 border-b border-white/[0.08] px-5 py-4 sm:px-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold uppercase tracking-tight text-white">
                  League &amp; Fixture Sync
                </h2>
                <button
                  type="button"
                  onClick={() => setShowSyncStudio(false)}
                  aria-label="Close sync studio"
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-white/[0.12] bg-[#050507] text-zinc-300 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="inline-flex w-full gap-1 rounded-lg border border-white/[0.08] bg-[#050507] p-1 sm:w-auto">
                {(
                  [
                    ["screenshot", "Upload Screenshot", Camera],
                    ["smart-import", "Smart Paste", Sparkles],
                  ] as const
                ).map(([tabKey, lbl, Icon]) => (
                  <button
                    key={tabKey}
                    type="button"
                    onClick={() => setStudioTab(tabKey)}
                    className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-bold transition sm:flex-initial ${
                      studioTab === tabKey
                        ? "bg-white text-black"
                        : "text-zinc-400 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6">
              {toast && (
                <div
                  className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-xs font-medium ${
                    toast.kind === "ok"
                      ? "border-white/[0.14] bg-white/[0.04] text-zinc-100"
                      : toast.kind === "warn"
                      ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                      : "border-rose-500/40 bg-rose-500/10 text-rose-200"
                  }`}
                >
                  {toast.kind === "ok" ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                  ) : (
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>{toast.text}</span>
                </div>
              )}

              {/* TAB 1 (DEFAULT): UPLOAD SCREENSHOT */}
              {studioTab === "screenshot" && (
                <div className="space-y-4">
                  <div className="rounded-lg border border-white/[0.08] bg-[#050507] p-5">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#111114] text-white">
                        <Camera className="h-5 w-5" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-display text-base font-bold uppercase tracking-tight text-white">
                          Scan a Screenshot
                        </h3>
                        <p className="text-xs text-zinc-400">
                          Upload or paste a screenshot of your league table,
                          upcoming fixtures, or recent results to extract and
                          review rows automatically before saving.
                        </p>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        What are you importing?
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-2">
                        {(
                          [
                            ["league_table", "League Table"],
                            ["fixtures", "Fixtures"],
                            ["results", "Results"],
                          ] as const
                        ).map(([modeKey, modeLabel]) => (
                          <button
                            key={modeKey}
                            type="button"
                            onClick={() => setScreenshotMode(modeKey)}
                            className={`rounded-lg border px-3 py-2.5 text-xs font-bold transition ${
                              screenshotMode === modeKey
                                ? "border-white bg-white text-black"
                                : "border-white/[0.08] bg-[#111114] text-zinc-400 hover:border-white/[0.18] hover:text-white"
                            }`}
                          >
                            {modeLabel}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: SMART PASTE & CSV */}
              {studioTab === "smart-import" && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1 rounded-lg border border-white/[0.08] bg-[#050507] p-1 text-xs">
                      {(
                        [
                          ["standings", "Standings Table"],
                          ["fixtures", "Upcoming Fixtures"],
                          ["results", "Division Results"],
                          ["ical", "iCal (.ics) Events"],
                        ] as const
                      ).map(([k, lbl]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => {
                            setImportKind(k);
                            setRawPaste("");
                          }}
                          className={`rounded-md px-3 py-1.5 font-bold transition ${
                            importKind === k
                              ? "bg-white text-black"
                              : "text-zinc-400 hover:text-white"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>

                    <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.24]">
                      <Upload className="h-3.5 w-3.5" />
                      Upload .csv / .ics
                      <input
                        type="file"
                        accept=".csv,.txt,.tsv,.ics"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const txt = await f.text();
                          const detected =
                            f.name.endsWith(".ics") ||
                            txt.includes("BEGIN:VCALENDAR")
                              ? "ical"
                              : detectSmartImportKind(txt, aliases);
                          if (detected) {
                            setImportKind(detected);
                          }
                          setRawPaste(txt);
                          e.target.value = "";
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {importKind === "results" && (
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-300">
                      <input
                        type="checkbox"
                        checked={deriveTableFromResults}
                        onChange={(e) =>
                          setDeriveTableFromResults(e.target.checked)
                        }
                        className="rounded border-white/20 bg-[#050507]"
                      />
                      Also auto-calculate League Standings Table from these
                      division results
                    </label>
                  )}

                  <textarea
                    rows={6}
                    value={rawPaste}
                    onChange={(e) => setRawPaste(e.target.value)}
                    placeholder="Paste standings, results, iCal, or a fixture CSV (Date, Time, Home Team, Away Team, Venue, Competition)..."
                    className="w-full rounded-lg border border-white/[0.12] bg-[#050507] p-3.5 font-mono text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-white/30 focus:outline-none"
                  />

                  {totalPreviewItems > 0 && (
                    <div className="space-y-3 rounded-lg border border-white/[0.14] bg-[#050507] p-4">
                      <div className="text-xs font-bold text-white">
                        Ready to sync:{" "}
                        {[
                          parsedPreview.standings.length > 0
                            ? `${parsedPreview.standings.length} standings ${
                                parsedPreview.standings.length === 1
                                  ? "row"
                                  : "rows"
                              }`
                            : "",
                          parsedPreview.fixtures.length > 0
                            ? `${parsedPreview.fixtures.length} upcoming ${
                                parsedPreview.fixtures.length === 1
                                  ? "fixture"
                                  : "fixtures"
                              }`
                            : "",
                          parsedPreview.results.length > 0
                            ? `${parsedPreview.results.length} division ${
                                parsedPreview.results.length === 1
                                  ? "result"
                                  : "results"
                              }`
                            : "",
                        ]
                          .filter(Boolean)
                          .join(" + ")}
                      </div>

                      {parsedPreview.fixtures.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-white/[0.08] bg-[#111114]">
                          <table className="w-full text-left text-[11px]">
                            <thead className="border-b border-white/[0.08] text-zinc-400">
                              <tr>
                                <th className="px-3 py-1.5">Kickoff</th>
                                <th className="px-3 py-1.5">Match</th>
                                <th className="px-3 py-1.5">H/A</th>
                                <th className="px-3 py-1.5">Venue</th>
                                <th className="px-3 py-1.5">Competition</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-white/[0.06] text-zinc-200">
                              {parsedPreview.fixtures.slice(0, 8).map((fx) => (
                                <tr key={fx.externalFixtureKey}>
                                  <td className="whitespace-nowrap px-3 py-1.5 text-zinc-300">
                                    {fx.kickoffDisplay}
                                  </td>
                                  <td className="px-3 py-1.5 font-semibold text-white">
                                    {fx.homeTeam && fx.awayTeam
                                      ? `${fx.homeTeam} vs ${fx.awayTeam}`
                                      : `vs ${fx.opponent}`}
                                  </td>
                                  <td className="px-3 py-1.5">
                                    <span className="rounded border border-white/[0.1] bg-white/[0.06] px-1.5 py-0.5 text-[10px] font-bold text-zinc-200">
                                      {fx.venueType}
                                    </span>
                                  </td>
                                  <td className="px-3 py-1.5 text-zinc-400">
                                    {fx.venueName ?? "—"}
                                  </td>
                                  <td className="px-3 py-1.5 text-zinc-300">
                                    {fx.competitionName ?? activeComp.name}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          {parsedPreview.fixtures.length > 8 && (
                            <div className="border-t border-white/[0.08] px-3 py-1.5 text-[11px] text-zinc-400">
                              + {parsedPreview.fixtures.length - 8} more
                              upcoming{" "}
                              {parsedPreview.fixtures.length - 8 === 1
                                ? "fixture"
                                : "fixtures"}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Sync Run Audit History (Collapsed by default) */}
              {activeComp.syncLogs.length > 0 && (
                <div className="border-t border-white/[0.08] pt-3.5">
                  <button
                    type="button"
                    onClick={() => setShowSyncHistory((prev) => !prev)}
                    className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-semibold uppercase tracking-widest text-zinc-400 transition hover:text-zinc-200"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <History className="h-3.5 w-3.5" />
                      Sync History ({activeComp.syncLogs.length})
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 transition-transform ${
                        showSyncHistory ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  {showSyncHistory && (
                    <div className="mt-2.5 divide-y divide-white/[0.06]">
                      {activeComp.syncLogs.map((log) => (
                        <div
                          key={log.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                                log.status === "SUCCESS"
                                  ? "border-white/[0.1] bg-white/[0.04] text-zinc-300"
                                  : log.status === "BOT_PROTECTED"
                                  ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                              }`}
                            >
                              {formatSyncTriggerBadge(log.triggerType)}
                            </span>
                            <span className="text-zinc-300">{log.message}</span>
                          </div>
                          <span className="num text-[11px] text-zinc-500">
                            {new Date(log.createdIso).toLocaleTimeString(
                              "en-GB",
                              {
                                hour: "2-digit",
                                minute: "2-digit",
                              }
                            )}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Pinned Footer */}
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/[0.08] bg-[#111114] px-5 py-3.5 sm:px-6">
              <button
                type="button"
                onClick={() => setShowSyncStudio(false)}
                className="rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.24] hover:text-white"
              >
                Close
              </button>
              {studioTab === "screenshot" ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowSyncStudio(false);
                    setShowScreenshotModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200"
                >
                  <Camera className="h-3.5 w-3.5" />
                  Upload Screenshot
                </button>
              ) : (
                <button
                  type="button"
                  disabled={isPending || totalPreviewItems === 0}
                  onClick={handleCommitSmartImport}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:bg-white/15 disabled:text-zinc-500"
                >
                  <CalendarPlus className="h-3.5 w-3.5" />
                  {isPending ? "Saving..." : "Save Sync"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {canManage && (
        <ScreenshotImportModal
          open={showScreenshotModal}
          onClose={() => setShowScreenshotModal(false)}
          teamId={teamId}
          teamSlug={teamSlug}
          teamName={teamName}
          clubName={clubName}
          teamAlias={teamAlias}
          competitions={competitions.map((c) => ({ id: c.id, name: c.name }))}
          defaultCompetitionId={activeComp.id}
          initialMode={
            studioTab === "screenshot"
              ? screenshotMode
              : importKind === "fixtures"
              ? "fixtures"
              : importKind === "results"
              ? "results"
              : "league_table"
          }
          onSaved={(msg) => setToast({ kind: "ok", text: msg })}
          onSwitchToSmartPaste={(mode) => {
            setShowScreenshotModal(false);
            setStudioTab("smart-import");
            setImportKind(
              mode === "fixtures"
                ? "fixtures"
                : mode === "results"
                ? "results"
                : "standings"
            );
            setShowSyncStudio(true);
          }}
        />
      )}

      <OpponentH2HModal
        open={Boolean(h2hOpponent)}
        onClose={() => setH2hOpponent(null)}
        teamId={teamId}
        teamSlug={teamSlug}
        opponentName={h2hOpponent ?? ""}
      />
    </div>
  );
}
