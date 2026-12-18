import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const sessionUser = await getCurrentUser();
  if (!sessionUser) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  const profile = await prisma.user.findUnique({
    where: { id: sessionUser.id },
    select: {
      id: true,
      name: true,
      nickname: true,
      email: true,
      createdAt: true,
    },
  });

  if (!profile) {
    return NextResponse.json({ error: "Account not found." }, { status: 404 });
  }

  const [clubMemberships, squadProfiles, motmVotesCast] = await Promise.all([
    prisma.clubMembership.findMany({
      where: { userId: profile.id },
      select: {
        id: true,
        isAdmin: true,
        createdAt: true,
        club: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.squadMember.findMany({
      where: { userId: profile.id },
      select: {
        id: true,
        teamId: true,
        displayName: true,
        nickname: true,
        email: true,
        phone: true,
        shirtNumber: true,
        preferredGroup: true,
        preferredSlot: true,
        role: true,
        isTreasurer: true,
        isFineMaster: true,
        memberType: true,
        claimStatus: true,
        isActive: true,
        createdAt: true,
        team: {
          select: {
            id: true,
            name: true,
            slug: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.motmVote.findMany({
      where: { voterUserId: profile.id },
      select: {
        id: true,
        fixtureId: true,
        candidateMemberId: true,
        createdAt: true,
        fixture: {
          select: {
            opponent: true,
            kickoffAt: true,
          },
        },
        candidate: {
          select: {
            displayName: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const squadMemberIds = squadProfiles.map((p) => p.id);

  const [availabilities, appearances, ledgerEntries] =
    squadMemberIds.length > 0
      ? await Promise.all([
          prisma.availability.findMany({
            where: { squadMemberId: { in: squadMemberIds } },
            select: {
              id: true,
              fixtureId: true,
              squadMemberId: true,
              status: true,
              note: true,
              updatedAt: true,
              fixture: {
                select: {
                  opponent: true,
                  kickoffAt: true,
                  venueType: true,
                },
              },
            },
            orderBy: { updatedAt: "desc" },
          }),
          prisma.appearanceStat.findMany({
            where: { squadMemberId: { in: squadMemberIds } },
            select: {
              id: true,
              fixtureId: true,
              squadMemberId: true,
              appearanceType: true,
              startingSlot: true,
              positionGroup: true,
              minutesPlayed: true,
              goals: true,
              assists: true,
              cleanSheet: true,
              yellowCards: true,
              redCards: true,
              sinBins: true,
              isMotm: true,
              updatedAt: true,
              fixture: {
                select: {
                  opponent: true,
                  kickoffAt: true,
                },
              },
            },
            orderBy: { updatedAt: "desc" },
          }),
          prisma.ledgerEntry.findMany({
            where: { squadMemberId: { in: squadMemberIds } },
            select: {
              id: true,
              teamId: true,
              squadMemberId: true,
              fixtureId: true,
              kind: true,
              category: true,
              status: true,
              amountPence: true,
              title: true,
              note: true,
              paymentProvider: true,
              occurredAt: true,
              createdAt: true,
            },
            orderBy: { occurredAt: "desc" },
          }),
        ])
      : [[], [], []];

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    schemaVersion: "1.0",
    profile,
    clubMemberships,
    squadProfiles,
    availabilities,
    appearances,
    motmVotesCast,
    ledgerEntries,
  };

  return new NextResponse(JSON.stringify(exportPayload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="touchline-my-data.json"',
      "Cache-Control": "no-store",
    },
  });
}
