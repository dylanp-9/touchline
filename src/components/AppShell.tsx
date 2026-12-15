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
      className="team-stadium-glow min-h-screen overflow-x-clip bg-ink-950 text-slate-100"
    >
      {/* Slim top bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.06] bg-ink-950/85 backdrop-blur-md">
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
                className="h-7 w-7 rounded-lg object-cover ring-1 ring-white/15"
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
                      className={`press inline-flex shrink-0 items-center gap-1.5 rounded-full py-1 pl-1 pr-2 text-xs font-semibold transition ${
                        isActive
                          ? "bg-team-accent/15 text-white ring-1 ring-team-accent/35"
                          : "text-slate-400 hover:text-white"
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
                        className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase leading-none ${
                          isActive
                            ? "bg-team-accent/25 text-team-text"
                            : "bg-white/[0.08] text-slate-300"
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

          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1.5">
            {activeTeam && (
              <>
                <Link
                  href={`${base}/league`}
                  title="League"
                  aria-label="League"
                  className={`press inline-flex h-9 w-9 items-center justify-center rounded-full transition md:hidden ${
                    activeTab === "league"
                      ? "bg-team-accent text-team-ink"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <Trophy className="h-4 w-4" />
                </Link>
                <Link
                  href={`${base}/settings`}
                  title="Team settings"
                  aria-label="Team settings"
                  className={`press inline-flex h-9 w-9 items-center justify-center rounded-full transition md:hidden ${
                    activeTab === "settings"
                      ? "bg-team-accent text-team-ink"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                  }`}
                >
                  <Settings className="h-4 w-4" />
                </Link>
              </>
            )}
            <Link
              href="/teams/new"
              title="New team"
              aria-label="New team"
              className="press inline-flex h-8 w-8 items-center justify-center gap-1 rounded-full bg-white/[0.06] text-xs font-semibold text-slate-200 hover:bg-white/10 sm:w-auto sm:px-2.5"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New team</span>
            </Link>
            <Link
              href="/account"
              title="Account, nickname & password"
              aria-label="Account"
              className="press inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-white/[0.06] hover:text-white"
            >
              <UserCog className="h-4 w-4" />
            </Link>
            <form action={logoutAction} className="shrink-0">
              <button
                type="submit"
                title={`Sign out ${user.name}`}
                aria-label="Sign out"
                className="press inline-flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-white/[0.06] hover:text-white"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Desktop team nav */}
        {activeTeam && (
          <nav className="hidden border-t border-white/[0.04] md:block">
            <div className="mx-auto flex max-w-6xl items-center gap-1 px-4 sm:px-6">
              {[...primaryTabs, ...secondaryTabs].map((tab) => {
                const Icon = tab.icon;
                const isCurr = activeTab === tab.key;
                return (
                  <Link
                    key={tab.key}
                    href={tab.href}
                    className={`relative inline-flex items-center gap-1.5 px-3 py-3 text-sm font-semibold transition ${
                      isCurr ? "text-white" : "text-slate-400 hover:text-white"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    {tab.label}
                    {isCurr && (
                      <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-team-accent" />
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
        <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-ink-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden">
          <div className="mx-auto grid max-w-md grid-cols-5">
            {primaryTabs.map((tab) => {
              const Icon = tab.icon;
              const isCurr = activeTab === tab.key;
              return (
                <Link
                  key={tab.key}
                  href={tab.href}
                  className={`press flex min-h-[52px] flex-col items-center justify-center gap-0.5 py-2 text-[10px] font-semibold uppercase tracking-wide ${
                    isCurr ? "text-team-text" : "text-slate-500"
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={isCurr ? 2.4 : 1.8} />
                  {tab.label}
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
