import { cache } from "react";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

const SESSION_COOKIE = "touchline_session";
const DEV_FALLBACK_SECRET =
  "touchline-local-dev-secret-change-in-production-2026";

function getSecretKey(): Uint8Array {
  const rawSecret = process.env.SESSION_SECRET?.trim();

  if (process.env.NODE_ENV === "production") {
    if (
      !rawSecret ||
      rawSecret === DEV_FALLBACK_SECRET ||
      rawSecret.length < 32
    ) {
      throw new Error(
        "FATAL: SESSION_SECRET must be configured to a strong random secret (>= 32 characters) in production."
      );
    }
    return new TextEncoder().encode(rawSecret);
  }

  return new TextEncoder().encode(rawSecret || DEV_FALLBACK_SECRET);
}

export function sanitizeRedirectPath(nextPath?: string | null): string {
  if (!nextPath) return "/dashboard";
  const trimmed = nextPath.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }
  return "/dashboard";
}

/**
 * Always normalize emails to trimmed lowercase on read/write so unique lookups work
 * identically across SQLite and PostgreSQL without engine-specific flags.
 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(
  password: string,
  hash: string
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function createSessionCookie(userId: string) {
  const token = await new SignJWT({ sub: userId })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(getSecretKey());

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export const getCurrentUser = cache(async function getCurrentUser() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const { payload } = await jwtVerify(token, getSecretKey());
    if (!payload.sub) return null;

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        id: true,
        email: true,
        name: true,
        nickname: true,
        phone: true,
      },
    });
    return user;
  } catch (err) {
    if (
      process.env.NODE_ENV === "production" &&
      err instanceof Error &&
      err.message.startsWith("FATAL:")
    ) {
      throw err;
    }
    return null;
  }
});

export async function requireUser(nextPath?: string) {
  const user = await getCurrentUser();
  if (!user) {
    const safeNext = nextPath ? sanitizeRedirectPath(nextPath) : null;
    const target = safeNext
      ? `/login?next=${encodeURIComponent(safeNext)}`
      : "/login";
    redirect(target);
  }
  return user;
}
