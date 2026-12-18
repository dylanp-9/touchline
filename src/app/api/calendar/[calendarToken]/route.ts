import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { isSmallSidedFormat } from "@/lib/formats";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import type { MatchFormat } from "@prisma/client";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

function getCalendarDurationMins(format: MatchFormat): number {
  switch (format) {
    case "FIVE_A_SIDE":
    case "SIX_A_SIDE":
      return 40;
    case "SEVEN_A_SIDE":
      return 50;
    case "NINE_A_SIDE":
      return 80;
    case "ELEVEN_A_SIDE":
    default:
      return 105;
  }
}

function formatIcsUtc(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return (
    date.getUTCFullYear().toString() +
    pad(date.getUTCMonth() + 1) +
    pad(date.getUTCDate()) +
    "T" +
    pad(date.getUTCHours()) +
    pad(date.getUTCMinutes()) +
    pad(date.getUTCSeconds()) +
    "Z"
  );
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ calendarToken: string }> }
) {
  const ipLimit = checkRateLimit({
    namespace: "calendar-feed-ip",
    identifier: getClientIp(request),
    limit: 60,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many calendar requests. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    );
  }

  const { calendarToken } = await context.params;
  if (!calendarToken || calendarToken.length < 8) {
    return new NextResponse("Invalid calendar token.", { status: 400 });
  }

  const team = await prisma.team.findUnique({
    where: { calendarToken },
    include: {
      seasons: {
        include: {
          competitions: {
            include: {
              fixtures: {
                where: {
                  status: { not: "POSTPONED" },
                },
                orderBy: { kickoffAt: "asc" },
              },
            },
          },
        },
      },
    },
  });

  if (!team) {
    return new NextResponse("Calendar feed not found.", { status: 404 });
  }

  const origin =
    request.nextUrl.origin ||
    process.env.NEXT_PUBLIC_APP_URL ||
    "http://localhost:3000";
  const smallSided = isSmallSidedFormat(team.format);
  const durationMins = getCalendarDurationMins(team.format);
  const nowStamp = formatIcsUtc(new Date());

  const allFixtures = team.seasons
    .flatMap((s) =>
      s.competitions.flatMap((c) =>
        c.fixtures.map((f) => ({
          ...f,
          competitionName: c.name,
        }))
      )
    )
    .sort((a, b) => a.kickoffAt.getTime() - b.kickoffAt.getTime());

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Touchline//Matchday Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeIcsText(`${team.name} Fixtures`)}`,
  ];

  for (const fix of allFixtures) {
    const start = fix.kickoffAt;
    const end = new Date(start.getTime() + durationMins * 60 * 1000);
    const venueTypeLabel =
      fix.venueType === "HOME"
        ? "Home"
        : fix.venueType === "AWAY"
        ? "Away"
        : "Neutral";

    const summary = smallSided
      ? `${team.name} vs ${fix.opponent}`
      : `${team.name} vs ${fix.opponent} (${venueTypeLabel})`;

    const location =
      fix.venueName?.trim() ||
      (fix.venueType === "HOME" ? team.homeVenue?.trim() ?? "" : "");

    const fixtureUrl = `${origin}/teams/${team.slug}/fixtures/${fix.id}`;
    const descParts = [
      `Competition: ${fix.competitionName}`,
      ...(fix.notes?.trim() ? [`Notes: ${fix.notes.trim()}`] : []),
      `Matchday & RSVP: ${fixtureUrl}`,
    ];

    lines.push("BEGIN:VEVENT");
    lines.push(`UID:fixture-${fix.id}@touchline`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART:${formatIcsUtc(start)}`);
    lines.push(`DTEND:${formatIcsUtc(end)}`);
    lines.push(`SUMMARY:${escapeIcsText(summary)}`);
    if (location) {
      lines.push(`LOCATION:${escapeIcsText(location)}`);
    }
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join("\n"))}`);
    lines.push(`URL:${fixtureUrl}`);
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");

  const body = `${lines.join("\r\n")}\r\n`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="touchline-fixtures.ics"',
      "Cache-Control": "no-cache, max-age=0, must-revalidate",
    },
  });
}
