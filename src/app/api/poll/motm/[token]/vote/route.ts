import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const VOTER_COOKIE_NAME = "touchline_motm_voter";
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;
const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const ipLimit = checkRateLimit({
    namespace: "motm-vote-ip",
    identifier: getClientIp(request),
    limit: 15,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!ipLimit.allowed) {
    return NextResponse.json(
      { error: "Too many votes submitted. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    );
  }
  const { token } = await context.params;
  if (!token || token.length < 8) {
    return NextResponse.json({ error: "Invalid poll link." }, { status: 400 });
  }

  let body: { candidateMemberId?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid request body." },
      { status: 400 }
    );
  }

  const candidateMemberId =
    typeof body.candidateMemberId === "string"
      ? body.candidateMemberId.trim()
      : "";
  if (!candidateMemberId) {
    return NextResponse.json(
      { error: "Please select a player to vote for." },
      { status: 400 }
    );
  }

  const fixture = await prisma.fixture.findUnique({
    where: { motmPollToken: token },
    include: {
      appearances: {
        where: { appearanceType: { in: ["STARTER", "SUB_PLAYED"] } },
        select: { squadMemberId: true },
      },
      selections: {
        where: { isSelected: true },
        select: { squadMemberId: true },
      },
    },
  });

  if (!fixture) {
    return NextResponse.json(
      { error: "MOTM poll not found." },
      { status: 404 }
    );
  }

  const isEffectivelyOpen =
    fixture.motmPollOpen &&
    (!fixture.motmPollClosesAt || fixture.motmPollClosesAt >= new Date());

  if (!isEffectivelyOpen) {
    return NextResponse.json(
      { error: "The MOTM voting window has closed." },
      { status: 400 }
    );
  }

  const eligibleIds =
    fixture.appearances.length > 0
      ? new Set(fixture.appearances.map((a) => a.squadMemberId))
      : new Set(fixture.selections.map((s) => s.squadMemberId));

  if (eligibleIds.size === 0 || !eligibleIds.has(candidateMemberId)) {
    return NextResponse.json(
      { error: "Only players who appeared in this match are eligible for MOTM." },
      { status: 400 }
    );
  }

  const existingCookie = request.cookies.get(VOTER_COOKIE_NAME)?.value?.trim();
  const anonymousVoterId = existingCookie || crypto.randomUUID();

  await prisma.motmVote.upsert({
    where: {
      fixtureId_anonymousVoterId: {
        fixtureId: fixture.id,
        anonymousVoterId,
      },
    },
    update: { candidateMemberId },
    create: {
      fixtureId: fixture.id,
      anonymousVoterId,
      candidateMemberId,
    },
  });

  const totalVotes = await prisma.motmVote.count({
    where: { fixtureId: fixture.id },
  });

  const response = NextResponse.json({
    ok: true,
    candidateMemberId,
    totalVotes,
  });

  response.cookies.set(VOTER_COOKIE_NAME, anonymousVoterId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: ONE_YEAR_SECONDS,
    path: "/",
  });

  return response;
}
