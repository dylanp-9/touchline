import { NextRequest, NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserTeamAccess } from "@/lib/permissions";
import { penceToInputPounds } from "@/lib/money";
import { getPrimaryPlayerName } from "@/lib/names";

function escapeCsvCell(value: string | null | undefined): string {
  const str = value ?? "";
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ teamSlug: string }> }
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { teamSlug } = await context.params;
  const scopeParam = request.nextUrl.searchParams.get("scope");
  const scope = scopeParam === "club" ? "club" : "team";

  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    select: {
      id: true,
      slug: true,
      name: true,
      clubId: true,
      club: { select: { name: true } },
    },
  });

  if (!team) {
    return NextResponse.json({ error: "Team not found" }, { status: 404 });
  }

  const access = await getUserTeamAccess(user.id, team.id);
  if (!access || access.isPendingApproval || !access.isTreasurer) {
    return NextResponse.json(
      { error: "Treasurer or Manager access required" },
      { status: 403 }
    );
  }

  let targetTeamIds: string[] = [team.id];

  if (scope === "club") {
    const clubTeams = await prisma.team.findMany({
      where: { clubId: team.clubId },
      select: { id: true },
      orderBy: { name: "asc" },
    });

    if (access.isClubOwnerOrAdmin) {
      targetTeamIds = clubTeams.map((t) => t.id);
    } else {
      const siblingAccess = await Promise.all(
        clubTeams.map(async (t) => ({
          id: t.id,
          access:
            t.id === team.id
              ? access
              : await getUserTeamAccess(user.id, t.id),
        }))
      );
      targetTeamIds = siblingAccess
        .filter((s) => s.access && !s.access.isPendingApproval && s.access.isTreasurer)
        .map((s) => s.id);
    }

    if (targetTeamIds.length < 2) {
      return NextResponse.json(
        { error: "Club export requires treasurer access to multiple squads in this club" },
        { status: 403 }
      );
    }
  }

  const entries = await prisma.ledgerEntry.findMany({
    where: { teamId: { in: targetTeamIds } },
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    include: {
      team: { select: { name: true } },
      squadMember: { select: { displayName: true, nickname: true } },
      fixture: { select: { opponent: true, kickoffAt: true } },
    },
  });

  const headers = [
    "Date",
    "Team",
    "Player",
    "Kind",
    "Category",
    "Status",
    "Amount (£)",
    "Fixture",
    "Description",
    "Reference",
  ];

  const rows: string[] = [headers.map(escapeCsvCell).join(",")];

  for (const entry of entries) {
    const dateStr = entry.occurredAt.toISOString().slice(0, 10);
    const playerName = entry.squadMember
      ? getPrimaryPlayerName(
          entry.squadMember.displayName,
          entry.squadMember.nickname
        )
      : "Club Team Pot";
    const fixtureLabel = entry.fixture
      ? `vs ${entry.fixture.opponent} (${entry.fixture.kickoffAt
          .toISOString()
          .slice(0, 10)})`
      : "";
    const descriptionParts = [
      entry.title,
      entry.note,
      entry.voidReason ? `Void reason: ${entry.voidReason}` : null,
    ].filter((part): part is string => Boolean(part && part.trim()));

    const row = [
      dateStr,
      entry.team.name,
      playerName,
      entry.kind,
      entry.category,
      entry.status,
      penceToInputPounds(entry.amountPence),
      fixtureLabel,
      descriptionParts.join(" — "),
      entry.paymentReference ?? "",
    ];

    rows.push(row.map(escapeCsvCell).join(","));
  }

  const csvBody = "\uFEFF" + rows.join("\r\n") + "\r\n";
  const safeSlug = team.slug.replace(/[^a-z0-9-_]/gi, "-").toLowerCase();
  const todayStr = new Date().toISOString().slice(0, 10);
  const filename =
    scope === "club"
      ? `touchline-ledger-${safeSlug}-club-${todayStr}.csv`
      : `touchline-ledger-${safeSlug}-${todayStr}.csv`;

  return new NextResponse(csvBody, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
