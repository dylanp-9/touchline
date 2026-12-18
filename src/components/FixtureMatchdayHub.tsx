"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Users,
  LayoutGrid,
  Wallet,
  ArrowLeft,
  Trash2,
  Trophy,
  MoreHorizontal,
  Swords,
} from "lucide-react";
import { isSmallSidedFormat } from "@/lib/formats";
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
import { OpponentH2HModal } from "@/components/OpponentH2HModal";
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
  rsvpCutoffIso,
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
  rsvpCutoffIso: string | null;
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
  const isSmallSided = isSmallSidedFormat(format);
  const [activeSubTab, setActiveSubTab] = useState<
    "rsvp" | "pitch" | "post-match"
  >(fixtureStatus === "COMPLETED" ? "post-match" : "pitch");
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeleting, startDeleteTransition] = useTransition();
  const [showH2H, setShowH2H] = useState(false);

  const handleConfirmDelete = () => {
    setDeleteError(null);
    startDeleteTransition(async () => {
      const res = await deleteMatchResultAction(teamId, teamSlug, fixtureId);
      if (res.error) {
        setDeleteError(res.error);
      } else {
        router.push(`/teams/${teamSlug}/fixtures`);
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

  const inCount = squadPeople.filter((p) => p.rsvpStatus === "AVAILABLE").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/teams/${teamSlug}/fixtures`}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 transition hover:text-white"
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
              format={format}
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111114] px-3.5 py-1.5 text-xs font-bold text-white transition hover:border-white/25"
          >
            <Wallet className="h-3.5 w-3.5 text-zinc-400" />
            Match Fees & Fines
          </Link>

          {canManage && (
            <div className="relative">
              <button
                type="button"
                aria-label="Fixture actions"
                onClick={() => {
                  setMenuOpen((v) => !v);
                  setConfirmDelete(false);
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.1] bg-[#111114] text-zinc-400 transition hover:border-white/25 hover:text-white"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {menuOpen && (
                <>
                  <div
                    className="fixed inset-0 z-40"
                    onClick={() => {
                      setMenuOpen(false);
                      setConfirmDelete(false);
                    }}
                  />
                  <div className="absolute right-0 z-50 mt-2 w-56 rounded-lg border border-white/[0.12] bg-[#111114] p-2 shadow-2xl">
                    {!confirmDelete ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(true)}
                        className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-left text-xs font-semibold text-rose-300 transition hover:bg-rose-500/15"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        {fixtureStatus === "COMPLETED"
                          ? "Delete Match Result"
                          : "Delete Fixture"}
                      </button>
                    ) : (
                      <div className="space-y-2 p-1.5">
                        <p className="text-[11px] leading-snug text-zinc-300">
                          Delete this fixture and void its posted match fees?
                        </p>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={handleConfirmDelete}
                            className="flex-1 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                          >
                            {isDeleting ? "Deleting..." : "Confirm"}
                          </button>
                          <button
                            type="button"
                            disabled={isDeleting}
                            onClick={() => {
                              setConfirmDelete(false);
                              setMenuOpen(false);
                            }}
                            className="rounded-md border border-white/[0.1] bg-[#050507] px-2.5 py-1.5 text-xs font-semibold text-zinc-300 hover:text-white"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {deleteError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200">
          {deleteError}
        </div>
      )}

      {/* Matchday Header Banner */}
      <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5 sm:p-6">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="min-w-0">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              {competitionName}
              {!isSmallSided ? ` • ${venueType}` : ""}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h1 className="font-display text-2xl font-extrabold uppercase tracking-tight text-white sm:text-3xl">
                {teamName} vs {opponent}
              </h1>
              <button
                type="button"
                onClick={() => setShowH2H(true)}
                className="inline-flex items-center gap-1 rounded-full border border-white/[0.14] bg-[#050507] px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-zinc-200 transition hover:border-white/35 hover:text-white"
              >
                <Swords className="h-3 w-3 text-zinc-400" />
                H2H
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              {kickoffLabel}
              {venueName ? ` • ${venueName}` : ""}
              {rsvpCutoffLabel ? ` • RSVP Cut-off: ${rsvpCutoffLabel}` : ""}
            </p>
            {notes && (
              <p className="mt-2 inline-block rounded-md border border-white/[0.08] bg-[#050507] px-3 py-1 text-xs text-zinc-300">
                {notes}
              </p>
            )}
          </div>

          {/* Stage Switcher Tabs — single non-wrapping horizontal row */}
          <div className="grid w-full grid-cols-3 gap-1 rounded-lg border border-white/[0.08] bg-[#050507] p-1 lg:w-auto lg:min-w-[340px]">
            <button
              type="button"
              onClick={() => setActiveSubTab("rsvp")}
              className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-2 text-xs font-bold transition ${
                activeSubTab === "rsvp"
                  ? "bg-white text-black"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Users className="h-3.5 w-3.5 shrink-0" />
              <span>RSVP ({inCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("pitch")}
              className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-2 text-xs font-bold transition ${
                activeSubTab === "pitch"
                  ? "bg-white text-black"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
              <span>Lineup</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab("post-match")}
              className={`inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-2 text-xs font-bold transition ${
                activeSubTab === "post-match"
                  ? "bg-white text-black"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Trophy className="h-3.5 w-3.5 shrink-0" />
              <span>Post-Match</span>
            </button>
          </div>
        </div>
      </div>

      {activeSubTab === "rsvp" ? (
        <AvailabilityAndSelectionTab
          teamId={teamId}
          teamSlug={teamSlug}
          teamName={teamName}
          format={format}
          fixtureId={fixtureId}
          opponent={opponent}
          kickoffLabel={kickoffLabel}
          rsvpCutoffIso={rsvpCutoffIso}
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
          clubName={clubName}
          format={format}
          opponent={opponent}
          competitionName={competitionName}
          venueType={venueType}
          kickoffLabel={kickoffLabel}
          fixtureId={fixtureId}
          durationMins={durationMins}
          primaryKitHex={primaryKitHex}
          secondaryKitHex={secondaryKitHex}
          kitPattern={kitPattern}
          badgeDataUrl={badgeDataUrl}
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

      <OpponentH2HModal
        open={showH2H}
        onClose={() => setShowH2H(false)}
        teamId={teamId}
        teamSlug={teamSlug}
        opponentName={opponent}
      />
    </div>
  );
}
