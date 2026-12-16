"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import {
  Calendar,
  Plus,
  MapPin,
  Clock,
  Users,
  ArrowRight,
  Eye,
  Lock,
  CheckCircle2,
  X,
  Trash2,
  ClipboardList,
  Camera,
} from "lucide-react";
import { ScreenshotImportModal } from "@/components/ScreenshotImportModal";
import {
  createFixtureAction,
  deleteMatchResultAction,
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

export function FixturesListManager({
  teamId,
  teamSlug,
  teamName,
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
  defaultVenue: string | null;
  defaultDurationMins: number;
  competitions: CompetitionOption[];
  fixtures: FixtureSummaryCard[];
  squadMembers: BatchStatsSquadMember[];
  statConfig: TeamStatConfig;
  canManage: boolean;
}) {
  const [state, action, isPending] = useActionState(createFixtureAction, null);
  const [showCreate, setShowCreate] = useState(fixtures.length === 0 && canManage);
  const [compMode, setCompMode] = useState<"existing" | "new">(
    competitions.length > 0 ? "existing" : "new"
  );
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [logStatsFixtureId, setLogStatsFixtureId] = useState<string | null>(null);
  const [showScreenshotModal, setShowScreenshotModal] = useState(false);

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

  const upcoming = fixtures.filter((f) => f.status !== "COMPLETED");
  const completed = fixtures.filter((f) => f.status === "COMPLETED");

  // Default kickoff date = next Sunday
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 3);
  const defaultDateStr = nextWeek.toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      {canManage && (
        <div className="flex flex-wrap justify-end gap-2">
          <button
            type="button"
            onClick={() => setShowScreenshotModal(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-team-accent/40 bg-team-accent/15 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-team-accent/25"
          >
            <Camera className="h-4 w-4 text-team-text" />
            Upload Screenshot
          </button>

          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-team-accent px-4 py-2.5 text-xs font-bold text-team-ink shadow-sm transition hover:opacity-90"
          >
            {showCreate ? (
              <>
                <X className="h-4 w-4" />
                Close Fixture Form
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                Schedule Fixture
              </>
            )}
          </button>
        </div>
      )}

      {canManage && showCreate && (
        <form
          action={action}
          className="space-y-5 rounded-lg border border-team-accent/35 bg-slate-900/90 p-5 sm:p-6"
        >
          <div>
            <h2 className="text-base font-bold text-white">
              Schedule New Matchday Fixture
            </h2>
            <p className="text-xs text-slate-400">
              Create a league, cup, or friendly fixture to collect squad RSVPs
              and build your pitch lineup.
            </p>
          </div>

          {state?.error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {state.error}
            </div>
          )}

          <input type="hidden" name="teamId" value={teamId} />
          <input type="hidden" name="teamSlug" value={teamSlug} />
          <input type="hidden" name="competitionMode" value={compMode} />

          {/* Competition Picker */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Competition
              </label>
              {competitions.length > 0 && (
                <div className="inline-flex rounded-lg border border-slate-800 bg-slate-950 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCompMode("existing")}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      compMode === "existing"
                        ? "bg-team-accent text-team-ink"
                        : "text-slate-400"
                    }`}
                  >
                    Existing
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompMode("new")}
                    className={`rounded-md px-2.5 py-1 font-semibold ${
                      compMode === "new"
                        ? "bg-team-accent text-team-ink"
                        : "text-slate-400"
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
                className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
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
                    placeholder="e.g. County Sunday Challenge Cup / Pre-Season Friendly"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  />
                </div>
                <div>
                  <select
                    name="newCompetitionType"
                    defaultValue="CUP"
                    className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-white"
                  >
                    <option value="LEAGUE">League</option>
                    <option value="CUP">Cup</option>
                    <option value="FRIENDLY">Friendly</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-300">
                Opponent Team
              </label>
              <input
                type="text"
                name="opponent"
                required
                placeholder="e.g. Crown & Anchor Reserves"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Home / Away
              </label>
              <select
                name="venueType"
                defaultValue="HOME"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              >
                <option value="HOME">Home</option>
                <option value="AWAY">Away</option>
                <option value="NEUTRAL">Neutral</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Match Duration (mins)
              </label>
              <input
                type="number"
                name="durationMins"
                defaultValue={defaultDurationMins}
                min={20}
                max={120}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Kickoff Date
              </label>
              <input
                type="date"
                name="kickoffDate"
                required
                defaultValue={defaultDateStr}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Kickoff Time
              </label>
              <input
                type="time"
                name="kickoffTime"
                defaultValue="10:30"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                RSVP Cut-Off Date (optional)
              </label>
              <input
                type="date"
                name="rsvpCutoffDate"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300">
                Pitch / Venue Name
              </label>
              <input
                type="text"
                name="venueName"
                defaultValue={defaultVenue ?? ""}
                placeholder="Pitch address or number"
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 sm:grid-cols-3">
            <div>
              <label className="block text-[11px] font-medium text-slate-400">
                Match Fee Rule Override (optional)
              </label>
              <select
                name="matchFeeModeOverride"
                defaultValue=""
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              >
                <option value="">Use Team Default Policy</option>
                <option value="FLAT_MATCH_FEE">Flat Match Fee</option>
                <option value="TIERED_APPEARANCE">
                  Starter / Sub Appearance Tiers
                </option>
                <option value="PITCH_COST_SPLIT">
                  Split Match Pitch Cost
                </option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400">
                Custom Pitch Cost Override (£)
              </label>
              <input
                type="text"
                name="pitchCostOverridePounds"
                placeholder="Leave blank for default"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-400">
                Pre-Match Meet Info / Notes
              </label>
              <input
                type="text"
                name="notes"
                placeholder="e.g. Meet 9:45am sharp in car park"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-white"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-team-accent px-5 py-2.5 text-xs font-bold text-team-ink shadow transition hover:opacity-90 disabled:opacity-60"
            >
              <Calendar className="h-4 w-4" />
              {isPending ? "Scheduling..." : "Save Fixture & Open Matchday"}
            </button>
          </div>
        </form>
      )}

      {/* Upcoming Matchdays */}
      <div className="space-y-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
          Upcoming Matchdays ({upcoming.length})
        </h2>

        {upcoming.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#111114]/50 p-8 text-center text-sm text-slate-400">
            No upcoming fixtures scheduled yet.
          </div>
        ) : (
          upcoming.map((fix) => {
            const ko = new Date(fix.kickoffIso);
            return (
              <div
                key={fix.id}
                className="flex flex-col justify-between gap-4 rounded-lg border border-white/[0.08] bg-[#111114] p-5 transition hover:border-team-accent/40 lg:flex-row lg:items-center"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span className="rounded-md bg-team-accent/15 px-2 py-0.5 font-bold text-team-text">
                      {fix.competitionName}
                    </span>
                    <span className="rounded-md bg-slate-800 px-2 py-0.5 font-semibold text-slate-300">
                      {fix.venueType}
                    </span>

                    {fix.status === "SQUAD_SELECTED" && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-sky-500/15 px-2 py-0.5 font-semibold text-sky-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Squad Selected ({fix.selectedCount})
                      </span>
                    )}

                    {fix.lineupVisibility === "PUBLISHED" ? (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-semibold text-emerald-300">
                        <Eye className="h-3 w-3" />
                        Lineup Published
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-800 px-2 py-0.5 font-medium text-slate-400">
                        <Lock className="h-3 w-3" />
                        Lineup Draft
                      </span>
                    )}

                    {fix.myRsvp && (
                      <span
                        className={`rounded-md px-2 py-0.5 font-bold ${
                          fix.myRsvp === "AVAILABLE"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : fix.myRsvp === "MAYBE"
                            ? "bg-amber-500/20 text-amber-300"
                            : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        You: {fix.myRsvp}
                      </span>
                    )}
                  </div>

                  <h3 className="text-lg font-extrabold text-white">
                    vs {fix.opponent}
                  </h3>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5 text-team-text" />
                      {ko.toLocaleDateString("en-GB", {
                        weekday: "short",
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      })}{" "}
                      at{" "}
                      {ko.toLocaleTimeString("en-GB", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    {fix.venueName && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 text-slate-500" />
                        {fix.venueName}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-3 lg:justify-end lg:border-t-0 lg:pt-0">
                  <div className="flex items-center gap-2 text-xs">
                    <Users className="h-4 w-4 text-slate-400" />
                    <span className="font-bold text-emerald-400">
                      {fix.availableCount} In
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="font-semibold text-amber-300">
                      {fix.maybeCount} Maybe
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="text-rose-400">
                      {fix.unavailableCount} Out
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="text-slate-400">
                      {fix.unrepliedCount} Unreplied
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <AnnounceFixtureButton
                      teamName={teamName}
                      teamSlug={teamSlug}
                      fixtureId={fix.id}
                      opponent={fix.opponent}
                      competitionName={fix.competitionName}
                      venueType={fix.venueType}
                      venueName={fix.venueName}
                      fallbackHomeVenue={defaultVenue}
                      kickoffIso={fix.kickoffIso}
                    />

                    <Link
                      href={`/teams/${teamSlug}/fixtures/${fix.id}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-team-accent px-4 py-2 text-xs font-bold text-team-ink shadow-sm transition hover:opacity-90"
                    >
                      RSVP & Pitch Lineup
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Completed Results */}
      {completed.length > 0 && (
        <div className="space-y-3 pt-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Completed Results ({completed.length})
          </h2>
          {deleteError && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
              {deleteError}
            </div>
          )}
          {completed.map((fix) => (
            <div
              key={fix.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#111114]/60 p-4"
            >
              <div>
                <div className="text-xs text-slate-400">
                  {fix.competitionName} • {fix.venueType}
                </div>
                <div className="mt-0.5 text-base font-bold text-white">
                  vs {fix.opponent}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-xl bg-slate-800 px-3 py-1.5 text-sm font-black text-white">
                  {fix.teamGoals ?? 0} – {fix.opponentGoals ?? 0}
                </span>
                <Link
                  href={`/teams/${teamSlug}/fixtures/${fix.id}`}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                >
                  View Match
                </Link>
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setLogStatsFixtureId(fix.id)}
                    className="inline-flex items-center gap-1 rounded-xl border border-team-accent/40 bg-team-accent/15 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-team-accent/25"
                  >
                    <ClipboardList className="h-3.5 w-3.5 text-team-text" />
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
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {isDeleting ? "Deleting..." : "Confirm Delete"}
                      </button>
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(fix.id)}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete Result
                    </button>
                  ))}
              </div>
            </div>
          ))}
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
