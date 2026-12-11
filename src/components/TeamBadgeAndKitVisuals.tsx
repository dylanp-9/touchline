import React, { useId } from "react";
import type { KitPattern } from "@prisma/client";

export function getInitials(name: string, fallback = "FC"): string {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return fallback;
  if (words.length === 1) return words[0].slice(0, 3).toUpperCase();
  return words
    .slice(0, 3)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

export function TeamCrestBadge({
  teamName,
  badgeDataUrl,
  primaryHex,
  secondaryHex,
  kitPattern = "SOLID",
  size = "md",
}: {
  teamName: string;
  badgeDataUrl?: string | null;
  primaryHex: string;
  secondaryHex: string;
  kitPattern?: KitPattern;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
}) {
  const uid = useId().replace(/:/g, "");
  const dims =
    size === "xs"
      ? "h-6 w-6"
      : size === "sm"
      ? "h-9 w-9"
      : size === "md"
      ? "h-12 w-12"
      : size === "lg"
      ? "h-16 w-16"
      : "h-20 w-20";

  if (badgeDataUrl) {
    return (
      <div
        className={`${dims} relative flex shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-900/90 p-1 shadow-md ring-1 ring-white/15`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={badgeDataUrl}
          alt={`${teamName} crest`}
          className="h-full w-full object-contain"
        />
      </div>
    );
  }

  const initials = getInitials(teamName);
  const clipId = `crest-clip-${uid}`;

  return (
    <div className={`${dims} relative flex shrink-0 items-center justify-center`}>
      <svg viewBox="0 0 64 72" className="h-full w-full drop-shadow">
        <defs>
          <clipPath id={clipId}>
            <path d="M8 8 H56 V36 C56 52 32 64 32 64 C32 64 8 52 8 36 Z" />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="64" height="72" fill={primaryHex} />
          {kitPattern === "STRIPES" && (
            <>
              <rect x="14" y="0" width="9" height="72" fill={secondaryHex} />
              <rect x="28" y="0" width="8" height="72" fill={secondaryHex} />
              <rect x="41" y="0" width="9" height="72" fill={secondaryHex} />
            </>
          )}
          {kitPattern === "HOOPS" && (
            <>
              <rect x="0" y="14" width="64" height="9" fill={secondaryHex} />
              <rect x="0" y="30" width="64" height="9" fill={secondaryHex} />
              <rect x="0" y="46" width="64" height="9" fill={secondaryHex} />
            </>
          )}
          {kitPattern === "HALVES" && (
            <rect x="32" y="0" width="32" height="72" fill={secondaryHex} />
          )}
          <rect
            x="0"
            y="23"
            width="64"
            height="18"
            fill="rgba(2, 6, 23, 0.72)"
          />
        </g>

        <path
          d="M8 8 H56 V36 C56 52 32 64 32 64 C32 64 8 52 8 36 Z"
          fill="none"
          stroke={secondaryHex}
          strokeWidth="3"
        />

        <text
          x="32"
          y="36"
          textAnchor="middle"
          fill="#ffffff"
          fontSize={initials.length > 2 ? "12" : "14"}
          fontWeight="800"
          fontFamily="system-ui, sans-serif"
        >
          {initials}
        </text>
      </svg>
    </div>
  );
}

export function JerseyIcon({
  number,
  primaryHex,
  secondaryHex,
  kitPattern = "SOLID",
  size = "md",
}: {
  number?: number | string | null;
  primaryHex: string;
  secondaryHex: string;
  kitPattern?: KitPattern;
  size?: "sm" | "md" | "lg";
}) {
  const uid = useId().replace(/:/g, "");
  const dims =
    size === "sm" ? "h-10 w-10" : size === "md" ? "h-12 w-12" : "h-20 w-20";
  const clipId = `shirt-clip-${uid}`;
  const shirtPath =
    "M20 8 L26 12 C29 14 35 14 38 12 L44 8 L58 18 L51 30 L45 26 L45 58 L19 58 L19 26 L13 30 L6 18 Z";

  return (
    <div className={`${dims} relative flex shrink-0 items-center justify-center`}>
      <svg viewBox="0 0 64 64" className="h-full w-full drop-shadow">
        <defs>
          <clipPath id={clipId}>
            <path d={shirtPath} />
          </clipPath>
        </defs>

        <g clipPath={`url(#${clipId})`}>
          <rect x="0" y="0" width="64" height="64" fill={primaryHex} />

          {kitPattern === "STRIPES" && (
            <>
              <rect x="22" y="0" width="5" height="64" fill={secondaryHex} />
              <rect x="30" y="0" width="4" height="64" fill={secondaryHex} />
              <rect x="37" y="0" width="5" height="64" fill={secondaryHex} />
            </>
          )}

          {kitPattern === "HOOPS" && (
            <>
              <rect x="0" y="18" width="64" height="6" fill={secondaryHex} />
              <rect x="0" y="31" width="64" height="6" fill={secondaryHex} />
              <rect x="0" y="44" width="64" height="6" fill={secondaryHex} />
            </>
          )}

          {kitPattern === "HALVES" && (
            <rect x="32" y="0" width="32" height="64" fill={secondaryHex} />
          )}

          {/* Collar & sleeve cuffs */}
          <path
            d="M24 8 C28 15 36 15 40 8"
            fill="none"
            stroke={secondaryHex}
            strokeWidth="3"
          />
        </g>

        <path
          d={shirtPath}
          fill="none"
          stroke="rgba(255,255,255,0.28)"
          strokeWidth="1.6"
        />

        {number !== undefined && number !== null && (
          <>
            {kitPattern !== "SOLID" && (
              <circle cx="32" cy="35" r="10.5" fill="rgba(2, 6, 23, 0.72)" />
            )}
            <text
              x="32"
              y="39.5"
              textAnchor="middle"
              fill={kitPattern === "SOLID" ? secondaryHex : "#ffffff"}
              fontSize="14"
              fontWeight="900"
              fontFamily="system-ui, sans-serif"
            >
              {number}
            </text>
          </>
        )}
      </svg>
    </div>
  );
}
