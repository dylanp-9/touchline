"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Share2,
  Copy,
  Check,
  RefreshCw,
  ExternalLink,
  MessageCircle,
} from "lucide-react";
import { regenerateInviteTokenAction } from "@/app/actions/squad";

export function InviteShareCard({
  teamId,
  teamSlug,
  teamName,
  inviteToken,
  unclaimedCount,
  canManage,
}: {
  teamId: string;
  teamSlug: string;
  teamName: string;
  inviteToken: string;
  unclaimedCount: number;
  canManage: boolean;
}) {
  const [origin, setOrigin] = useState("http://localhost:3000");
  const [copiedMode, setCopiedMode] = useState<"url" | "wa" | null>(null);
  const [confirmRotate, setConfirmRotate] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  const inviteUrl = `${origin}/join/${inviteToken}`;
  const whatsappText = `⚽ ${teamName} — Squad Hub\n\nLads, tap the link below to claim your name on our squad list so you can set match availability, see lineups & check match fees/fines:\n${inviteUrl}`;

  const copyText = async (value: string, mode: "url" | "wa") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedMode(mode);
      setTimeout(() => setCopiedMode(null), 2200);
    } catch {
      // Clipboard fallback
    }
  };

  return (
    <div className="rounded-lg border border-white/[0.08] bg-[#111114] p-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/[0.08] bg-[#050507] text-white">
            <Share2 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-bold text-white">
                WhatsApp &ldquo;Claim Your Profile&rdquo; Link
              </h2>
              <span className="rounded-sm bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-zinc-200">
                {unclaimedCount} unclaimed slot{unclaimedCount === 1 ? "" : "s"}
              </span>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Drop this link in the team WhatsApp group. Players pick their
              pre-built name and inherit their shirt number, roles, and balance.
            </p>
          </div>
        </div>

        <Link
          href={`/join/${inviteToken}`}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050507] px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-white/[0.24] hover:text-white"
        >
          Preview Claim Page
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
      </div>

      <div className="mt-4 flex flex-col gap-2.5 sm:flex-row">
        <input
          type="text"
          readOnly
          value={inviteUrl}
          aria-label="Squad invite link"
          className="w-full rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2 text-xs font-mono text-zinc-200 focus:outline-none"
        />

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => copyText(inviteUrl, "url")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-[#050507] px-3.5 py-2 text-xs font-semibold text-white transition hover:border-white/[0.24]"
          >
            {copiedMode === "url" ? (
              <>
                <Check className="h-3.5 w-3.5 text-white" />
                Copied Link
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                Copy Link
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => copyText(whatsappText, "wa")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-bold text-black transition hover:bg-zinc-200"
          >
            {copiedMode === "wa" ? (
              <>
                <Check className="h-3.5 w-3.5" />
                Copied WhatsApp Text!
              </>
            ) : (
              <>
                <MessageCircle className="h-3.5 w-3.5" />
                Copy WhatsApp Message
              </>
            )}
          </button>

          {canManage &&
            (!confirmRotate ? (
              <button
                type="button"
                onClick={() => setConfirmRotate(true)}
                title="Rotate invite link"
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.08] bg-[#050507] px-2.5 py-2 text-xs text-zinc-400 transition hover:border-white/[0.2] hover:text-white"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="sr-only">Rotate invite link</span>
              </button>
            ) : (
              <form
                action={async (fd) => {
                  await regenerateInviteTokenAction(fd);
                  setConfirmRotate(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.16] bg-[#050507] px-2.5 py-1.5 text-xs"
              >
                <input type="hidden" name="teamId" value={teamId} />
                <input type="hidden" name="teamSlug" value={teamSlug} />
                <span className="text-[11px] font-semibold text-zinc-300">
                  Rotate link?
                </span>
                <button
                  type="submit"
                  className="rounded-md bg-white px-2 py-0.5 text-[11px] font-bold text-black transition hover:bg-zinc-200"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmRotate(false)}
                  className="text-[11px] font-semibold text-zinc-400 hover:text-white"
                >
                  Cancel
                </button>
              </form>
            ))}
        </div>
      </div>
    </div>
  );
}
