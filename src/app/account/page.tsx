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
      <div className="mx-auto mb-6 max-w-xl">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-400 transition hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Dashboard
        </Link>
        <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-500">
          Account Settings
        </p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Profile, Security &amp; Privacy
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
