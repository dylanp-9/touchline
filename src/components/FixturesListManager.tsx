"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import {
  Calendar,
  Plus,
  MapPin,
  Clock,
  Users,
  ChevronRight,
  X,
  Trash2,
  ClipboardList,
  Camera,
  Copy,
  Check,
  ExternalLink,
  AlertCircle,
} from "lucide-react";
import { isSmallSidedFormat } from "@/lib/formats";
import { ScreenshotImportModal } from "@/components/ScreenshotImportModal";
import {
  createFixtureAction,
  deleteMatchResultAction,
  ensureTeamCalendarTokenAction,
} from "@/app/actions/fixtures";
import { AnnounceFixtureButton } from "@/components/AnnounceFixtureButton";
import {
  MatchStatsBatchModal,
  type BatchStatsExistingAppearance,
  type BatchStatsSquadMember,
} from "@/components/MatchStatsBatchModal";
import type { TeamStatConfig } from "@/lib/stat-config";
import type {
  CompetitionType,
  FixtureStatus,
  FixtureVenueType,
  LineupVisibility,
  MatchFormat,
} from "@prisma/client";

export interface CompetitionOption {
  id: string;
  name: string;
  type: CompetitionType;
}

export interface FixtureSummaryCard {
  id: string;
  competitionName: string;
  competitionType: CompetitionType;
  opponent: string;
  venueType: FixtureVenueType;
  venueName: string | null;
  kickoffIso: string;
  rsvpCutoffIso: string | null;
  status: FixtureStatus;
  lineupVisibility: LineupVisibility;
  teamGoals: number | null;
  opponentGoals: number | null;
  availableCount: number;
  maybeCount: number;
  unavailableCount: number;
  unrepliedCount: number;
  selectedCount: number;
  myRsvp: "AVAILABLE" | "MAYBE" | "UNAVAILABLE" | null;
  appearances: BatchStatsExistingAppearance[];
}

function computeDefaultCutoff(
  kickoffDate: string,
  kickoffTime: string,
  hours: number | null
): { date: string; time: string } {
  if (!hours || hours <= 0 || !kickoffDate) return { date: "", time: "20:00" };
  const ko = new Date(`${kickoffDate}T${kickoffTime || "10:30"}:00`);
  if (Number.isNaN(ko.getTime())) return { date: "", time: "20:00" };
  const cutoff = new Date(ko.getTime() - hours * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${cutoff.getFullYear()}-${pad(cutoff.getMonth() + 1)}-${pad(
      cutoff.getDate()
    )}`,
    time: `${pad(cutoff.getHours())}:${pad(cutoff.getMinutes())}`,
  };
}

export function FixturesListManager({
  teamId,
  teamSlug,
  teamName,
  teamFormat,
  calendarToken: initialCalendarToken,
  defaultRsvpCutoffHours,
  defaultVenue,
  defaultDurationMins,
  competitions,
  fixtures,
  squadMembers,
  statConfig,
  canManage,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  teamFormat: MatchFormat;
  calendarToken: string | null;
  defaultRsvpCutoffHours: number | null;
  defaultVenue: string | null;
  defaultDurationMins: number;
  competitions: CompetitionOption[];
  fixtures: FixtureSummaryCard[];
  squadMembers: BatchStatsSquadMember[];
  statConfig: TeamStatConfig;
  canManage: boolean;
}) {
  const isSmallSided = isSmallSidedFormat(teamFormat);
  const [state, action, isPending] = useActionState(createFixtureAction, null);
  const [showCreate, setShowCreate] = useState(false);
  const [compMode, setCompMode] = useState<"existing" | "new">(
    competitions.length > 0 ? "existing" : "new"
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [logStatsFixtureId, setLogStatsFixtureId] = useState<string | null>(
    null
  );
  const [showScreenshotModal, setShowScreenshotModal] = useState(false);

  // Calendar subscribe modal state
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [calendarToken, setCalendarToken] = useState<string | null>(
    initialCalendarToken
  );
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [copiedIcs, setCopiedIcs] = useState(false);

  // Schedule fixture form date/cutoff state
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 3);
  const initialDateStr = nextWeek.toISOString().slice(0, 10);
  const initialTimeStr = "10:30";
  const initialCutoff = computeDefaultCutoff(
    initialDateStr,
    initialTimeStr,
    defaultRsvpCutoffHours
  );

  const [kickoffDate, setKickoffDate] = useState(initialDateStr);
  const [kickoffTime, setKickoffTime] = useState(initialTimeStr);
  const [rsvpCutoffDate, setRsvpCutoffDate] = useState(initialCutoff.date);
  const [rsvpCutoffTime, setRsvpCutoffTime] = useState(initialCutoff.time);
  const [cutoffManuallyEdited, setCutoffManuallyEdited] = useState(false);

  const handleKickoffChange = (nextDate: string, nextTime: string) => {
    setKickoffDate(nextDate);
    setKickoffTime(nextTime);
    if (!cutoffManuallyEdited && defaultRsvpCutoffHours) {
      const nextCutoff = computeDefaultCutoff(
        nextDate,
        nextTime,
        defaultRsvpCutoffHours
      );
      setRsvpCutoffDate(nextCutoff.date);
      setRsvpCutoffTime(nextCutoff.time);
    }
  };

  const handleOpenCalendarModal = async () => {
    setShowCalendarModal(true);
    setCalendarError(null);
    if (!calendarToken) {
      setCalendarLoading(true);
      try {
        const res = await ensureTeamCalendarTokenAction(teamId, teamSlug);
        if (res.error || !res.calendarToken) {
          setCalendarError(res.error ?? "Could not generate calendar feed.");
        } else {
          setCalendarToken(res.calendarToken);
        }
      } finally {
        setCalendarLoading(false);
      }
    }
  };

  const handleCopyIcsLink = async (icsUrl: string) => {
    try {
      await navigator.clipboard.writeText(icsUrl);
      setCopiedIcs(true);
      setTimeout(() => setCopiedIcs(false), 2200);
    } catch {
      // ignore clipboard failure
    }
  };

  const handleDeleteResult = (fixtureId: string) => {
    setDeleteError(null);
    startDeleteTransition(async () => {
      const res = await deleteMatchResultAction(teamId, teamSlug, fixtureId);
      if (res.error) {
        setDeleteError(res.error);
      } else {
        setConfirmDeleteId(null);
      }
    });
  };

  const nowMs = Date.now();
  const needsResult = fixtures.filter(
    (f) =>
      f.status !== "COMPLETED" &&
      f.status !== "POSTPONED" &&
      new Date(f.kickoffIso).getTime() < nowMs
  );
  const upcoming = fixtures.filter(
    (f) =>
      f.status !== "COMPLETED" &&
      (f.status === "POSTPONED" || new Date(f.kickoffIso).getTime() >= nowMs)
  );
  const completed = fixtures
    .filter((f) => f.status === "COMPLETED")
    .slice()
    .sort((a, b) => b.kickoffIso.localeCompare(a.kickoffIso));

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000";
  const icsUrl = calendarToken
    ? `${origin}/api/calendar/${calendarToken}`
    : "";
  const webcalUrl = icsUrl.replace(/^https?:\/\//i, "webcal://");
  const googleCalendarUrl = webcalUrl
    ? `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(
        webcalUrl
      )}`
    : "";

  return (
    <div className="space-y-6">
      {/* Header Action Row */}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <button
          type="button"
          onClick={handleOpenCalendarModal}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111114] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
        >
          <Calendar className="h-3.5 w-3.5 text-zinc-400" />
          Calendar
        </button>

        {canManage && (
          <>
            <button
              type="button"
              onClick={() => setShowScreenshotModal(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111114] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
            >
              <Camera className="h-3.5 w-3.5 text-zinc-400" />
              Upload Screenshot
            </button>

            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-bold text-black transition hover:bg-zinc-200"
            >
              <Plus className="h-3.5 w-3.5" />
              Schedule Fixture
            </button>
          </>
        )}
      </div>

      {/* Needs Result Section (past unlogged fixtures) */}
      {needsResult.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-3.5 w-3.5 text-[#EF4444]" />
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
              Needs Result ({needsResult.length})
            </h2>
          </div>

          <div className="space-y-2">
            {needsResult.map((fix) => {
              const ko = new Date(fix.kickoffIso);
              return (
                <Link
                  key={fix.id}
                  href={`/teams/${teamSlug}/fixtures/${fix.id}`}
                  className="group flex items-center justify-between gap-3 rounded-lg border border-white/[0.1] bg-[#111114] px-4 py-3 transition hover:border-white/25"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {fix.competitionName}
                      {!isSmallSided ? ` · ${fix.venueType}` : ""} ·{" "}
                      {ko.toLocaleDateString("en-GB", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                      })}{" "}
                      {ko.toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </div>
                    <div className="mt-0.5 truncate font-display text-lg font-extrabold uppercase tracking-tight text-white">
                      vs {fix.opponent}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-md bg-white px-2.5 py-1 text-[11px] font-bold text-black">
                      Log Result
                    </span>
                    <ChevronRight className="h-4 w-4 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-white" />
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {/* Upcoming Matchdays */}
      <div className="space-y-3">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
          Upcoming Matchdays ({upcoming.length})
        </h2>

        {upcoming.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#111114]/50 p-8 text-center text-sm text-zinc-400">
            No upcoming fixtures scheduled yet.
          </div>
        ) : (
          upcoming.map((fix) => {
            const ko = new Date(fix.kickoffIso);
            const rsvpLabel =
              fix.myRsvp === "AVAILABLE"
                ? "IN"
                : fix.myRsvp === "MAYBE"
                ? "MAYBE"
                : fix.myRsvp === "UNAVAILABLE"
                ? "OUT"
                : null;
            const rsvpTone =
              fix.myRsvp === "AVAILABLE"
                ? "text-white"
                : fix.myRsvp === "MAYBE"
                ? "text-zinc-300"
                : "text-rose-400";

            return (
              <Link
                key={fix.id}
                href={`/teams/${teamSlug}/fixtures/${fix.id}`}
                className="group block rounded-lg border border-white/[0.08] bg-[#111114] p-4 transition hover:border-white/[0.2] sm:p-5"
              >
                {/* Micro-metadata row */}
                <div className="flex items-center justify-between gap-3 text-[11px] font-semibold uppercase tracking-wider">
                  <span className="truncate text-zinc-400">
                    {fix.competitionName}
                    {!isSmallSided ? ` · ${fix.venueType}` : ""}
                  </span>
                  {rsvpLabel && (
                    <span className={`shrink-0 font-bold ${rsvpTone}`}>
                      {rsvpLabel}
                    </span>
                  )}
                </div>

                {/* Main fixture row */}
                <div className="mt-2 flex items-center justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h3 className="truncate font-display text-xl font-extrabold uppercase tracking-tight text-white">
                      vs {fix.opponent}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                      <span className="inline-flex items-center gap-1.5 text-zinc-300">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                        {ko.toLocaleDateString("en-GB", {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                        })}{" "}
                        ·{" "}
                        {ko.toLocaleTimeString("en-GB", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </span>
                      {fix.venueName && (
                        <span className="inline-flex min-w-0 items-center gap-1 text-zinc-400">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                          <span className="truncate">{fix.venueName}</span>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                      <Users className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                      <span className="font-semibold text-white">
                        {fix.availableCount} In
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-300">
                        {fix.maybeCount} Maybe
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-rose-400">
                        {fix.unavailableCount} Out
                      </span>
                      <span className="text-zinc-600">·</span>
                      <span className="text-zinc-500">
                        {fix.unrepliedCount} Unreplied
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <AnnounceFixtureButton
                      teamName={teamName}
                      teamSlug={teamSlug}
                      fixtureId={fix.id}
                      opponent={fix.opponent}
                      competitionName={fix.competitionName}
                      format={teamFormat}
                      venueType={fix.venueType}
                      venueName={fix.venueName}
                      fallbackHomeVenue={defaultVenue}
                      kickoffIso={fix.kickoffIso}
                      variant="icon"
                    />
                    <ChevronRight className="h-4 w-4 text-zinc-500 transition group-hover:translate-x-0.5 group-hover:text-white" />
                  </div>
                </div>
              </Link>
            );
          })
        )}
      </div>

      {/* Completed Results */}
      {completed.length > 0 && (
        <div className="space-y-3 pt-4">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
            Completed Results ({completed.length})
          </h2>
          {deleteError && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {deleteError}
            </div>
          )}
          {completed.map((fix) => (
            <div
              key={fix.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#111114]/70 p-4"
            >
              <div>
                <div className="text-xs text-zinc-400">
                  {fix.competitionName}
                  {!isSmallSided ? ` · ${fix.venueType}` : ""}
                </div>
                <div className="mt-0.5 text-base font-bold text-white">
                  vs {fix.opponent}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="num rounded-lg border border-white/[0.08] bg-[#050507] px-3 py-1.5 text-sm font-black text-white">
                  {fix.teamGoals ?? 0} – {fix.opponentGoals ?? 0}
                </span>
                <Link
                  href={`/teams/${teamSlug}/fixtures/${fix.id}`}
                  className="rounded-lg border border-white/[0.1] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
                >
                  View Match
                </Link>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setLogStatsFixtureId(fix.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-white/[0.12] bg-white/[0.06] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-white/[0.12]"
                  >
                    <ClipboardList className="h-3.5 w-3.5 text-zinc-300" />
                    Log Stats
                  </button>
                )}
                {canManage &&
                  (confirmDeleteId === fix.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => handleDeleteResult(fix.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {isDeleting ? "Deleting..." : "Confirm Delete"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(fix.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Calendar Subscribe Modal */}
      {showCalendarModal && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowCalendarModal(false)}
        >
          <div
            className="w-full max-w-md rounded-lg border border-white/[0.1] bg-[#111114] p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                  Live Calendar Feed
                </p>
                <h2 className="mt-1 font-display text-2xl font-extrabold uppercase text-white">
                  Subscribe to Fixtures
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCalendarModal(false)}
                aria-label="Close calendar modal"
                className="rounded-lg border border-white/[0.08] bg-[#050507] p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-2 text-xs text-zinc-400">
              Automatically sync all {teamName} matchdays, venues, and RSVP
              links to your phone or desktop calendar.
            </p>

            {calendarError && (
              <div className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
                {calendarError}
              </div>
            )}

            {calendarLoading ? (
              <div className="mt-5 rounded-lg border border-white/[0.08] bg-[#050507] p-4 text-center text-xs text-zinc-400">
                Preparing your team calendar link…
              </div>
            ) : calendarToken ? (
              <div className="mt-5 space-y-2.5">
                <a
                  href={webcalUrl}
                  className="flex w-full items-center justify-between rounded-lg bg-white px-4 py-3 text-xs font-bold text-black transition hover:bg-zinc-200"
                >
                  <span className="inline-flex items-center gap-2">
                    <Calendar className="h-4 w-4" />
                    Apple Calendar (iOS / macOS)
                  </span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>

                <div className="space-y-1.5">
                  <a
                    href={googleCalendarUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex w-full items-center justify-between rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-3 text-xs font-bold text-white transition hover:border-white/25"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-zinc-400" />
                      Google Calendar
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 text-zinc-400" />
                  </a>
                  <p className="px-1 text-[11px] text-zinc-500">
                    Google Calendar subscriptions are best added in a browser.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handleCopyIcsLink(icsUrl)}
                  className="flex w-full items-center justify-between rounded-lg border border-white/[0.12] bg-[#050507] px-4 py-3 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
                >
                  <span className="inline-flex items-center gap-2">
                    {copiedIcs ? (
                      <Check className="h-4 w-4 text-white" />
                    ) : (
                      <Copy className="h-4 w-4 text-zinc-400" />
                    )}
                    {copiedIcs ? "Copied .ics Link!" : "Copy .ics Link"}
                  </span>
                  <span className="text-[11px] text-zinc-500">RFC 5545</span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Schedule Fixture Modal */}
      {canManage && showCreate && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => setShowCreate(false)}
        >
          <div
            className="my-auto w-full max-w-2xl rounded-lg border border-white/[0.1] bg-[#111114] p-5 shadow-2xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <form action={action} className="space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-zinc-400">
                    New Matchday
                  </p>
                  <h2 className="mt-1 font-display text-2xl font-extrabold uppercase text-white">
                    Schedule Fixture
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  aria-label="Close schedule fixture modal"
                  className="rounded-lg border border-white/[0.08] bg-[#050507] p-1.5 text-zinc-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {state?.error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
                  {state.error}
                </div>
              )}

              <input type="hidden" name="teamId" value={teamId} />
              <input type="hidden" name="teamSlug" value={teamSlug} />
              <input type="hidden" name="competitionMode" value={compMode} />
              <input
                type="hidden"
                name="rsvpCutoffCleared"
                value={cutoffManuallyEdited && !rsvpCutoffDate ? "1" : "0"}
              />

              {/* Competition Picker */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                    Competition
                  </label>
                  {competitions.length > 0 && (
                    <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#050507] p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setCompMode("existing")}
                        className={`rounded-md px-2.5 py-1 font-semibold ${
                          compMode === "existing"
                            ? "bg-white text-black"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        Existing
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompMode("new")}
                        className={`rounded-md px-2.5 py-1 font-semibold ${
                          compMode === "new"
                            ? "bg-white text-black"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        + New Cup / Friendly
                      </button>
                    </div>
                  )}
                </div>

                {compMode === "existing" && competitions.length > 0 ? (
                  <select
                    name="competitionId"
                    className="w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white"
                  >
                    {competitions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.type})
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <input
                        type="text"
                        name="newCompetitionName"
                        required
                        placeholder="e.g. County Sunday Challenge Cup / Friendly"
                        className="w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white placeholder:text-zinc-500"
                      />
                    </div>
                    <div>
                      <select
                        name="newCompetitionType"
                        defaultValue="CUP"
                        className="w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2.5 text-sm text-white"
                      >
                        <option value="LEAGUE">League</option>
                        <option value="CUP">Cup</option>
                        <option value="FRIENDLY">Friendly</option>
                      </select>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300">
                    Opponent Team
                  </label>
                  <input
                    type="text"
                    name="opponent"
                    required
                    placeholder="e.g. Crown & Anchor Reserves"
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>

                {!isSmallSided ? (
                  <div>
                    <label className="block text-xs font-medium text-zinc-300">
                      Home / Away
                    </label>
                    <select
                      name="venueType"
                      defaultValue="HOME"
                      className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white"
                    >
                      <option value="HOME">Home</option>
                      <option value="AWAY">Away</option>
                      <option value="NEUTRAL">Neutral</option>
                    </select>
                  </div>
                ) : (
                  <input type="hidden" name="venueType" value="NEUTRAL" />
                )}

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Match Duration (mins)
                  </label>
                  <input
                    type="number"
                    name="durationMins"
                    defaultValue={defaultDurationMins}
                    min={20}
                    max={120}
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Kickoff Date
                  </label>
                  <input
                    type="date"
                    name="kickoffDate"
                    required
                    value={kickoffDate}
                    onChange={(e) =>
                      handleKickoffChange(e.target.value, kickoffTime)
                    }
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    Kickoff Time
                  </label>
                  <input
                    type="time"
                    name="kickoffTime"
                    value={kickoffTime}
                    onChange={(e) =>
                      handleKickoffChange(kickoffDate, e.target.value)
                    }
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    RSVP Cut-Off Date (optional)
                  </label>
                  <input
                    type="date"
                    name="rsvpCutoffDate"
                    value={rsvpCutoffDate}
                    onChange={(e) => {
                      setCutoffManuallyEdited(true);
                      setRsvpCutoffDate(e.target.value);
                    }}
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-300">
                    RSVP Cut-Off Time
                  </label>
                  <input
                    type="time"
                    name="rsvpCutoffTime"
                    value={rsvpCutoffTime}
                    onChange={(e) => {
                      setCutoffManuallyEdited(true);
                      setRsvpCutoffTime(e.target.value);
                    }}
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-zinc-300">
                    Pitch / Venue Name
                  </label>
                  <input
                    type="text"
                    name="venueName"
                    defaultValue={defaultVenue ?? ""}
                    placeholder="Pitch address or number"
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div className="grid gap-3 rounded-lg border border-white/[0.08] bg-[#050507] p-3.5 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-medium text-zinc-400">
                    Match Fee Override (optional)
                  </label>
                  <select
                    name="matchFeeModeOverride"
                    defaultValue=""
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#111114] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="">Use Team Default</option>
                    <option value="FLAT_MATCH_FEE">Flat Match Fee</option>
                    <option value="TIERED_APPEARANCE">
                      Starter / Sub Tiers
                    </option>
                    <option value="PITCH_COST_SPLIT">
                      Split Pitch Cost
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-400">
                    Pitch Cost Override (£)
                  </label>
                  <input
                    type="text"
                    name="pitchCostOverridePounds"
                    placeholder="Leave blank for default"
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#111114] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-zinc-400">
                    Pre-Match Notes
                  </label>
                  <input
                    type="text"
                    name="notes"
                    placeholder="e.g. Meet 9:45am sharp"
                    className="mt-1 w-full rounded-lg border border-white/[0.1] bg-[#111114] px-2.5 py-1.5 text-xs text-white placeholder:text-zinc-500"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="rounded-lg border border-white/[0.1] bg-[#050507] px-4 py-2 text-xs font-semibold text-zinc-300 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2 text-xs font-bold text-black transition hover:bg-zinc-200 disabled:opacity-60"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  {isPending ? "Scheduling..." : "Save Fixture"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {canManage &&
        logStatsFixtureId &&
        (() => {
          const targetFixture = completed.find(
            (f) => f.id === logStatsFixtureId
          );
          if (!targetFixture) return null;
          return (
            <MatchStatsBatchModal
              teamId={teamId}
              fixture={targetFixture}
              squadMembers={squadMembers}
              statConfig={statConfig}
              defaultDurationMins={defaultDurationMins}
              onClose={() => setLogStatsFixtureId(null)}
            />
          );
        })()}

      {canManage && (
        <ScreenshotImportModal
          open={showScreenshotModal}
          onClose={() => setShowScreenshotModal(false)}
          teamId={teamId}
          teamSlug={teamSlug}
          teamName={teamName}
          competitions={competitions.map((c) => ({ id: c.id, name: c.name }))}
          defaultCompetitionId={competitions[0]?.id}
          initialMode="fixtures"
        />
      )}
    </div>
  );
}
