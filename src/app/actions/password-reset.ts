"use server";

import crypto from "crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  createSessionCookie,
  hashPassword,
  normalizeEmail,
  requireUser,
  verifyPassword,
} from "@/lib/auth";
import {
  getUserTeamAccess,
  verifyMemberBelongsToTeam,
} from "@/lib/permissions";
import { normalizeNickname } from "@/lib/names";

function hashResetToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

async function resolveAppOrigin(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) return configured;

  const hdrs = await headers();
  const host = hdrs.get("x-forwarded-host") ?? hdrs.get("host");
  const proto = hdrs.get("x-forwarded-proto") ?? "https";
  if (host) {
    return `${host.startsWith("localhost") ? "http" : proto}://${host}`;
  }
  return "http://localhost:3000";
}

export async function requestPasswordResetAction(
  _prevState: {
    error?: string;
    success?: string;
    devResetPath?: string;
  } | null,
  formData: FormData
): Promise<{
  error?: string;
  success?: string;
  devResetPath?: string;
}> {
  const rawEmail = String(formData.get("email") ?? "").trim();
  if (!rawEmail) {
    return { error: "Please enter your email address." };
  }

  const email = normalizeEmail(rawEmail);
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true },
  });

  const resendKey = process.env.RESEND_API_KEY?.trim();
  let devResetPath: string | undefined;

  if (user) {
    const rawToken = crypto.randomBytes(24).toString("hex");
    const tokenHash = hashResetToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

    await prisma.user.update({
      where: { id: user.id },
      data: {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: expiresAt,
      },
    });

    const resetPath = `/reset-password?token=${rawToken}`;
    const resetUrl = `${await resolveAppOrigin()}${resetPath}`;

    if (resendKey) {
      const fromAddr =
        process.env.EMAIL_FROM?.trim() || "Touchline <onboarding@resend.dev>";
      try {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${resendKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            from: fromAddr,
            to: [user.email],
            subject: "Reset your Touchline password",
            html: `<p>Hi ${user.name},</p><p>Click the link below to choose a new Touchline password (valid for 1 hour):</p><p><a href="${resetUrl}">${resetUrl}</a></p><p>If you didn't request this, you can safely ignore this email.</p>`,
          }),
        });
      } catch {
        // Ignore external delivery errors to avoid leaking account existence
      }
    } else if (process.env.NODE_ENV !== "production") {
      devResetPath = resetPath;
    }
  }

  if (resendKey) {
    return {
      success:
        "If an account exists for that email, a password reset link has been sent.",
    };
  }

  return {
    success:
      "Reset request recorded. If email delivery isn't configured for your club yet, ask your Team Manager to tap 'Copy Password Reset Link' next to your name on the Squad page and send it to you on WhatsApp.",
    ...(devResetPath ? { devResetPath } : {}),
  };
}

export async function completePasswordResetAction(
  _prevState: { error?: string } | null,
  formData: FormData
) {
  const rawToken = String(formData.get("token") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!rawToken) {
    return { error: "Missing or invalid password reset token." };
  }
  if (password.length < 6) {
    return { error: "New password must be at least 6 characters." };
  }
  if (password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  const tokenHash = hashResetToken(rawToken);
  const user = await prisma.user.findFirst({
    where: {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: { gt: new Date() },
    },
    select: { id: true },
  });

  if (!user) {
    return {
      error:
        "This password reset link is invalid or has expired. Request a new link or ask your manager for a fresh reset link.",
    };
  }

  const passwordHash = await hashPassword(password);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    },
  });

  await createSessionCookie(user.id);
  redirect("/dashboard");
}

export async function generatePlayerPasswordResetLinkAction(
  teamId: string,
  memberId: string
): Promise<{ resetPath?: string; error?: string }> {
  const user = await requireUser();
  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return { error: "Only team managers can issue password reset links." };
  }

  const member = await verifyMemberBelongsToTeam(memberId, teamId);
  if (!member || !member.userId) {
    return { error: "This squad profile does not have a linked user login." };
  }

  const rawToken = crypto.randomBytes(24).toString("hex");
  const tokenHash = hashResetToken(rawToken);
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours for WhatsApp share

  await prisma.user.update({
    where: { id: member.userId },
    data: {
      passwordResetTokenHash: tokenHash,
      passwordResetExpiresAt: expiresAt,
    },
  });

  return { resetPath: `/reset-password?token=${rawToken}` };
}

export async function updateOwnAccountAction(
  _prevState: { error?: string; success?: string } | null,
  formData: FormData
): Promise<{ error?: string; success?: string }> {
  const user = await requireUser("/account");
  const mode = String(formData.get("mode") ?? "profile");

  if (mode === "profile") {
    const name = String(formData.get("name") ?? "").trim();
    const nickname = normalizeNickname(formData.get("nickname"));
    if (!name) {
      return { error: "Full name cannot be empty." };
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { name, nickname },
      }),
      prisma.squadMember.updateMany({
        where: { userId: user.id },
        data: { nickname },
      }),
    ]);

    revalidatePath("/account");
    revalidatePath("/dashboard");
    return { success: "Profile and nickname updated!" };
  }

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const newPassword = String(formData.get("newPassword") ?? "");
  const confirmPassword = String(formData.get("confirmPassword") ?? "");

  if (!currentPassword || !newPassword) {
    return { error: "Please enter your current password and a new password." };
  }
  if (newPassword.length < 6) {
    return { error: "New password must be at least 6 characters." };
  }
  if (newPassword !== confirmPassword) {
    return { error: "New passwords do not match." };
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!dbUser || !(await verifyPassword(currentPassword, dbUser.passwordHash))) {
    return { error: "Current password is incorrect." };
  }

  const nextHash = await hashPassword(newPassword);
  await prisma.user.update({
    where: { id: user.id },
    data: {
      passwordHash: nextHash,
      passwordResetTokenHash: null,
      passwordResetExpiresAt: null,
    },
  });

  return { success: "Password updated!" };
}
