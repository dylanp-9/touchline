"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Home,
  Trophy,
  Users,
  Wallet,
  BarChart3,
  Menu,
  Calendar,
  Settings,
  Plus,
  UserCog,
  LogOut,
} from "lucide-react";
import type { TeamNavTab } from "@/components/AppShell";

interface MobileBottomNavProps {
  base: string;
  activeTab?: TeamNavTab;
  userName: string;
  logoutAction: () => Promise<void>;
}

export function MobileBottomNav({
  base,
  activeTab,
  userName,
  logoutAction,
}: MobileBottomNavProps) {
  const [isOpen, setIsOpen] = useState(false);

  // Close menu when route/tab changes
  useEffect(() => {
    setIsOpen(false);
  }, [activeTab, base]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  const navItems = [
    { key: "overview", href: base, label: "Home", icon: Home },
    { key: "league", href: `${base}/league`, label: "Table", icon: Trophy },
    { key: "squad", href: `${base}/squad`, label: "Squad", icon: Users },
    { key: "finances", href: `${base}/finances`, label: "Money", icon: Wallet },
    { key: "stats", href: `${base}/stats`, label: "Stats", icon: BarChart3 },
  ] as const;

  const isMoreRouteActive =
    activeTab === "fixtures" || activeTab === "settings";
  const isMoreHighlighted = isMoreRouteActive || isOpen;

  return (
    <>
      {isOpen && (
        <div
          aria-hidden="true"
          onClick={() => setIsOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-[2px] md:hidden"
        />
      )}

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.08] bg-ink-900/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        {isOpen && (
          <div
            role="menu"
            aria-label="More navigation options"
            className="absolute bottom-full right-3 mb-2 w-64 max-w-[calc(100vw-24px)] origin-bottom-right rounded-2xl border border-white/[0.1] bg-ink-900/95 p-1.5 shadow-2xl ring-1 ring-black/40 backdrop-blur-xl"
          >
            <Link
              href={`${base}/fixtures`}
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className={`press flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                activeTab === "fixtures"
                  ? "bg-team-accent/15 text-team-text"
                  : "text-slate-200 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Calendar className="h-4 w-4 shrink-0" />
              <span>Fixtures &amp; Results</span>
            </Link>

            <Link
              href={`${base}/settings`}
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className={`press flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                activeTab === "settings"
                  ? "bg-team-accent/15 text-team-text"
                  : "text-slate-200 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Settings className="h-4 w-4 shrink-0" />
              <span>Team Settings</span>
            </Link>

            <div className="my-1.5 border-t border-white/[0.08]" />

            <Link
              href="/teams/new"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="press flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Create Club / Add Team</span>
            </Link>

            <Link
              href="/account"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="press flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <UserCog className="h-4 w-4 shrink-0" />
              <span>Account &amp; Profile</span>
            </Link>

            <form action={logoutAction}>
              <button
                type="submit"
                role="menuitem"
                title={`Sign out ${userName}`}
                className="press flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium text-rose-400 transition hover:bg-rose-500/10 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            </form>
          </div>
        )}

        <div className="mx-auto flex w-full max-w-md items-stretch justify-between px-1">
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const isCurr = activeTab === tab.key;
            return (
              <Link
                key={tab.key}
                href={tab.href}
                onClick={() => setIsOpen(false)}
                className={`press flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[10px] font-semibold uppercase tracking-tight leading-none whitespace-nowrap ${
                  isCurr ? "text-team-text" : "text-slate-500"
                }`}
              >
                <Icon className="h-5 w-5 shrink-0" strokeWidth={isCurr ? 2.4 : 1.8} />
                <span>{tab.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setIsOpen((prev) => !prev)}
            aria-expanded={isOpen}
            aria-haspopup="menu"
            aria-label="More navigation options"
            className={`press flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[10px] font-semibold uppercase tracking-tight leading-none whitespace-nowrap ${
              isMoreHighlighted ? "text-team-text" : "text-slate-500"
            }`}
          >
            <Menu
              className="h-5 w-5 shrink-0"
              strokeWidth={isMoreHighlighted ? 2.4 : 1.8}
            />
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
