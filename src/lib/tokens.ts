import crypto from "crypto";

export function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 42);
}

export function uniqueSlug(baseName: string): string {
  const base = slugify(baseName) || "team";
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base}-${suffix}`;
}

export function generateInviteToken(prefix = "inv"): string {
  return `${prefix}_${crypto.randomBytes(8).toString("hex")}`;
}

export function generateClaimCode(): string {
  return `clm_${crypto.randomBytes(6).toString("hex")}`;
}
