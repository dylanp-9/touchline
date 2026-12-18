"use client";

import { useEffect, useState } from "react";
import { Share, X } from "lucide-react";

const STORAGE_KEY = "touchline_ios_install_tip_dismissed";

export function IosInstallBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (window.localStorage.getItem(STORAGE_KEY) === "1") return;
    } catch {
      // Ignore storage access errors
    }

    const ua = navigator.userAgent || "";
    const isIos =
      /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isSafari =
      /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo/i.test(ua);
    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      Boolean((navigator as Navigator & { standalone?: boolean }).standalone);

    if (isIos && isSafari && !isStandalone) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const dismiss = () => {
    try {
      window.localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // Ignore storage access errors
    }
    setVisible(false);
  };

  return (
    <div className="border-b border-white/[0.08] bg-[#111114] px-3 py-2 text-xs text-zinc-300">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 sm:px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Share className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <p className="truncate">
            <span className="font-semibold text-white">Install Touchline:</span>{" "}
            tap Share → Add to Home Screen
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install tip"
          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-zinc-400 transition hover:bg-white/[0.06] hover:text-white"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
