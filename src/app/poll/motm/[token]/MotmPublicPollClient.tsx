"use client";

import { useState } from "react";
import { Check, Lock, Award } from "lucide-react";
import { JerseyIcon } from "@/components/TeamBadgeAndKitVisuals";
import type { KitPattern } from "@prisma/client";

export interface PublicMotmCandidate {
  squadMemberId: string;
  displayName: string;
  shirtNumber: number | null;
  positionLabel: string;
  goals: number;
  assists: number;
}

export function MotmPublicPollClient({
  token,
  isOpen,
  initialVotedId,
  initialTotalVotes,
  winnerName,
  primaryKitHex,
  secondaryKitHex,
  kitPattern,
  candidates,
}: {
  token: string;
  isOpen: boolean;
  initialVotedId: string | null;
  initialTotalVotes: number;
  winnerName: string | null;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  candidates: PublicMotmCandidate[];
}) {
  const [selectedId, setSelectedId] = useState<string | null>(initialVotedId);
  const [totalVotes, setTotalVotes] = useState<number>(initialTotalVotes);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "error";
    text: string;
  } | null>(null);

  const handleVote = async (candidateMemberId: string) => {
    if (!isOpen || submittingId) return;
    setSubmittingId(candidateMemberId);
    setFeedback(null);

    try {
      const res = await fetch(`/api/poll/motm/${encodeURIComponent(token)}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidateMemberId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({
          type: "error",
          text: data.error || "Could not submit your vote.",
        });
      } else {
        setSelectedId(data.candidateMemberId);
        if (typeof data.totalVotes === "number") {
          setTotalVotes(data.totalVotes);
        }
        setFeedback({
          type: "ok",
          text: initialVotedId || selectedId
            ? "Vote updated. You can change your pick until voting closes."
            : "Vote recorded. You can change your pick until voting closes.",
        });
      }
    } catch {
      setFeedback({
        type: "error",
        text: "Network error — please try again.",
      });
    } finally {
      setSubmittingId(null);
    }
  };

  if (!isOpen) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-3 rounded-lg border border-white/[0.08] bg-[#111114] p-4">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.04] text-zinc-300">
            {winnerName ? <Award className="h-4 w-4 text-white" /> : <Lock className="h-4 w-4" />}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400">
              Voting Closed
            </p>
            <p className="mt-0.5 text-sm font-bold text-white">
              {winnerName
                ? `Man of the Match: ${winnerName}`
                : "The MOTM voting window has closed."}
            </p>
            <p className="mt-0.5 text-xs text-zinc-500">
              {totalVotes} total vote{totalVotes === 1 ? "" : "s"} cast
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-xs text-zinc-400">
        <span className="font-semibold uppercase tracking-[0.16em] text-zinc-300">
          Tap a player to vote
        </span>
        <span className="num text-zinc-500">
          {totalVotes} vote{totalVotes === 1 ? "" : "s"} cast
        </span>
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
            feedback.type === "error"
              ? "border-rose-500/35 bg-rose-500/10 text-rose-200"
              : "border-white/[0.14] bg-white/[0.05] text-zinc-100"
          }`}
        >
          {feedback.text}
        </div>
      )}

      {candidates.length === 0 ? (
        <div className="rounded-lg border border-dashed border-white/[0.08] bg-[#111114] p-6 text-center text-sm text-zinc-400">
          No eligible matchday players have been added yet.
        </div>
      ) : (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {candidates.map((c) => {
            const isSelected = selectedId === c.squadMemberId;
            const isBusy = submittingId === c.squadMemberId;

            return (
              <button
                key={c.squadMemberId}
                type="button"
                disabled={submittingId !== null}
                onClick={() => handleVote(c.squadMemberId)}
                className={`flex items-center justify-between gap-3 rounded-lg border p-3.5 text-left transition ${
                  isSelected
                    ? "border-white bg-white text-black"
                    : "border-white/[0.08] bg-[#111114] text-white hover:border-white/25"
                } disabled:opacity-60`}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <JerseyIcon
                    number={c.shirtNumber ?? "—"}
                    primaryHex={primaryKitHex}
                    secondaryHex={secondaryKitHex}
                    kitPattern={kitPattern}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <div
                      className={`truncate text-sm font-bold ${
                        isSelected ? "text-black" : "text-white"
                      }`}
                    >
                      {c.displayName}
                    </div>
                    <div
                      className={`mt-0.5 flex items-center gap-1.5 text-[11px] ${
                        isSelected ? "text-zinc-700" : "text-zinc-400"
                      }`}
                    >
                      <span className="font-semibold uppercase">
                        {c.positionLabel}
                      </span>
                      {c.goals > 0 && <span>· {c.goals}G</span>}
                      {c.assists > 0 && <span>· {c.assists}A</span>}
                    </div>
                  </div>
                </div>

                <div className="shrink-0">
                  {isBusy ? (
                    <span
                      className={`text-[11px] font-semibold ${
                        isSelected ? "text-black" : "text-zinc-400"
                      }`}
                    >
                      Saving…
                    </span>
                  ) : isSelected ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-black/10 px-2 py-1 text-[11px] font-bold text-black">
                      <Check className="h-3.5 w-3.5" />
                      Voted
                    </span>
                  ) : (
                    <span className="rounded-md border border-white/[0.1] px-2.5 py-1 text-[11px] font-semibold text-zinc-300">
                      Vote
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
