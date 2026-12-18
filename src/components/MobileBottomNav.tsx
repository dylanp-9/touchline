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

  // Lock body scroll while More menu drawer is open
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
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
        className="fixed inset-x-0 bottom-0 z-50 border-t border-white/[0.08] bg-[#050507]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        {isOpen && (
          <div
            role="menu"
            aria-label="More navigation options"
            className="absolute bottom-full right-3 mb-2 w-64 max-w-[calc(100vw-24px)] origin-bottom-right rounded-lg border border-white/[0.08] bg-[#111114] p-1.5"
          >
            <Link
              href={`${base}/fixtures`}
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className={`press flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold transition ${
                activeTab === "fixtures"
                  ? "bg-white/[0.08] text-white"
                  : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
              }`}
            >
              <Calendar className="h-4 w-4 shrink-0" />
              <span>Fixtures &amp; Results</span>
            </Link>

            <Link
              href={`${base}/settings`}
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className={`press flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-semibold transition ${
                activeTab === "settings"
                  ? "bg-white/[0.08] text-white"
                  : "text-zinc-300 hover:bg-white/[0.06] hover:text-white"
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
              className="press flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>Create Club / Add Team</span>
            </Link>

            <Link
              href="/account"
              role="menuitem"
              onClick={() => setIsOpen(false)}
              className="press flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <UserCog className="h-4 w-4 shrink-0" />
              <span>Account &amp; Profile</span>
            </Link>

            <form action={logoutAction}>
              <button
                type="submit"
                role="menuitem"
                title={`Sign out ${userName}`}
                className="press flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left text-sm font-medium text-red-500 transition hover:bg-red-500/10 hover:text-red-400"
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
                className={`press relative flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[10px] font-semibold uppercase tracking-tight leading-none whitespace-nowrap ${
                  isCurr ? "text-white" : "text-zinc-500"
                }`}
              >
                {isCurr && (
                  <span className="absolute inset-x-3 top-0 h-[2px] bg-white" />
                )}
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
            className={`press relative flex min-h-[52px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-2 text-[10px] font-semibold uppercase tracking-tight leading-none whitespace-nowrap ${
              isMoreHighlighted ? "text-white" : "text-zinc-500"
            }`}
          >
            {isMoreHighlighted && (
              <span className="absolute inset-x-3 top-0 h-[2px] bg-white" />
            )}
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
