import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { requireUser } from "@/lib/auth";
import { getUserAccessibleTeams } from "@/lib/queries";
import { AppShell } from "@/components/AppShell";
import { AccountSettingsForm } from "@/components/PasswordResetForms";

export default async function AccountPage() {
  const user = await requireUser("/account");
  const navTeams = await getUserAccessibleTeams(user.id);

  return (
    <AppShell user={user} teams={navTeams}>
      <div className="mx-auto mb-4 max-w-xl">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
        <h1 className="mt-2 text-2xl font-extrabold text-white sm:text-3xl">
          Account, Nickname &amp; Password
        </h1>
      </div>

      <AccountSettingsForm
        user={{
          name: user.name,
          nickname: user.nickname ?? null,
          email: user.email,
        }}
      />
    </AppShell>
  );
}
