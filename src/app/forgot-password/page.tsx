import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { ForgotPasswordForm } from "@/components/PasswordResetForms";

export default function ForgotPasswordPage() {
  return (
    <div className="flex min-h-screen flex-col justify-center px-4 py-12">
      <div className="mx-auto mb-6 w-full max-w-md">
        <Link
          href="/login"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to sign in
        </Link>
      </div>
      <ForgotPasswordForm />
    </div>
  );
}
