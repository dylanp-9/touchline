"use client";

import { useState, useTransition } from "react";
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
        disabled={pending}
        onClick={() => send(value)}
        className={`relative rounded-md py-2.5 text-sm font-bold tracking-tight transition-colors disabled:cursor-wait ${
          active
            ? value === "UNAVAILABLE"
              ? "bg-[#EF4444] text-white"
              : "bg-white text-black"
            : "border border-white/[0.12] bg-[#16161A] text-zinc-300 hover:border-white/[0.24] hover:text-white"
        }`}
      >
        {value === "AVAILABLE" && <ConfettiBurst burstKey={burst} />}
        {label}
      </button>
    );
  };

  return (
    <div className="grid grid-cols-2 gap-2 min-w-[160px]">
      {opt("AVAILABLE", "IN")}
      {opt("UNAVAILABLE", "OUT")}
    </div>
  );
}
