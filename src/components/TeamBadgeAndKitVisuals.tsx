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
  size = "md",
}: {
  teamName: string;
  badgeDataUrl?: string | null;
  primaryHex?: string;
  secondaryHex?: string;
  kitPattern?: KitPattern;
  size?: "xs" | "sm" | "md" | "lg" | "xl";
}) {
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

  const radius = size === "xs" ? "rounded-lg" : "rounded-2xl";
  const src = badgeDataUrl || "/touchline-logo.png";

  return (
    <div
      className={`${dims} ${radius} relative flex shrink-0 items-center justify-center overflow-hidden bg-slate-900/90 p-0.5 shadow-md ring-1 ring-white/15`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={badgeDataUrl ? `${teamName} crest` : `${teamName} emblem`}
        className="h-full w-full rounded-[inherit] object-contain"
      />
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
