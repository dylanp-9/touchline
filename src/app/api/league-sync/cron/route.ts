import crypto from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { executeRemoteSourcePull } from "@/lib/league-ingest-service";

export const dynamic = "force-dynamic";

function isAuthorizedCronRequest(req: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (!cronSecret) return false;

  const authHeader = req.headers.get("authorization") ?? "";
  const expected = `Bearer ${cronSecret}`;

  const actualBuf = Buffer.from(authHeader, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (actualBuf.length !== expectedBuf.length) return false;

  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/**
 * Automated daily sync endpoint (compatible with Vercel Hobby Cron Jobs & Supabase 7-day keep-alive).
 * Strictly requires `Authorization: Bearer ${process.env.CRON_SECRET}`.
 */
export async function GET(req: Request) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json(
      { ok: false, error: "Unauthorized cron request." },
      { status: 401 }
    );
  }

  // Always execute at least one lightweight DB query so daily Vercel Hobby crons
  // double as a Supabase free-tier 7-day inactivity keep-alive ping!
  const sources = await prisma.leagueDataSource.findMany({
    where: {
      autoSyncEnabled: true,
      OR: [{ sourceUrl: { not: null } }, { icalFeedUrl: { not: null } }],
    },
  });

  const now = Date.now();
  const outcomes: Array<{ sourceId: string; ok: boolean; message: string }> = [];

  for (const src of sources) {
    if (!src.sourceUrl?.trim() && !src.icalFeedUrl?.trim()) continue;
    const intervalMs = Math.max(1, src.syncIntervalHours) * 60 * 60 * 1000;
    const isStale =
      !src.lastSyncedAt || now - src.lastSyncedAt.getTime() >= intervalMs;

    if (!isStale) continue;

    const res = await executeRemoteSourcePull(src.id, "AUTO_REFRESH");
    outcomes.push({
      sourceId: src.id,
      ok: res.ok,
      message: res.message,
    });
  }

  return NextResponse.json({
    ok: true,
    checkedCount: sources.length,
    syncedCount: outcomes.length,
    outcomes,
  });
}
