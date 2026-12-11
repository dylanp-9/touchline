import Link from "next/link";
import {
  Shield,
  Plus,
  LogOut,
  LayoutDashboard,
  Users,
  Palette,
  Calendar,
  Wallet,
  BarChart3,
  Trophy,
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

  return (
    <div
      style={themeStyle}
      className="team-stadium-glow min-h-screen bg-slate-950 text-slate-100 transition-colors duration-300"
    >
      {/* Dynamic Kit-Colour Top Stadium Ribbon */}
      <div
        className="h-1 w-full"
        style={{
          background: themeTeam
            ? `linear-gradient(90deg, ${themeTeam.primaryKitHex} 0%, ${themeTeam.secondaryKitHex} 50%, ${themeTeam.primaryKitHex} 100%)`
            : undefined,
        }}
      />

      <header className="sticky top-0 z-30 border-b border-team-accent/20 bg-slate-950/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <Link
              href="/dashboard"
              className="flex shrink-0 items-center gap-2.5"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-team-accent/20 ring-1 ring-team-accent/45">
                <Shield className="h-4 w-4 text-team-text" />
              </div>
              <span className="text-base font-bold tracking-tight text-white">
                Touchline
              </span>
            </Link>

            {teams.length > 0 && (
              <div className="hidden min-w-0 flex-1 items-center gap-1.5 overflow-x-auto border-l border-slate-800 pl-4 md:flex">
                {teams.map((team) => {
                  const isActive = team.slug === activeTeamSlug;
                  const fmt = MATCH_FORMATS[team.format];
                  return (
                    <Link
                      key={team.id}
                      href={`/teams/${team.slug}`}
                      className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-1 text-xs font-medium transition ${
                        isActive
                          ? "bg-team-accent/20 text-white ring-1 ring-team-accent/60"
                          : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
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
                      <span className="max-w-[130px] truncate">{team.name}</span>
                      <span className="rounded bg-slate-950/90 px-1.5 py-0.5 text-[10px] font-bold uppercase text-team-text">
                        {fmt.shortBadge}
                      </span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2.5">
            <Link
              href="/teams/new"
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-team-accent px-3 py-1.5 text-xs font-bold text-team-ink shadow-sm transition hover:opacity-90"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">New Team</span>
            </Link>

            <div className="hidden text-right lg:block">
              <div className="max-w-[140px] truncate text-xs font-semibold text-white">
                {user.name}
              </div>
              <div className="max-w-[140px] truncate text-[11px] text-slate-400">
                {user.email}
              </div>
            </div>

            <form action={logoutAction} className="shrink-0">
              <button
                type="submit"
                title="Sign out"
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 transition hover:border-slate-700 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </form>
          </div>
        </div>

        {/* Mobile team switcher bar */}
        {teams.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-900 px-4 py-2 md:hidden">
            <Link
              href="/dashboard"
              className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium ${
                !activeTeamSlug
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              All Teams
            </Link>
            {teams.map((team) => {
              const isActive = team.slug === activeTeamSlug;
              const fmt = MATCH_FORMATS[team.format];
              return (
                <Link
                  key={team.id}
                  href={`/teams/${team.slug}`}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium ${
                    isActive
                      ? "bg-team-accent/20 text-white ring-1 ring-team-accent/50"
                      : "bg-slate-900 text-slate-400"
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
                  <span>{team.name}</span>
                  <span className="text-[10px] font-bold uppercase opacity-80">
                    ({fmt.shortBadge})
                  </span>
                </Link>
              );
            })}
          </div>
        )}

        {/* Active Team Sub-Navigation */}
        {activeTeam && (
          <div className="border-t border-team-accent/15 bg-slate-900/60">
            <div className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-4 py-2 sm:px-6">
              {(
                [
                  {
                    key: "overview",
                    href: `/teams/${activeTeam.slug}`,
                    label: "Overview",
                    icon: LayoutDashboard,
                  },
                  {
                    key: "fixtures",
                    href: `/teams/${activeTeam.slug}/fixtures`,
                    label: "Fixtures & Lineups",
                    icon: Calendar,
                  },
                  {
                    key: "finances",
                    href: `/teams/${activeTeam.slug}/finances`,
                    label: "Team Pot, Fees & Fines",
                    icon: Wallet,
                  },
                  {
                    key: "stats",
                    href: `/teams/${activeTeam.slug}/stats`,
                    label: "Stats & MOTM",
                    icon: BarChart3,
                  },
                  {
                    key: "league",
                    href: `/teams/${activeTeam.slug}/league`,
                    label: "League Table",
                    icon: Trophy,
                  },
                  {
                    key: "squad",
                    href: `/teams/${activeTeam.slug}/squad`,
                    label: "Squad & Invite",
                    icon: Users,
                  },
                  {
                    key: "settings",
                    href: `/teams/${activeTeam.slug}/settings`,
                    label: "Kit & Badge",
                    icon: Palette,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const isCurr = activeTab === tab.key;
                return (
                  <Link
                    key={tab.key}
                    href={tab.href}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition ${
                      isCurr
                        ? "bg-team-accent text-team-ink shadow-sm"
                        : "text-slate-300 hover:bg-slate-800/90 hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
