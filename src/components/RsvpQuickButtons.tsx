"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { submitRsvpAction } from "@/app/actions/fixtures";

type Rsvp = "AVAILABLE" | "MAYBE" | "UNAVAILABLE";

/** Tiny CSS confetti burst positioned over its relative parent. */
export function ConfettiBurst({ burstKey }: { burstKey: number }) {
  if (!burstKey) return null;
  const colors = [
    "rgb(var(--team-accent-rgb))",
    "rgb(var(--team-secondary-rgb))",
    "#ffffff",
    "#facc15",
  ];
  return (
    <span
      key={burstKey}
      aria-hidden
      className="pointer-events-none absolute left-1/2 top-1/2 z-10"
    >
      {Array.from({ length: 18 }).map((_, i) => {
        const angle = (i / 18) * Math.PI * 2;
        const dist = 50 + ((i * 37) % 40);
        return (
          <span
            key={i}
            className="absolute block h-2 w-1.5 animate-confetti rounded-[1px]"
            style={
              {
                background: colors[i % colors.length],
                "--dx": `${Math.cos(angle) * dist}px`,
                "--dy": `${Math.sin(angle) * dist - 20}px`,
                "--rot": `${(i * 67) % 360}deg`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </span>
  );
}

export function RsvpQuickButtons({
  teamId,
  teamSlug,
  fixtureId,
  squadMemberId,
  current,
}: {
  teamId: string;
  teamSlug: string;
  fixtureId: string;
  squadMemberId: string;
  current: Rsvp | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState<Rsvp | null>(current);
  const [burst, setBurst] = useState(0);
  const [pending, startTransition] = useTransition();

  function send(next: Rsvp) {
    const prev = status;
    setStatus(next);
    if (next === "AVAILABLE" && prev !== "AVAILABLE") setBurst(Date.now());
    const fd = new FormData();
    fd.set("teamId", teamId);
    fd.set("teamSlug", teamSlug);
    fd.set("fixtureId", fixtureId);
    fd.set("squadMemberId", squadMemberId);
    fd.set("status", next);
    startTransition(async () => {
      try {
        await submitRsvpAction(fd);
        router.refresh();
      } catch {
        setStatus(prev);
      }
    });
  }

  const opt = (value: Rsvp, label: string) => {
    const active = status === value;
    return (
      <button
        type="button"
        disabled={pending && active}
        onClick={() => send(value)}
        className={`relative rounded-full py-3 text-sm font-bold transition-colors ${
          active
            ? value === "UNAVAILABLE"
              ? "bg-black/50 text-white ring-1 ring-white/30"
              : "bg-white text-ink-950"
            : "bg-black/25 text-white/90 hover:bg-black/35"
        }`}
      >
        {value === "AVAILABLE" && <ConfettiBurst burstKey={burst} />}
        {label}
      </button>
    );
  };

  return (
    <div className="grid grid-cols-3 gap-2">
      {opt("AVAILABLE", "I'm in")}
      {opt("MAYBE", "Maybe")}
      {opt("UNAVAILABLE", "Out")}
    </div>
  );
}
