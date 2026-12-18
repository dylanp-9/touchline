import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  matchesOurTeam,
  normalizeName,
  parseMultiTableWebPage,
  type ParsedDivisionResultRow,
  type ParsedFixtureRow,
  type ParsedStandingRow,
} from "@/lib/league-sync";
import { persistLeagueSyncBundle } from "@/lib/league-ingest-service";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: Request) {
  try {
    const ipLimit = checkRateLimit({
      namespace: "league-sync-ingest-ip",
      identifier: getClientIp(req),
      limit: 30,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many sync requests. Please try again later." },
        {
          status: 429,
          headers: {
            ...CORS_HEADERS,
            "Retry-After": String(ipLimit.retryAfterSeconds),
          },
        }
      );
    }

    const body = await req.json().catch(() => ({}));
    const authHeader = req.headers.get("authorization") ?? "";
    const bearerKey = authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : "";
    const apiKey = String(bearerKey || body.apiKey || "").trim();

    if (!apiKey || !apiKey.startsWith("lsync_")) {
      return NextResponse.json(
        { error: "Missing or invalid League Sync API Key (lsync_...)." },
        { status: 401, headers: CORS_HEADERS }
      );
    }

    const keyLimit = checkRateLimit({
      namespace: "league-sync-ingest-key",
      identifier: apiKey,
      limit: 30,
      windowMs: FIFTEEN_MINUTES_MS,
    });
    if (!keyLimit.allowed) {
      return NextResponse.json(
        { error: "Too many sync requests for this API key. Please try again later." },
        {
          status: 429,
          headers: {
            ...CORS_HEADERS,
            "Retry-After": String(keyLimit.retryAfterSeconds),
          },
        }
      );
    }

    const source = await prisma.leagueDataSource.findUnique({
      where: { syncApiKey: apiKey },
      include: {
        team: { include: { club: true } },
        competition: true,
      },
    });

    if (!source) {
      return NextResponse.json(
        { error: "Unknown or rotated League Sync API Key." },
        { status: 403, headers: CORS_HEADERS }
      );
    }

    const aliases = [
      source.teamAlias,
      source.competition.externalTeamAlias,
      source.team.name,
      source.team.club.name,
    ].filter((x): x is string => Boolean(x));

    let standings: ParsedStandingRow[] = [];
    let fixtures: ParsedFixtureRow[] = [];
    let results: ParsedDivisionResultRow[] = [];
    let triggerType: "BOOKMARKLET" | "PARTNER_WEBHOOK" = "PARTNER_WEBHOOK";

    // Mode A: 1-Click Browser Bookmarklet DOM HTML Push
    if (typeof body.rawHtml === "string" && body.rawHtml.trim()) {
      triggerType = "BOOKMARKLET";
      const parsed = parseMultiTableWebPage(body.rawHtml, aliases);
      standings = parsed.standings;
      fixtures = parsed.fixtures;
      results = parsed.results;
    }

    // Mode B: Structured Partner Webhook JSON ({ standings, fixtures, results })
    if (Array.isArray(body.standings)) {
      standings = body.standings.map(
        (r: Record<string, unknown>, idx: number): ParsedStandingRow => {
          const teamName = String(r.teamName ?? r.team ?? "Team").trim();
          const gf = Number(r.goalsFor ?? r.gf ?? 0) || 0;
          const ga = Number(r.goalsAgainst ?? r.ga ?? 0) || 0;
          return {
            position: Number(r.position ?? r.pos ?? idx + 1) || idx + 1,
            teamName,
            isOurTeam:
              typeof r.isOurTeam === "boolean"
                ? r.isOurTeam
                : matchesOurTeam(teamName, aliases),
            played: Number(r.played ?? r.p ?? 0) || 0,
            won: Number(r.won ?? r.w ?? 0) || 0,
            drawn: Number(r.drawn ?? r.d ?? 0) || 0,
            lost: Number(r.lost ?? r.l ?? 0) || 0,
            goalsFor: gf,
            goalsAgainst: ga,
            goalDiff: Number(r.goalDiff ?? r.gd ?? gf - ga) || gf - ga,
            points: Number(r.points ?? r.pts ?? 0) || 0,
            form: r.form ? String(r.form).toUpperCase().slice(0, 5) : null,
          };
        }
      );
    }

    if (Array.isArray(body.fixtures)) {
      for (const fx of body.fixtures as Array<Record<string, unknown>>) {
        const dt = new Date(String(fx.kickoffAt ?? fx.kickoffIso ?? fx.date ?? ""));
        const opponent = String(fx.opponent ?? "").trim();
        if (Number.isNaN(dt.getTime()) || !opponent) continue;
        const venueType =
          fx.venueType === "AWAY"
            ? "AWAY"
            : fx.venueType === "NEUTRAL"
            ? "NEUTRAL"
            : "HOME";
        fixtures.push({
          kickoffIso: dt.toISOString(),
          kickoffDisplay: dt.toLocaleDateString("en-GB"),
          opponent,
          venueType,
          venueName: fx.venueName ? String(fx.venueName) : null,
          externalFixtureKey: String(
            fx.externalFixtureKey ??
              `api_${dt.toISOString().slice(0, 10)}_${normalizeName(opponent)}`
          ),
        });
      }
    }

    if (Array.isArray(body.results)) {
      for (const rs of body.results as Array<Record<string, unknown>>) {
        const homeTeam = String(rs.homeTeam ?? "").trim();
        const awayTeam = String(rs.awayTeam ?? "").trim();
        if (!homeTeam || !awayTeam) continue;
        const homeGoals = Number(rs.homeGoals ?? 0) || 0;
        const awayGoals = Number(rs.awayGoals ?? 0) || 0;
        const dateLabel = rs.dateLabel ? String(rs.dateLabel) : null;
        results.push({
          dateLabel,
          playedIso: null,
          homeTeam,
          awayTeam,
          homeGoals,
          awayGoals,
          involvesOurTeam:
            matchesOurTeam(homeTeam, aliases) ||
            matchesOurTeam(awayTeam, aliases),
          externalKey: String(
            rs.externalKey ??
              `api_res_${dateLabel ?? "d"}_${normalizeName(
                homeTeam
              )}_${homeGoals}_${awayGoals}_${normalizeName(awayTeam)}`
          ),
        });
      }
    }

    if (
      standings.length === 0 &&
      fixtures.length === 0 &&
      results.length === 0
    ) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "No standings, fixtures, or results rows were detected in payload.",
        },
        { status: 422, headers: CORS_HEADERS }
      );
    }

    const saved = await persistLeagueSyncBundle({
      teamId: source.teamId,
      competitionId: source.competitionId,
      provider:
        triggerType === "PARTNER_WEBHOOK" ? "PARTNER_API" : source.provider,
      triggerType,
      standings,
      fixtures,
      results,
    });

    return NextResponse.json(
      {
        ok: true,
        team: source.team.name,
        competition: source.competition.name,
        ...saved,
      },
      { status: 200, headers: CORS_HEADERS }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Ingest failed.",
      },
      { status: 500, headers: CORS_HEADERS }
    );
  }
}
