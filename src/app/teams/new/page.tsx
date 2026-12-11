import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { CreateTeamWizard } from "@/components/CreateTeamWizard";

export default async function NewTeamPage() {
  const user = await requireUser("/teams/new");
  const navTeams = await getUserAccessibleTeams(user.id);

  const manageableClubs = await prisma.club.findMany({
    where: {
      OR: [
        { ownerId: user.id },
        { memberships: { some: { userId: user.id, isAdmin: true } } },
      ],
    },
    select: {
      id: true,
      name: true,
      shortName: true,
    },
    orderBy: { createdAt: "asc" },
  });

  return (
    <AppShell user={user} teams={navTeams}>
      <CreateTeamWizard existingClubs={manageableClubs} />
    </AppShell>
  );
}
