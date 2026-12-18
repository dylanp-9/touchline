"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutGrid, LogOut, Menu, Plus, UserCog, X } from "lucide-react";

interface MobileTopMenuProps {
  userName: string;
  logoutAction: () => Promise<void>;
}

export function MobileTopMenu({ userName, logoutAction }: MobileTopMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const pathname = usePathname();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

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

  return (
    <div ref={containerRef} className="relative shrink-0 md:hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account and navigation menu"
        className={`press inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-[#111114] text-zinc-300 transition ${
          open
            ? "border-white/[0.22] text-white"
            : "border-white/[0.08] hover:border-white/[0.18] hover:text-white"
        }`}
      >
        {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Navigation menu"
          className="absolute right-0 top-full z-[60] mt-2 w-60 max-w-[calc(100vw-24px)] rounded-lg border border-white/[0.08] bg-[#111114] p-1.5 shadow-2xl"
        >
          <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
            {userName}
          </div>

          <Link
            href="/dashboard?hub=1"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="press flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
          >
            <LayoutGrid className="h-4 w-4 shrink-0" />
            <span>Club Hub</span>
          </Link>

          <Link
            href="/teams/new"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="press flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Create Club / Add Team</span>
          </Link>

          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="press flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
          >
            <UserCog className="h-4 w-4 shrink-0" />
            <span>Account &amp; Profile</span>
          </Link>

          <div className="my-1.5 border-t border-white/[0.08]" />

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
    </div>
  );
}
