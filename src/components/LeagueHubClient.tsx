"use client";

import React, { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Globe,
  Upload,
  RefreshCw,
  CheckCircle2,
  CalendarPlus,
  Sparkles,
  AlertCircle,
  Bookmark,
  Webhook,
  Copy,
  Check,
  KeyRound,
  History,
  Play,
  Trophy,
  Trash2,
  Camera,
  X,
} from "lucide-react";
import { ScreenshotImportModal } from "@/components/ScreenshotImportModal";
import {
  LEAGUE_PROVIDER_META,
  SAMPLE_FA_TABLE_TEXT,
  SAMPLE_FIXTURES_TEXT,
  SAMPLE_ICAL_TEXT,
  SAMPLE_RESULTS_TEXT,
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
  rotateLeagueSyncApiKeyAction,
  runAutomatedPullNowAction,
  saveLeagueSourceConfigAction,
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

type StudioTab = "auto-feeds" | "bookmarklet" | "partner-api" | "smart-import";
type ImportKind = "standings" | "fixtures" | "results" | "ical";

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
  const router = useRouter();
  const initialComp = competitions[0] ?? null;
  const [selectedCompId, setSelectedCompId] = useState<string>(
    initialComp?.id ?? ""
  );
  const activeComp =
    competitions.find((c) => c.id === selectedCompId) ?? initialComp;

  const [studioTab, setStudioTab] = useState<StudioTab>("auto-feeds");
  const [provider, setProvider] = useState<LeagueSourceProvider>(
    activeComp?.source.provider ?? "FA_FULL_TIME"
  );
  const [sourceUrl, setSourceUrl] = useState<string>(
    activeComp?.source.sourceUrl ?? ""
  );
  const [icalFeedUrl, setIcalFeedUrl] = useState<string>(
    activeComp?.source.icalFeedUrl ?? ""
  );
  const [teamAlias, setTeamAlias] = useState<string>(
    activeComp?.source.teamAlias ??
      activeComp?.externalTeamAlias ??
      teamName
  );
  const [faSnippetCode, setFaSnippetCode] = useState<string>(
    activeComp?.source.faSnippetCode ?? ""
  );
  const [autoSyncEnabled, setAutoSyncEnabled] = useState<boolean>(
    activeComp?.source.autoSyncEnabled ?? true
  );
  const [syncIntervalHours, setSyncIntervalHours] = useState<number>(
    activeComp?.source.syncIntervalHours ?? 6
  );
  const [syncApiKey, setSyncApiKey] = useState<string>(
    activeComp?.source.syncApiKey ?? ""
  );

  const [importKind, setImportKind] = useState<ImportKind>("standings");
  const [rawPaste, setRawPaste] = useState<string>("");
  const [deriveTableFromResults, setDeriveTableFromResults] =
    useState<boolean>(false);
  const [origin, setOrigin] = useState<string>(
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "") ||
      "http://localhost:3000"
  );
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    kind: "ok" | "warn" | "err";
    text: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();
  const [isTestingApi, setIsTestingApi] = useState(false);
  const [confirmDeleteResultId, setConfirmDeleteResultId] = useState<string | null>(null);
  const [showScreenshotModal, setShowScreenshotModal] = useState(false);
  const [showSyncStudio, setShowSyncStudio] = useState(false);
  const [showFullTableMobile, setShowFullTableMobile] = useState(false);

  const bookmarkletAnchorRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  // Build personalized 1-click Bookmarklet javascript: URI and set via DOM ref
  // (React blocks javascript: hrefs in JSX directly for XSS safety, so setting via ref is clean & standard).
  // Includes full Content-Security-Policy (CSP) fallback: if a league site blocks cross-origin fetch(),
  // it automatically extracts & copies all table rows as TSV and prompts the manager to paste into Smart Paste.
  const ingestEndpoint = `${origin}/api/league-sync/ingest`;
  const bookmarkletCode = useMemo(() => {
    const endpointLiteral = JSON.stringify(ingestEndpoint);
    const apiKeyLiteral = JSON.stringify(syncApiKey);
    const script = [
      "(function(){",
      "var tableEls=Array.from(document.querySelectorAll('table'));",
      "if(!tableEls.length){alert('No HTML tables found on this page.');return;}",
      "var tablesHtml=tableEls.map(function(t){return t.outerHTML;}).join('\\n');",
      "function fallbackToSmartPaste(reason){",
      "var tsv=Array.from(document.querySelectorAll('table tr')).map(function(tr){return Array.from(tr.querySelectorAll('th,td')).map(function(c){return (c.innerText||'').replace(/\\s+/g,' ').trim();}).filter(Boolean).join('\\t');}).filter(Boolean).join('\\n');",
      "var copied=false;",
      "try{var ta=document.createElement('textarea');ta.value=tsv;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();copied=document.execCommand('copy');document.body.removeChild(ta);}catch(_e){}",
      "if(!copied&&navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(tsv).catch(function(){});copied=true;}",
      "alert('This league site\\'s Content-Security-Policy (CSP) blocked direct cross-origin push to Touchline ('+reason+').\\n\\n'+(copied?'We automatically copied all table rows to your clipboard! ':'Please select and copy (Ctrl+C / Cmd+C) the table on this page, then ')+'Open Touchline -> League -> \"4. Smart Paste & CSV\" and paste (Ctrl+V / Cmd+V) to sync immediately.');",
      "}",
      "try{",
      `fetch(${endpointLiteral},{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({apiKey:${apiKeyLiteral},pageUrl:location.href,rawHtml:tablesHtml})})`,
      ".then(function(r){if(!r.ok&&r.status!==422&&r.status!==401&&r.status!==403){throw new Error('HTTP '+r.status);}return r.json();})",
      ".then(function(d){alert(d.ok?'Touchline Synced! '+d.summaryMessage:'Touchline Sync Error: '+(d.error||'Unknown'));})",
      ".catch(function(e){fallbackToSmartPaste(e&&e.message?e.message:'CSP / Network Block');});",
      "}catch(e){fallbackToSmartPaste(e&&e.message?e.message:'CSP Block');}",
      "})();",
    ].join("");
    return `javascript:${encodeURIComponent(script)}`;
  }, [ingestEndpoint, syncApiKey]);

  useEffect(() => {
    if (bookmarkletAnchorRef.current) {
      bookmarkletAnchorRef.current.setAttribute("href", bookmarkletCode);
    }
  }, [bookmarkletCode, studioTab]);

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

  const copyToClipboard = async (val: string, tag: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedToken(tag);
      setTimeout(() => setCopiedToken(null), 2000);
    } catch {
      // clipboard fallback
    }
  };

  const handleSelectComp = (compId: string) => {
    setSelectedCompId(compId);
    const next = competitions.find((c) => c.id === compId);
    if (!next) return;
    setProvider(next.source.provider);
    setSourceUrl(next.source.sourceUrl ?? "");
    setIcalFeedUrl(next.source.icalFeedUrl ?? "");
    setTeamAlias(
      next.source.teamAlias ?? next.externalTeamAlias ?? teamName
    );
    setFaSnippetCode(next.source.faSnippetCode ?? "");
    setAutoSyncEnabled(next.source.autoSyncEnabled);
    setSyncIntervalHours(next.source.syncIntervalHours);
    setSyncApiKey(next.source.syncApiKey);
    setToast(null);
  };

  const handleSaveConfig = () => {
    startTransition(async () => {
      const res = await saveLeagueSourceConfigAction({
        teamId,
        teamSlug,
        competitionId: activeComp.id,
        provider,
        sourceUrl: sourceUrl || null,
        icalFeedUrl: icalFeedUrl || null,
        divisionCode: null,
        teamAlias: teamAlias || null,
        faSnippetCode: faSnippetCode || null,
        autoSyncEnabled,
        syncIntervalHours,
      });
      setToast(
        res.error
          ? { kind: "err", text: res.error }
          : { kind: "ok", text: res.success ?? "Saved!" }
      );
    });
  };

  const handlePullNow = () => {
    startTransition(async () => {
      const res = await runAutomatedPullNowAction({
        teamId,
        teamSlug,
        competitionId: activeComp.id,
        provider,
        sourceUrl: sourceUrl || null,
        icalFeedUrl: icalFeedUrl || null,
        teamAlias: teamAlias || null,
      });
      setToast({
        kind: res.ok ? "ok" : res.botProtected ? "warn" : "err",
        text: res.message,
      });
    });
  };

  const handleRotateKey = () => {
    startTransition(async () => {
      const res = await rotateLeagueSyncApiKeyAction(
        teamId,
        teamSlug,
        activeComp.id
      );
      if (res.syncApiKey) {
        setSyncApiKey(res.syncApiKey);
      }
      setToast(
        res.error
          ? { kind: "err", text: res.error }
          : { kind: "ok", text: res.success ?? "Rotated API key!" }
      );
    });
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

  // Live E2E test of the /api/league-sync/ingest endpoint (Bookmarklet HTML mode or Partner JSON mode)
  const handleSimulateIngestEndpoint = async (
    mode: "bookmarklet" | "partner"
  ) => {
    setIsTestingApi(true);
    try {
      const payload =
        mode === "bookmarklet"
          ? {
              apiKey: syncApiKey,
              pageUrl: "https://fulltime.thefa.com/simulated-division",
              rawHtml: `<table>
                <tr><th>Pos</th><th>Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th><th>Form</th></tr>
                <tr><td>1</td><td>${teamAlias || teamName}</td><td>9</td><td>7</td><td>1</td><td>1</td><td>27</td><td>9</td><td>+18</td><td>22</td><td>WWWDW</td></tr>
                <tr><td>2</td><td>Red Lion Athletic</td><td>9</td><td>5</td><td>2</td><td>2</td><td>19</td><td>13</td><td>+6</td><td>17</td><td>LWWWD</td></tr>
                <tr><td>3</td><td>Crown &amp; Anchor FC</td><td>9</td><td>5</td><td>2</td><td>2</td><td>20</td><td>14</td><td>+6</td><td>17</td><td>DWWWL</td></tr>
                <tr><td>4</td><td>Parkside United</td><td>9</td><td>4</td><td>3</td><td>2</td><td>18</td><td>15</td><td>+3</td><td>15</td><td>DDWLW</td></tr>
              </table>
              <table>
                <tr><td>13/12/2026</td><td>${teamAlias || teamName}</td><td>3 - 0</td><td>Red Lion Athletic</td></tr>
                <tr><td>13/12/2026</td><td>Crown &amp; Anchor FC</td><td>2 - 2</td><td>Parkside United</td></tr>
              </table>`,
            }
          : {
              standings: [
                {
                  pos: 1,
                  team: teamAlias || teamName,
                  p: 10,
                  w: 8,
                  d: 1,
                  l: 1,
                  gf: 31,
                  ga: 10,
                  gd: 21,
                  pts: 25,
                  form: "WWWWd",
                },
                {
                  pos: 2,
                  team: "Crown & Anchor FC",
                  p: 10,
                  w: 6,
                  d: 2,
                  l: 2,
                  gf: 23,
                  ga: 15,
                  gd: 8,
                  pts: 20,
                  form: "WDWWL",
                },
                {
                  pos: 3,
                  team: "Red Lion Athletic",
                  p: 10,
                  w: 5,
                  d: 2,
                  l: 3,
                  gf: 20,
                  ga: 16,
                  gd: 4,
                  pts: 17,
                  form: "LLWWW",
                },
              ],
              fixtures: [
                {
                  kickoffIso: "2027-01-24T10:30:00.000Z",
                  opponent: "St Jude Wanderers",
                  venueType: "HOME",
                  venueName: "Pitch 1 (Partner Feed)",
                },
              ],
              results: [
                {
                  dateLabel: "20 Dec",
                  homeTeam: teamAlias || teamName,
                  awayTeam: "Crown & Anchor FC",
                  homeGoals: 4,
                  awayGoals: 1,
                },
                {
                  dateLabel: "20 Dec",
                  homeTeam: "Red Lion Athletic",
                  awayTeam: "Parkside United",
                  homeGoals: 1,
                  awayGoals: 2,
                },
              ],
            };

      const res = await fetch("/api/league-sync/ingest", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${syncApiKey}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setToast({
          kind: "err",
          text: data.error ?? "Ingest endpoint returned an error.",
        });
      } else {
        setToast({
          kind: "ok",
          text: data.summaryMessage ?? "Live ingest succeeded!",
        });
        router.refresh();
      }
    } catch (err) {
      setToast({
        kind: "err",
        text: err instanceof Error ? err.message : "Ingest request failed.",
      });
    } finally {
      setIsTestingApi(false);
    }
  };

  const sampleCurlSnippet = `curl -X POST "${ingestEndpoint}" \\
  -H "Authorization: Bearer ${syncApiKey}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "standings": [{"pos":1,"team":"${teamAlias || teamName}","p":10,"w":8,"d":1,"l":1,"gf":31,"ga":10,"pts":25}],
    "fixtures": [{"kickoffIso":"2027-01-24T10:30:00Z","opponent":"St Jude Wanderers","venueType":"HOME"}],
    "results": [{"dateLabel":"20 Dec","homeTeam":"${teamAlias || teamName}","awayTeam":"Crown & Anchor FC","homeGoals":4,"awayGoals":1}]
  }'`;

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
            className="rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm font-bold text-white"
          >
            {competitions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          {activeComp.source.lastSyncedIso && (
            <span className="text-xs text-slate-400">
              Last synced:{" "}
              <strong className="text-slate-200">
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

        <div className="flex flex-wrap items-center gap-2">
          {activeComp.source.autoSyncEnabled && (
            <span className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
              Auto-Sync: Every {activeComp.source.syncIntervalHours}h
            </span>
          )}
          <span className="rounded-lg bg-team-accent/15 px-3 py-1 text-xs font-bold text-team-text">
            {activeComp.standings.length} teams •{" "}
            {activeComp.divisionResults.length} results
          </span>
          {canManage && (
            <button
              type="button"
              onClick={() => setShowSyncStudio(true)}
              className="press inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-3.5 py-1.5 text-xs font-bold text-team-ink shadow transition hover:opacity-90"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Sync & Import
            </button>
          )}
        </div>
      </div>

      {/* Live League Standings Table */}
      <div className="overflow-hidden rounded-lg border border-white/[0.08] bg-[#111114]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-4 py-4 sm:px-5">
          <div>
            <h2 className="text-base font-extrabold text-white">
              {activeComp.name} — Live Division Standings
            </h2>
            <p className="text-xs text-slate-400">
              Powered by automated URL/iCal sync, 1-click Browser Bookmarklet,
              Partner Webhook API, or Smart Paste
            </p>
          </div>
          {activeComp.standings.length > 0 && (
            <button
              type="button"
              onClick={() => setShowFullTableMobile((prev) => !prev)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-200 transition hover:bg-slate-700 sm:hidden"
            >
              {showFullTableMobile ? "Compact View" : "Full Table"}
            </button>
          )}
        </div>

        {activeComp.standings.length === 0 ? (
          <div className="p-8 text-center">
            <Globe className="mx-auto h-9 w-9 text-slate-600" />
            <p className="mt-2 text-sm font-bold text-white">
              No league table synced for {activeComp.name} yet
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Use any of the 4 sync tools below to connect FA Full-Time,
              Powerleague, or Goals.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table
              className={`w-full text-left text-xs ${
                showFullTableMobile ? "min-w-[640px]" : "sm:min-w-[640px]"
              }`}
            >
              <thead className="border-b border-slate-800 bg-slate-950/70 text-[11px] uppercase tracking-wider text-slate-400">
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
              <tbody className="divide-y divide-slate-800/75">
                {activeComp.standings.map((row) => (
                  <tr
                    key={row.teamName}
                    className={
                      row.isOurTeam
                        ? "bg-team-accent/20 font-bold text-white"
                        : "text-slate-200 hover:bg-slate-800/35"
                    }
                  >
                    <td className="px-3 py-2.5 font-black sm:px-4">
                      {row.position}
                    </td>
                    <td className="px-2 py-2.5 sm:px-3">
                      <div className="flex items-center gap-1.5 sm:gap-2">
                        <span className="min-w-0 truncate">{row.teamName}</span>
                        {row.isOurTeam && (
                          <span className="shrink-0 rounded bg-team-accent px-1.5 py-0.5 text-[10px] font-black text-team-ink">
                            US
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-2 py-2.5 text-center sm:px-3">
                      {row.played}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center text-emerald-400 sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.won}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center text-amber-300 sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.drawn}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center text-rose-400 sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.lost}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.goalsFor}
                    </td>
                    <td
                      className={`px-2 py-2.5 text-center sm:px-3 ${
                        showFullTableMobile ? "" : "hidden sm:table-cell"
                      }`}
                    >
                      {row.goalsAgainst}
                    </td>
                    <td className="px-2 py-2.5 text-center font-semibold sm:px-3">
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
                        <div className="inline-flex items-center gap-1">
                          {row.form.split("").map((ch, idx) => (
                            <span
                              key={idx}
                              className={`flex h-4 w-4 items-center justify-center rounded text-[9px] font-black ${
                                ch === "W"
                                  ? "bg-emerald-500 text-slate-950"
                                  : ch === "D"
                                  ? "bg-amber-400 text-slate-950"
                                  : "bg-rose-500 text-white"
                              }`}
                            >
                              {ch}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-600">—</span>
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
            <Trophy className="h-4 w-4 text-team-text" />
            <h3 className="text-base font-extrabold text-white">
              Latest Division Results & Rival Scores
            </h3>
          </div>
          <div className="mt-3.5 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {activeComp.divisionResults.map((res) => (
              <div
                key={res.id}
                className={`flex flex-col gap-2 rounded-xl border p-3 text-xs ${
                  res.involvesOurTeam
                    ? "border-team-accent/45 bg-team-accent/10"
                    : "border-slate-800 bg-slate-950/75"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1 text-right font-semibold text-slate-200 truncate">
                    {res.homeTeam}
                  </div>
                  <div className="shrink-0 rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-black text-white ring-1 ring-slate-800">
                    {res.homeGoals} – {res.awayGoals}
                  </div>
                  <div className="min-w-0 flex-1 font-semibold text-slate-200 truncate">
                    {res.awayTeam}
                  </div>
                </div>
                {(res.dateLabel || canManage) && (
                  <div className="flex items-center justify-between gap-2 border-t border-slate-800/70 pt-2 text-[11px] text-slate-400">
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
                            className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-300 hover:bg-slate-700"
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

      {/* 4-MODE AUTOMATED SYNC STUDIO MODAL (Managers Only) */}
      {canManage && showSyncStudio && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-4"
          onClick={() => setShowSyncStudio(false)}
        >
          <div
            className="relative max-h-[90vh] w-full max-w-4xl space-y-5 overflow-y-auto rounded-lg border border-white/[0.08] bg-[#111114] p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setShowSyncStudio(false)}
              aria-label="Close sync studio"
              className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-slate-700 bg-slate-950 text-slate-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex flex-col justify-between gap-3 pr-8 lg:flex-row lg:items-center">
              <div>
                <h2 className="text-lg font-extrabold text-white">
                  Automated League & Fixture Sync Studio
                </h2>
                <p className="text-xs text-slate-400">
                  Connect automated iCal/HTML feeds, push live tables in 1 click
                  from your browser, or connect official venue partners via REST
                  webhook.
                </p>
              </div>

            <div className="flex flex-wrap gap-1.5 rounded-xl border border-slate-800 bg-slate-950 p-1">
              {(
                [
                  ["auto-feeds", "1. Auto URL & iCal", RefreshCw],
                  ["bookmarklet", "2. 1-Click Bookmarklet", Bookmark],
                  ["partner-api", "3. Partner Webhook API", Webhook],
                  ["smart-import", "4. Smart Paste & CSV", Sparkles],
                ] as const
              ).map(([tabKey, lbl, Icon]) => (
                <button
                  key={tabKey}
                  type="button"
                  onClick={() => setStudioTab(tabKey)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                    studioTab === tabKey
                      ? "bg-team-accent text-team-ink"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {lbl}
                </button>
              ))}
              <button
                type="button"
                onClick={() => setShowScreenshotModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-team-accent/40 bg-team-accent/15 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-team-accent/25"
              >
                <Camera className="h-3.5 w-3.5 text-team-text" />
                Upload Screenshot
              </button>
            </div>
          </div>

          {toast && (
            <div
              className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-xs font-medium ${
                toast.kind === "ok"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200"
                  : toast.kind === "warn"
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-200"
              }`}
            >
              {toast.kind === "ok" ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              )}
              <span>{toast.text}</span>
            </div>
          )}

          {/* STUDIO TAB 1: AUTOMATED URL & ICAL (.ICS) FEEDS */}
          {studioTab === "auto-feeds" && (
            <div className="space-y-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {(
                  [
                    "FA_FULL_TIME",
                    "POWERLEAGUE",
                    "GOALS",
                    "ICAL_FEED",
                  ] as const
                ).map((key) => {
                  const meta = LEAGUE_PROVIDER_META[key];
                  const active = provider === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setProvider(key)}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-team-accent bg-team-accent/15 ring-1 ring-team-accent"
                          : "border-slate-800 bg-slate-950/70 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          {meta.label}
                        </span>
                        <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-team-text">
                          {meta.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-slate-400">
                        {meta.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-300">
                    Your Team Name on League Site (Alias Match)
                  </label>
                  <input
                    type="text"
                    value={teamAlias}
                    onChange={(e) => setTeamAlias(e.target.value)}
                    placeholder="e.g. Oakwood Rovers First"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300">
                    iCal (.ics / webcal://) Fixture Auto-Sync URL
                  </label>
                  <input
                    type="text"
                    value={icalFeedUrl}
                    onChange={(e) => setIcalFeedUrl(e.target.value)}
                    placeholder="webcal://powerleague.spawtz.com/.../fixtures.ics"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300">
                    Public Division Table / Results Webpage URL
                  </label>
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder={LEAGUE_PROVIDER_META[provider].placeholderUrl}
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300">
                    FA Full-Time Official Snippet (lrcode — Optional)
                  </label>
                  <input
                    type="text"
                    value={faSnippetCode}
                    onChange={(e) => setFaSnippetCode(e.target.value)}
                    placeholder="Optional FA Media > Code Snippets lrcode"
                    className="mt-1.5 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5">
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <label className="inline-flex items-center gap-2 font-semibold text-white">
                    <input
                      type="checkbox"
                      checked={autoSyncEnabled}
                      onChange={(e) => setAutoSyncEnabled(e.target.checked)}
                      className="rounded border-slate-600 bg-slate-900"
                    />
                    Auto-refresh stale feeds on page load & Cron
                  </label>

                  <div className="flex items-center gap-1.5 text-slate-400">
                    <span>Every</span>
                    <select
                      value={syncIntervalHours}
                      onChange={(e) =>
                        setSyncIntervalHours(Number(e.target.value))
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-xs font-bold text-white"
                    >
                      <option value={1}>1 hour</option>
                      <option value={3}>3 hours</option>
                      <option value={6}>6 hours</option>
                      <option value={12}>12 hours</option>
                      <option value={24}>24 hours</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleSaveConfig}
                    className="rounded-xl border border-slate-700 bg-slate-800 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
                  >
                    Save Auto-Sync Config
                  </button>

                  <button
                    type="button"
                    disabled={
                      isPending || (!sourceUrl.trim() && !icalFeedUrl.trim())
                    }
                    onClick={handlePullNow}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow disabled:opacity-50"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Pull Feeds Now
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* STUDIO TAB 2: 1-CLICK BROWSER BOOKMARKLET BRIDGE */}
          {studioTab === "bookmarklet" && (
            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/75 p-5">
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
                <div className="space-y-1">
                  <div className="text-xs font-bold uppercase tracking-wider text-team-text">
                    Works on FA Full-Time, Goals & Powerleague (Spawtz)
                  </div>
                  <h3 className="text-base font-extrabold text-white">
                    1-Click &ldquo;⚽ Push to Touchline&rdquo; Browser
                    Bookmarklet
                  </h3>
                  <p className="max-w-xl text-xs text-slate-400">
                    Because FA Full-Time and Goals block headless bot scrapers
                    and render tables in your browser session, drag this button
                    to your Bookmarks Bar. Whenever you have your league page
                    open, click it once — it extracts all standings, fixtures &
                    rival results from your open tab and syncs them directly to
                    Touchline!
                  </p>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
                  <a
                    ref={bookmarkletAnchorRef}
                    href="#bookmarklet"
                    onClick={(e) => e.preventDefault()}
                    title="Drag me to your browser Bookmarks Bar!"
                    className="inline-flex cursor-grab items-center gap-2 rounded-xl bg-team-accent px-5 py-3 text-xs font-black text-team-ink shadow-lg ring-2 ring-white/20"
                  >
                    <Bookmark className="h-4 w-4" />
                    ⚽ Push to Touchline
                  </a>
                  <span className="text-[11px] text-slate-400">
                    ↑ Drag this button onto your browser Bookmarks Bar
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
                <button
                  type="button"
                  onClick={() => copyToClipboard(bookmarkletCode, "bm")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  {copiedToken === "bm" ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      Copied Bookmarklet URL!
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      Copy Bookmarklet Code
                    </>
                  )}
                </button>

                <button
                  type="button"
                  disabled={isTestingApi}
                  onClick={() => handleSimulateIngestEndpoint("bookmarklet")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2 text-xs font-bold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {isTestingApi
                    ? "Pushing HTML..."
                    : "Test Live Bookmarklet Push Now"}
                </button>
              </div>
            </div>
          )}

          {/* STUDIO TAB 3: PARTNER WEBHOOK REST API */}
          {studioTab === "partner-api" && (
            <div className="space-y-4 rounded-xl border border-slate-800 bg-slate-950/75 p-5">
              <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-sky-400">
                    B2B Venue & League Partnership Ready
                  </div>
                  <h3 className="text-base font-extrabold text-white">
                    Authenticated JSON Ingest Webhook (/api/league-sync/ingest)
                  </h3>
                  <p className="text-xs text-slate-400">
                    Share this endpoint and dedicated API key with Goals,
                    Powerleague / Spawtz venues, or league secretaries to push
                    real-time standings, fixtures, and scores automatically.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isTestingApi}
                  onClick={() => handleSimulateIngestEndpoint("partner")}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-sky-500 disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5" />
                  {isTestingApi
                    ? "Sending Webhook..."
                    : "Send Test Partner Webhook"}
                </button>
              </div>

              <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                <div className="flex flex-1 items-center gap-2 rounded-xl border border-white/[0.08] bg-[#111114] px-3.5 py-2">
                  <KeyRound className="h-4 w-4 shrink-0 text-amber-400" />
                  <span className="text-xs text-slate-400">Sync API Key:</span>
                  <code className="truncate font-mono text-xs font-bold text-emerald-300">
                    {syncApiKey}
                  </code>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => copyToClipboard(syncApiKey, "key")}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700"
                  >
                    {copiedToken === "key" ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Key
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isPending}
                    onClick={handleRotateKey}
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                  >
                    Rotate Key
                  </button>
                </div>
              </div>

              <pre className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#111114] p-3.5 font-mono text-[11px] leading-relaxed text-slate-300">
                {sampleCurlSnippet}
              </pre>
            </div>
          )}

          {/* STUDIO TAB 4: UNIVERSAL SMART PASTE, ICAL & FA CSV IMPORTER */}
          {studioTab === "smart-import" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs">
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
                      className={`rounded-lg px-3 py-1.5 font-bold transition ${
                        importKind === k
                          ? "bg-team-accent text-team-ink"
                          : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowScreenshotModal(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-team-accent/40 bg-team-accent/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-team-accent/25"
                  >
                    <Camera className="h-3.5 w-3.5 text-team-text" />
                    Upload Screenshot
                  </button>

                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700">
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

                  <button
                    type="button"
                    onClick={() => {
                      setRawPaste(
                        importKind === "standings"
                          ? SAMPLE_FA_TABLE_TEXT
                          : importKind === "fixtures"
                          ? SAMPLE_FIXTURES_TEXT
                          : importKind === "results"
                          ? SAMPLE_RESULTS_TEXT
                          : SAMPLE_ICAL_TEXT
                      );
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-team-accent/40 bg-team-accent/15 px-3 py-1.5 text-xs font-bold text-white hover:bg-team-accent/25"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-team-text" />
                    Load Sample
                  </button>
                </div>
              </div>

              {importKind === "results" && (
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-300">
                  <input
                    type="checkbox"
                    checked={deriveTableFromResults}
                    onChange={(e) =>
                      setDeriveTableFromResults(e.target.checked)
                    }
                    className="rounded border-slate-600 bg-slate-900"
                  />
                  Also auto-calculate League Standings Table from these division
                  results
                </label>
              )}

              <textarea
                rows={6}
                value={rawPaste}
                onChange={(e) => setRawPaste(e.target.value)}
                placeholder="Paste standings, results, iCal, or a fixture CSV (Date, Time, Home Team, Away Team, Venue, Competition)..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3.5 font-mono text-xs text-slate-200 placeholder:text-slate-500 focus:border-team-accent focus:outline-none"
              />

              {totalPreviewItems > 0 && (
                <div className="space-y-3 rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs font-bold text-emerald-300">
                      Ready to sync:{" "}
                      {[
                        parsedPreview.standings.length > 0
                          ? `${parsedPreview.standings.length} standings rows`
                          : "",
                        parsedPreview.fixtures.length > 0
                          ? `${parsedPreview.fixtures.length} upcoming fixtures`
                          : "",
                        parsedPreview.results.length > 0
                          ? `${parsedPreview.results.length} division results`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" + ")}
                    </div>

                    <button
                      type="button"
                      disabled={isPending}
                      onClick={handleCommitSmartImport}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow"
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      {isPending ? "Syncing..." : "Commit Sync to Database"}
                    </button>
                  </div>

                  {parsedPreview.fixtures.length > 0 && (
                    <div className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950/80">
                      <table className="w-full text-left text-[11px]">
                        <thead className="border-b border-slate-800 text-slate-400">
                          <tr>
                            <th className="px-3 py-1.5">Kickoff</th>
                            <th className="px-3 py-1.5">Match</th>
                            <th className="px-3 py-1.5">H/A</th>
                            <th className="px-3 py-1.5">Venue</th>
                            <th className="px-3 py-1.5">Competition</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/70 text-slate-200">
                          {parsedPreview.fixtures.slice(0, 8).map((fx) => (
                            <tr key={fx.externalFixtureKey}>
                              <td className="whitespace-nowrap px-3 py-1.5 text-slate-300">
                                {fx.kickoffDisplay}
                              </td>
                              <td className="px-3 py-1.5 font-semibold text-white">
                                {fx.homeTeam && fx.awayTeam
                                  ? `${fx.homeTeam} vs ${fx.awayTeam}`
                                  : `vs ${fx.opponent}`}
                              </td>
                              <td className="px-3 py-1.5">
                                <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-bold">
                                  {fx.venueType}
                                </span>
                              </td>
                              <td className="px-3 py-1.5 text-slate-400">
                                {fx.venueName ?? "—"}
                              </td>
                              <td className="px-3 py-1.5 text-slate-300">
                                {fx.competitionName ?? activeComp.name}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {parsedPreview.fixtures.length > 8 && (
                        <div className="border-t border-slate-800 px-3 py-1.5 text-[11px] text-slate-400">
                          + {parsedPreview.fixtures.length - 8} more upcoming fixtures
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Sync Run Audit History */}
          {activeComp.syncLogs.length > 0 && (
            <div className="border-t border-slate-800 pt-4">
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                <History className="h-3.5 w-3.5" />
                Recent Automated & Manual Sync Log
              </div>
              <div className="mt-2.5 divide-y divide-slate-800/75">
                {activeComp.syncLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                          log.status === "SUCCESS"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : log.status === "BOT_PROTECTED"
                            ? "bg-amber-500/15 text-amber-300"
                            : "bg-rose-500/15 text-rose-300"
                        }`}
                      >
                        {log.triggerType}
                      </span>
                      <span className="text-slate-200">{log.message}</span>
                    </div>
                    <span className="text-[11px] text-slate-500">
                      {new Date(log.createdIso).toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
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
            studioTab === "smart-import" && importKind === "fixtures"
              ? "fixtures"
              : studioTab === "smart-import" && importKind === "results"
              ? "results"
              : "league_table"
          }
          onSaved={(msg) => setToast({ kind: "ok", text: msg })}
        />
      )}
    </div>
  );
}
