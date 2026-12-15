import { cache } from "react";
import { prisma } from "@/lib/prisma";
import type { NavTeamSummary } from "@/components/AppShell";

export const getUserAccessibleTeams = cache(async function getUserAccessibleTeams(
  userId: string
): Promise<NavTeamSummary[]> {
  const teams = await prisma.team.findMany({
    where: {
      OR: [
        { club: { ownerId: userId } },
        { club: { memberships: { some: { userId, isAdmin: true } } } },
        { squad: { some: { userId } } },
      ],
    },
    select: {
      id: true,
      name: true,
      slug: true,
      format: true,
      primaryKitHex: true,
      secondaryKitHex: true,
      kitPattern: true,
      badgeDataUrl: true,
      club: { select: { name: true, badgeDataUrl: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return teams.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    format: t.format,
    primaryKitHex: t.primaryKitHex,
    secondaryKitHex: t.secondaryKitHex,
    kitPattern: t.kitPattern,
    badgeDataUrl: t.badgeDataUrl ?? t.club.badgeDataUrl ?? null,
    clubName: t.club.name,
  }));
});
