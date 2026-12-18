"use client";

import { useState } from "react";
import { Check, MessageCircle } from "lucide-react";
import { isSmallSidedFormat } from "@/lib/formats";
import type { MatchFormat } from "@prisma/client";

export interface AnnounceFixtureProps {
  teamName: string;
  teamSlug: string;
  fixtureId: string;
  opponent: string;
  competitionName?: string;
  format?: MatchFormat;
  venueType: string;
  venueName: string | null;
  fallbackHomeVenue?: string | null;
  kickoffIso: string;
  notes?: string | null;
  variant?: "default" | "hero" | "compact" | "icon";
  className?: string;
}

export function buildFixtureAnnouncementMessage({
  teamName,
  teamSlug,
  fixtureId,
  opponent,
  competitionName,
  format,
  venueType,
  venueName,
  fallbackHomeVenue,
  kickoffIso,
  notes,
  origin,
}: AnnounceFixtureProps & { origin: string }): string {
  const ko = new Date(kickoffIso);
  const dateStr = ko.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  const timeStr = ko.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const smallSided = format ? isSmallSidedFormat(format) : false;
  const venueTypeLabel =
    venueType === "HOME" ? "Home" : venueType === "AWAY" ? "Away" : "Neutral";
  const resolvedVenue =
    venueName?.trim() ||
    (venueType === "HOME" && fallbackHomeVenue?.trim()
      ? fallbackHomeVenue.trim()
      : smallSided
      ? "TBC"
      : `${venueTypeLabel} (TBC)`);

  const fixtureUrl = `${origin}/teams/${teamSlug}/fixtures/${fixtureId}`;

  const lines = [`⚽ *MATCHDAY: ${teamName} vs ${opponent}*`];

  if (smallSided) {
    if (competitionName) {
      lines.push(`🏆 ${competitionName}`);
    }
  } else {
    const compSuffix = competitionName ? ` • ${competitionName}` : "";
    lines.push(`🏆 ${venueTypeLabel}${compSuffix}`);
  }

  lines.push(`📅 *Date:* ${dateStr}`);
  lines.push(`⏰ *Kick-off:* ${timeStr}`);
  lines.push(`📍 *Venue:* ${resolvedVenue}`);

  if (notes?.trim()) {
    lines.push(`📋 *Notes:* ${notes.trim()}`);
  }

  lines.push("");
  lines.push(`👇 *RSVP here (In / Maybe / Out):*`);
  lines.push(fixtureUrl);

  return lines.join("\n");
}

export function AnnounceFixtureButton({
  teamName,
  teamSlug,
  fixtureId,
  opponent,
  competitionName,
  format,
  venueType,
  venueName,
  fallbackHomeVenue,
  kickoffIso,
  notes,
  variant = "default",
  className = "",
}: AnnounceFixtureProps) {
  const [copied, setCopied] = useState(false);

  const handleAnnounce = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost:3000";

    const message = buildFixtureAnnouncementMessage({
      teamName,
      teamSlug,
      fixtureId,
      opponent,
      competitionName,
      format,
      venueType,
      venueName,
      fallbackHomeVenue,
      kickoffIso,
      notes,
      origin,
    });

    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = message;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
        setCopied(true);
        setTimeout(() => setCopied(false), 2200);
      } catch {
        // ignore clipboard failure
      }
    }
  };

  const baseStyles =
    variant === "hero"
      ? "inline-flex items-center gap-1.5 rounded-full border border-white/[0.12] bg-white/[0.08] px-3.5 py-1.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/[0.14]"
      : variant === "icon"
      ? "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/[0.1] bg-[#050507] text-zinc-300 transition hover:border-white/25 hover:text-white"
      : variant === "compact"
      ? "inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111114] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white"
      : "inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#111114] px-3.5 py-2 text-xs font-bold text-white transition hover:border-white/25";

  return (
    <button
      type="button"
      onClick={handleAnnounce}
      aria-label={
        copied
          ? "Copied for WhatsApp"
          : `Announce ${opponent} fixture on WhatsApp`
      }
      title="Copy ready-to-paste WhatsApp fixture announcement"
      className={`${baseStyles} ${className}`.trim()}
    >
      {copied ? (
        variant === "icon" ? (
          <Check className="h-4 w-4 text-white" />
        ) : (
          <>
            <Check className="h-3.5 w-3.5 text-white" />
            Copied for WhatsApp!
          </>
        )
      ) : variant === "icon" ? (
        <MessageCircle className="h-4 w-4" />
      ) : (
        <>
          <MessageCircle className="h-3.5 w-3.5 text-zinc-400" />
          Announce Fixture
        </>
      )}
    </button>
  );
}
