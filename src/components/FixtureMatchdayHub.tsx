"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Users, LayoutGrid, Wallet, ArrowLeft, Trash2, Trophy } from "lucide-react";
import {
  AvailabilityAndSelectionTab,
  type MatchdaySquadPerson,
} from "@/components/AvailabilityAndSelectionTab";
import {
  PitchLineupBuilder,
  type LineupCandidatePlayer,
  type SerializedLineupPeriod,
} from "@/components/PitchLineupBuilder";
import {
  PostMatchWizardTab,
  type MotmPollStateData,
  type PostMatchInitialRow,
} from "@/components/PostMatchWizardTab";
import { deleteMatchResultAction } from "@/app/actions/fixtures";
import { AnnounceFixtureButton } from "@/components/AnnounceFixtureButton";
import type {
  FixtureStatus,
  KitPattern,
  LineupVisibility,
  MatchFeeMode,
  MatchFormat,
} from "@prisma/client";

export function FixtureMatchdayHub({
  teamId,
  teamSlug,
  teamName,
  clubName,
  format,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  badgeDataUrl,
  debtAlertThresholdPence,
  fixtureId,
  fixtureStatus,
  durationMins,
  teamGoals,
  opponentGoals,
  defaultFeeMode,
  defaultNoShowFinePence,
  opponent,
  competitionName,
  venueType,
  venueName,
  fallbackHomeVenue,
  kickoffIso,
  kickoffLabel,
  rsvpCutoffLabel,
  notes,
  initialVisibility,
  initialPeriods,
  squadPeople,
  postMatchRows,
  motmState,
  myMemberId,
  canManage,
  canSeeDebtAlerts,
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
  debtAlertThresholdPence: number;
  fixtureId: string;
  fixtureStatus: FixtureStatus;
  durationMins: number;
  teamGoals: number | null;
  opponentGoals: number | null;
  defaultFeeMode: MatchFeeMode;
  defaultNoShowFinePence: number | null;
  opponent: string;
  competitionName: string;
  venueType: string;
  venueName: string | null;
  fallbackHomeVenue?: string | null;
  kickoffIso: string;
  kickoffLabel: string;
  rsvpCutoffLabel: string | null;
  notes: string | null;
  initialVisibility: LineupVisibility;
  initialPeriods: SerializedLineupPeriod[];
  squadPeople: MatchdaySquadPerson[];
  postMatchRows: PostMatchInitialRow[];
  motmState: MotmPollStateData;
  myMemberId: string | null;
  canManage: boolean;
  canSeeDebtAlerts: boolean;
}) {
  const router = useRouter();
  const [activeSubTab, setActiveSubTab] = useState<
    "rsvp" | "pitch" | "post-match"
  >(fixtureStatus === "COMPLETED" ? "post-match" : "pitch");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();

  const handleConfirmDelete = () => {
    setDeleteError(null);
    startDeleteTransition(async () => {
      const res = await deleteMatchResultAction(teamId, teamSlug, fixtureId);
      if (res.error) {
        setDeleteError(res.error);
      } else {
        router.push(`/teams/${teamSlug}/fixtures`);
        router.refresh();
      }
    });
  };

  const lineupCandidates: LineupCandidatePlayer[] = squadPeople.map((p) => ({
    id: p.id,
    displayName: p.displayName,
    nickname: p.nickname,
    shirtNumber: p.shirtNumber,
    preferredGroup: p.preferredGroup,
    preferredSlot: p.preferredSlot,
    rsvpStatus: p.rsvpStatus,
    isSelected: p.isSelected,
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/teams/${teamSlug}/fixtures`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to All Fixtures
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {fixtureStatus !== "COMPLETED" && (
            <AnnounceFixtureButton
              teamName={teamName}
              teamSlug={teamSlug}
              fixtureId={fixtureId}
              opponent={opponent}
              competitionName={competitionName}
              venueType={venueType}
              venueName={venueName}
              fallbackHomeVenue={fallbackHomeVenue}
              kickoffIso={kickoffIso}
              notes={notes}
              variant="compact"
            />
          )}

          <Link
            href={`/teams/${teamSlug}/finances?fixtureId=${fixtureId}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-team-accent/40 bg-team-accent/15 px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-team-accent/25"
          >
            <Wallet className="h-3.5 w-3.5 text-team-text" />
            Match Fees & Fines for This Game
          </Link>

          {canManage &&
            (confirmDelete ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={handleConfirmDelete}
                  className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {isDeleting ? "Deleting..." : "Confirm Delete"}
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConfirmDelete(false)}
                  className="rounded-xl border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-slate-700"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {fixtureStatus === "COMPLETED"
                  ? "Delete Result"
                  : "Delete Fixture"}
              </button>
            ))}
        </div>
      </div>

      {deleteError && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {deleteError}
        </div>
      )}

      {/* Matchday Header Banner */}
      <div className="rounded-2xl border border-team-accent/30 bg-gradient-to-br from-team-primary/15 via-slate-900 to-slate-900 p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div>
            <div className="text-xs font-bold uppercase tracking-wider text-team-text">
              {competitionName} • {venueType}
            </div>
            <h1 className="mt-1 text-2xl font-black text-white sm:text-3xl">
              {teamName} vs {opponent}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              {kickoffLabel}
              {venueName ? ` • ${venueName}` : ""}
              {rsvpCutoffLabel ? ` • RSVP Cut-off: ${rsvpCutoffLabel}` : ""}
            </p>
            {notes && (
              <p className="mt-2 inline-block rounded-lg bg-slate-950/70 px-3 py-1 text-xs text-slate-300">
                📋 {notes}
              </p>
            )}
          </div>

          {/* Stage Switcher Pills */}
          <div className="inline-flex flex-wrap rounded-xl border border-slate-800 bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setActiveSubTab("rsvp")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                activeSubTab === "rsvp"
                  ? "bg-team-accent text-team-ink"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              1. RSVP ({squadPeople.filter((p) => p.rsvpStatus === "AVAILABLE").length} In)
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("pitch")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                activeSubTab === "pitch"
                  ? "bg-team-accent text-team-ink"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              2. Pitch Lineup
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("post-match")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition ${
                activeSubTab === "post-match"
                  ? "bg-team-accent text-team-ink"
                  : "text-slate-300 hover:text-white"
              }`}
            >
              <Trophy className="h-3.5 w-3.5" />
              3. Post-Match & MOTM
            </button>
          </div>
        </div>
      </div>

      {activeSubTab === "rsvp" ? (
        <AvailabilityAndSelectionTab
          teamId={teamId}
          teamSlug={teamSlug}
          teamName={teamName}
          fixtureId={fixtureId}
          opponent={opponent}
          kickoffLabel={kickoffLabel}
          rsvpCutoffLabel={rsvpCutoffLabel}
          primaryKitHex={primaryKitHex}
          secondaryKitHex={secondaryKitHex}
          kitPattern={kitPattern}
          debtAlertThresholdPence={debtAlertThresholdPence}
          players={squadPeople}
          myMemberId={myMemberId}
          canManage={canManage}
          canSeeDebtAlerts={canSeeDebtAlerts}
        />
      ) : activeSubTab === "pitch" ? (
        <PitchLineupBuilder
          teamId={teamId}
          teamSlug={teamSlug}
          teamName={teamName}
          clubName={clubName}
          format={format}
          primaryKitHex={primaryKitHex}
          secondaryKitHex={secondaryKitHex}
          kitPattern={kitPattern}
          badgeDataUrl={badgeDataUrl}
          fixtureId={fixtureId}
          opponent={opponent}
          competitionName={competitionName}
          venueType={venueType}
          venueName={venueName}
          kickoffLabel={kickoffLabel}
          initialVisibility={initialVisibility}
          initialPeriods={initialPeriods}
          candidates={lineupCandidates}
          canManage={canManage}
        />
      ) : (
        <PostMatchWizardTab
          teamId={teamId}
          teamSlug={teamSlug}
          teamName={teamName}
          opponent={opponent}
          fixtureId={fixtureId}
          durationMins={durationMins}
          primaryKitHex={primaryKitHex}
          secondaryKitHex={secondaryKitHex}
          kitPattern={kitPattern}
          initialTeamGoals={teamGoals}
          initialOpponentGoals={opponentGoals}
          defaultFeeMode={defaultFeeMode}
          defaultNoShowFinePence={defaultNoShowFinePence}
          initialRows={postMatchRows}
          motmState={motmState}
          myMemberId={myMemberId}
          canManage={canManage}
        />
      )}
    </div>
  );
}
