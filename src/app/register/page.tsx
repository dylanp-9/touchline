import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthBackLink, RegisterForm } from "@/components/AuthForm";

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const user = await getCurrentUser();
  if (user) {
    redirect(next && next.startsWith("/") ? next : "/dashboard");
  }

  return (
    <div className="flex min-h-screen flex-col justify-center bg-[#050507] px-4 py-12">
      <AuthBackLink />
      <RegisterForm nextPath={next || "/dashboard"} />
    </div>
  );
}
