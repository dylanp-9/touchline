import { prisma } from "@/lib/prisma";
import type { NavTeamSummary } from "@/components/AppShell";

export async function getUserAccessibleTeams(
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
    include: {
      club: { select: { name: true } },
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
    badgeDataUrl: t.badgeDataUrl,
    clubName: t.club.name,
  }));
}
