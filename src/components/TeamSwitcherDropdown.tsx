"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Check, ChevronDown, LayoutGrid } from "lucide-react";
import { MATCH_FORMATS } from "@/lib/formats";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import type { NavTeamSummary } from "@/components/AppShell";

export function TeamSwitcherDropdown({
  teams,
  activeTeamSlug,
}: {
  teams: NavTeamSummary[];
  activeTeamSlug?: string;
}) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();

  // Auto-close on route change
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  // Click-outside and Escape key to close
  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("touchstart", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("touchstart", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  if (teams.length === 0) return null;

  const activeTeam = teams.find((t) => t.slug === activeTeamSlug) ?? null;
  const isSingleTeam = teams.length === 1;

  // Adaptive 1-Team Mode: when actively inside the only team, hide chevron and disable switcher dropdown
  if (isSingleTeam && activeTeam) {
    const currentFmt = MATCH_FORMATS[activeTeam.format];
    const pillClasses =
      "inline-flex min-w-0 max-w-full items-center gap-2 rounded-lg border border-white/[0.08] bg-[#111114] py-1.5 pl-2 pr-2.5 text-xs font-semibold text-white";

    return (
      <div className="min-w-0 border-l border-white/[0.08] pl-2 sm:pl-3">
        <div
          title={`${activeTeam.name} (${currentFmt.shortBadge})`}
          className={pillClasses}
        >
          <TeamCrestBadge
            teamName={activeTeam.name}
            badgeDataUrl={activeTeam.badgeDataUrl}
            primaryHex={activeTeam.primaryKitHex}
            secondaryHex={activeTeam.secondaryKitHex}
            kitPattern={activeTeam.kitPattern}
            size="xs"
          />
          <span className="truncate">{activeTeam.name}</span>
          <span className="shrink-0 rounded-sm bg-white px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none text-black">
            {currentFmt.shortBadge}
          </span>
        </div>
      </div>
    );
  }

  const activeFmt = activeTeam ? MATCH_FORMATS[activeTeam.format] : null;
  const isOnDashboard = !activeTeam && pathname === "/dashboard";

  return (
    <div
      ref={containerRef}
      className="relative min-w-0 border-l border-white/[0.08] pl-2 sm:pl-3"
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={
          activeTeam
            ? `Switch team, current team ${activeTeam.name}`
            : "Switch team, currently in Club Hub"
        }
        className={`press inline-flex min-w-0 max-w-full items-center gap-2 rounded-lg border bg-[#111114] py-1.5 pl-2 pr-2.5 text-xs font-semibold text-white transition ${
          open
            ? "border-white/[0.22]"
            : "border-white/[0.08] hover:border-white/[0.18]"
        }`}
      >
        {activeTeam && activeFmt ? (
          <>
            <TeamCrestBadge
              teamName={activeTeam.name}
              badgeDataUrl={activeTeam.badgeDataUrl}
              primaryHex={activeTeam.primaryKitHex}
              secondaryHex={activeTeam.secondaryKitHex}
              kitPattern={activeTeam.kitPattern}
              size="xs"
            />
            <span className="truncate">{activeTeam.name}</span>
            <span className="shrink-0 rounded-sm bg-white px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none text-black">
              {activeFmt.shortBadge}
            </span>
          </>
        ) : (
          <>
            <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
            <span className="truncate">Club Hub</span>
          </>
        )}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform ${
            open ? "rotate-180 text-white" : ""
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Your teams"
          className="absolute left-2 top-full z-[60] mt-2 w-72 max-w-[calc(100vw-24px)] rounded-lg border border-white/[0.1] bg-[#111114] p-1.5 shadow-2xl sm:left-3"
        >
          <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            Switch Team
          </div>
          <div className="max-h-72 space-y-0.5 overflow-y-auto">
            {teams.map((team) => {
              const isActive = team.slug === activeTeamSlug;
              const fmt = MATCH_FORMATS[team.format];
              return (
                <Link
                  key={team.id}
                  href={`/teams/${team.slug}`}
                  role="menuitem"
                  onClick={() => setOpen(false)}
                  className={`press flex items-center justify-between gap-2.5 rounded-md px-2.5 py-2 text-xs font-semibold transition ${
                    isActive
                      ? "bg-white/[0.08] text-white"
                      : "text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <TeamCrestBadge
                      teamName={team.name}
                      badgeDataUrl={team.badgeDataUrl}
                      primaryHex={team.primaryKitHex}
                      secondaryHex={team.secondaryKitHex}
                      kitPattern={team.kitPattern}
                      size="xs"
                    />
                    <span className="truncate">{team.name}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span
                      className={`rounded-sm px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none ${
                        isActive
                          ? "bg-white text-black"
                          : "bg-white/[0.08] text-zinc-400"
                      }`}
                    >
                      {fmt.shortBadge}
                    </span>
                    {isActive && (
                      <Check className="h-3.5 w-3.5 text-white" />
                    )}
                  </div>
                </Link>
              );
            })}
          </div>

          {teams.length > 1 && (
            <div className="mt-1.5 border-t border-white/[0.08] pt-1.5">
              <Link
                href="/dashboard?hub=1"
                role="menuitem"
                onClick={() => setOpen(false)}
                className={`press flex items-center justify-between gap-2.5 rounded-md px-2.5 py-2 text-xs font-semibold transition ${
                  isOnDashboard
                    ? "bg-white/[0.08] text-white"
                    : "text-zinc-300 hover:bg-white/[0.05] hover:text-white"
                }`}
              >
                <div className="flex items-center gap-2">
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                  <span>Club Hub (All Teams)</span>
                </div>
                {isOnDashboard && <Check className="h-3.5 w-3.5 text-white" />}
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
