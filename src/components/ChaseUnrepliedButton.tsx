"use client";

import { useState } from "react";
import { Check, MessageCircle } from "lucide-react";

export interface ChaseUnrepliedPayload {
  teamName: string;
  teamSlug: string;
  fixtureId: string;
  opponent: string;
  kickoffLabel: string;
  rsvpCutoffLabel?: string | null;
  inNames: string[];
  maybeNames?: string[];
  unrepliedNames: string[];
}

export function buildChaseUnrepliedMessage({
  teamName,
  teamSlug,
  fixtureId,
  opponent,
  kickoffLabel,
  rsvpCutoffLabel,
  inNames,
  maybeNames = [],
  unrepliedNames,
  origin,
}: ChaseUnrepliedPayload & { origin: string }): string {
  const fixtureUrl = `${origin}/teams/${teamSlug}/fixtures/${fixtureId}`;
  const lines: string[] = [
    `⚽ *RSVP CHASER: ${teamName} vs ${opponent}*`,
    `📅 ${kickoffLabel}`,
  ];

  if (rsvpCutoffLabel) {
    lines.push(`⏰ Cut-off: ${rsvpCutoffLabel}`);
  }

  lines.push("");

  if (unrepliedNames.length > 0) {
    lines.push(`⏳ *STILL NEED A REPLY (${unrepliedNames.length}):*`);
    lines.push(unrepliedNames.map((n) => `• ${n}`).join("\n"));
  } else {
    lines.push(`✅ *Everyone has replied!*`);
  }

  lines.push("");
  lines.push(
    `✅ *IN (${inNames.length}):* ${
      inNames.length > 0 ? inNames.join(", ") : "None yet"
    }`
  );

  if (maybeNames.length > 0) {
    lines.push(`🤔 *MAYBE (${maybeNames.length}):* ${maybeNames.join(", ")}`);
  }

  lines.push("");
  lines.push(`👇 *Update your RSVP here:*`);
  lines.push(fixtureUrl);

  return lines.join("\n");
}

export function ChaseUnrepliedButton({
  payload,
  label = "Chase Unreplied",
  variant = "pill",
  className = "",
}: {
  payload: ChaseUnrepliedPayload;
  label?: string;
  variant?: "pill" | "button";
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const origin =
      typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost:3000";
    const text = buildChaseUnrepliedMessage({ ...payload, origin });

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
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

  const baseCls =
    variant === "pill"
      ? "press inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.14] bg-white/[0.08] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/[0.14]"
      : "inline-flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#050507] px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:border-white/25 hover:text-white";

  return (
    <button
      type="button"
      onClick={handleCopy}
      className={`${baseCls} ${className}`.trim()}
    >
      {copied ? (
        <>
          <Check className="h-3.5 w-3.5 text-white" />
          Copied
        </>
      ) : (
        <>
          <MessageCircle className="h-3.5 w-3.5 text-zinc-300" />
          {label}
        </>
      )}
    </button>
  );
}
