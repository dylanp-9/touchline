import Link from "next/link";
import {
  Plus,
  LogOut,
  Home,
  Users,
  Settings,
  Calendar,
  Wallet,
  BarChart3,
  Trophy,
  UserCog,
} from "lucide-react";
import { logoutAction } from "@/app/actions/auth-clubs";
import { MATCH_FORMATS } from "@/lib/formats";
import { buildTeamThemeStyle } from "@/lib/theme";
import { TeamCrestBadge } from "@/components/TeamBadgeAndKitVisuals";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import type { KitPattern, MatchFormat } from "@prisma/client";

export interface NavTeamSummary {
  id: string;
  name: string;
  slug: string;
  format: MatchFormat;
  primaryKitHex: string;
  secondaryKitHex: string;
  kitPattern: KitPattern;
  badgeDataUrl: string | null;
  clubName: string;
}

export type TeamNavTab =
  | "overview"
  | "fixtures"
  | "finances"
  | "stats"
  | "league"
  | "squad"
  | "settings";

export function AppShell({
  user,
  teams,
  activeTeamSlug,
  activeTab,
  children,
}: {
  user: { id: string; name: string; email: string };
  teams: NavTeamSummary[];
  activeTeamSlug?: string;
  activeTab?: TeamNavTab;
  children: React.ReactNode;
}) {
  const activeTeam = teams.find((t) => t.slug === activeTeamSlug);
  const themeTeam = activeTeam ?? teams[0] ?? null;
  const themeStyle = buildTeamThemeStyle(
    themeTeam?.primaryKitHex,
    themeTeam?.secondaryKitHex
  );

  const base = activeTeam ? `/teams/${activeTeam.slug}` : "";
  const primaryTabs = [
    { key: "overview", href: base, label: "Home", icon: Home },
    { key: "fixtures", href: `${base}/fixtures`, label: "Fixtures", icon: Calendar },
    { key: "squad", href: `${base}/squad`, label: "Squad", icon: Users },
    { key: "finances", href: `${base}/finances`, label: "Money", icon: Wallet },
    { key: "stats", href: `${base}/stats`, label: "Stats", icon: BarChart3 },
  ] as const;
  const secondaryTabs = [
    { key: "league", href: `${base}/league`, label: "League", icon: Trophy },
    { key: "settings", href: `${base}/settings`, label: "Team settings", icon: Settings },
  ] as const;

  return (
    <div
      style={themeStyle}
      className="min-h-screen overflow-x-clip bg-[#050507] text-zinc-100"
    >
      {/* Slim top bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#050507]/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:gap-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
            <Link
              href="/dashboard"
              className="flex shrink-0 items-center gap-2 font-display text-xl font-bold uppercase tracking-wide text-white"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/touchline-logo.png"
                alt="Touchline"
                className="h-7 w-7 rounded-md object-cover border border-white/[0.12]"
              />
              <span className="hidden sm:inline">Touchline</span>
            </Link>

            {teams.length > 0 && (
              <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto no-scrollbar border-l border-white/[0.08] pl-2 sm:pl-3">
                {teams.map((team) => {
                  const isActive = team.slug === activeTeamSlug;
                  const fmt = MATCH_FORMATS[team.format];
                  return (
                    <Link
                      key={team.id}
                      href={`/teams/${team.slug}`}
                      title={`${team.name} (${fmt.shortBadge})`}
                      className={`press inline-flex shrink-0 items-center gap-1.5 rounded-md py-1 pl-1.5 pr-2 text-xs font-semibold transition ${
                        isActive
                          ? "bg-[#111114] text-white border border-white/[0.16]"
                          : "text-zinc-500 hover:text-white border border-transparent"
                      }`}
                    >
                      <TeamCrestBadge
                        teamName={team.name}
                        badgeDataUrl={team.badgeDataUrl}
                        primaryHex={team.primaryKitHex}
                        secondaryHex={team.secondaryKitHex}
                        kitPattern={team.kitPattern}
                        size="xs"
                      />
                      <span
                        className={`whitespace-nowrap ${
                          isActive ? "inline" : "hidden sm:inline"
                        }`}
                      >
                        {team.name}
                      </span>
                      <span
                        className={`rounded-sm px-1 py-0.5 text-[9px] font-bold uppercase leading-none ${
                          isActive
                            ? "bg-white text-black"
                            : "bg-white/[0.08] text-zinc-400"
                        }`}
                      >
                        {fmt.shortBadge}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <div className="hidden shrink-0 items-center gap-1.5 md:flex">
            <Link
              href="/teams/new"
              title="New team"
              aria-label="New team"
              className="press inline-flex h-8 items-center justify-center gap-1 rounded-md border border-white/[0.12] bg-[#111114] px-2.5 text-xs font-semibold text-white transition hover:border-white/[0.24]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New team</span>
            </Link>
            <Link
              href="/account"
              title="Account, nickname & password"
              aria-label="Account"
              className="press inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.06] hover:text-white"
            >
              <UserCog className="h-4 w-4" />
            </Link>
            <form action={logoutAction} className="shrink-0">
              <button
                type="submit"
                title={`Sign out ${user.name}`}
                aria-label="Sign out"
                className="press inline-flex h-8 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/[0.06] hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Desktop team nav */}
        {activeTeam && (
          <nav className="hidden border-t border-white/[0.08] md:block">
            <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 sm:px-6">
              {[...primaryTabs, ...secondaryTabs].map((tab) => {
                const Icon = tab.icon;
                const isCurr = activeTab === tab.key;
                return (
                  <Link
                    key={tab.key}
                    href={tab.href}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-3 text-sm font-semibold transition ${
                      isCurr ? "text-white" : "text-zinc-500 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {tab.label}
                    {isCurr && (
                      <span className="absolute inset-x-2 -bottom-px h-[2px] bg-white" />
                    )}
                  </Link>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      <main
        className={`mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-8 ${
          activeTeam ? "pb-28 md:pb-8" : ""
        }`}
      >
        {children}
      </main>

      {/* Mobile bottom tab bar */}
      {activeTeam && (
        <MobileBottomNav
          base={base}
          activeTab={activeTab}
          userName={user.name}
          logoutAction={logoutAction}
        />
      )}
    </div>
  );
}
