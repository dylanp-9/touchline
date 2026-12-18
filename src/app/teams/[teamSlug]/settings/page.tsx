import { notFound, redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getUserAccessibleTeams } from "@/lib/queries";
import { getUserTeamAccess } from "@/lib/permissions";
import { AppShell } from "@/components/AppShell";
import { TeamSettingsForm } from "@/components/TeamSettingsForm";

export default async function TeamSettingsPage({
  params,
}: {
  params: Promise<{ teamSlug: string }>;
}) {
  const { teamSlug } = await params;
  const user = await requireUser(`/teams/${teamSlug}/settings`);

  const team = await prisma.team.findUnique({
    where: { slug: teamSlug },
    include: {
      club: {
        select: { ownerId: true },
      },
      fineTariffs: {
        where: { isNoShowDefault: true },
        take: 1,
      },
    },
  });

  if (!team) {
    notFound();
  }

  const [access, navTeams] = await Promise.all([
    getUserTeamAccess(user.id, team.id),
    getUserAccessibleTeams(user.id),
  ]);
  if (!access) {
    redirect("/dashboard");
  }
  if (access.isPendingApproval) {
    redirect(`/teams/${team.slug}?claimed=pending`);
  }

  return (
    <AppShell
      user={user}
      teams={navTeams}
      activeTeamSlug={team.slug}
      activeTab="settings"
    >
      <TeamSettingsForm
        team={{
          ...team,
          noShowFinePence: team.fineTariffs[0]?.amountPence ?? 0,
        }}
        canManage={access.isManager}
        isClubOwner={team.club.ownerId === user.id}
      />
    </AppShell>
  );
}
