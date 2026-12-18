import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getUserTeamAccess } from "@/lib/permissions";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export type ScreenshotImportMode = "league_table" | "fixtures" | "results";

export interface ScreenshotLeagueTableRow {
  teamName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  form: string | null;
}

export interface ScreenshotFixtureRow {
  date: string;
  time: string;
  opponent: string;
  isHome: boolean;
  competition: string;
}

export interface ScreenshotResultRow {
  date: string;
  opponent: string;
  ourGoals: number;
  theirGoals: number;
  isHome: boolean;
  competition: string;
}

const ALLOWED_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

const ALLOWED_MODES = new Set<ScreenshotImportMode>([
  "league_table",
  "fixtures",
  "results",
]);

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

function normalizeMimeType(raw: string | null | undefined): string {
  const lower = (raw ?? "").trim().toLowerCase();
  if (lower === "image/jpg") return "image/jpeg";
  return lower;
}

/**
 * Strips club badge initials, rank prefixes, and trailing form dots/strings
 * while keeping legitimate club prefixes like FC, AFC, AC, AS, St, etc.
 */
function cleanTeamName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  let s = raw
    // Remove bullet / dot / circle / square form glyphs anywhere
    .replace(/[●○•·▪■◆◇□☐☑✓✗✕✖⬤🟡🟢🔴⚪⚫]/g, " ")
    // Remove bracketed badge initials at start, e.g. "[OR] " or "(CA) "
    .replace(/^\s*[\[(][A-Z0-9]{1,3}[\])]\s*/i, "")
    // Remove leading rank numbers like "1. " or "01 "
    .replace(/^\s*\d{1,2}\s*[.)-]?\s+/, "")
    .replace(/\s+/g, " ")
    .trim();

  // Strip trailing standalone W/D/L form sequences (e.g. "W W D L W" or "WWDLW")
  s = s.replace(/\s+(?:[WDL]\s+){2,}[WDL]\s*$/i, "").trim();
  s = s.replace(/\s+[WDL]{4,6}\s*$/, "").trim();

  // Strip trailing hyphenated form/stat artifacts
  s = s.replace(/\s*[-–|]+\s*$/, "").trim();

  return s;
}

function toInt(val: unknown, fallback = 0): number {
  if (typeof val === "number" && Number.isFinite(val)) {
    return Math.trunc(val);
  }
  if (typeof val === "string") {
    const cleaned = val.replace(/[+,]/g, "").trim();
    const parsed = parseInt(cleaned, 10);
    if (Number.isFinite(parsed)) return parsed;
  }
  return fallback;
}

function toBool(val: unknown, fallback = true): boolean {
  if (typeof val === "boolean") return val;
  if (typeof val === "string") {
    const lower = val.trim().toLowerCase();
    if (["true", "home", "h", "1", "yes"].includes(lower)) return true;
    if (["false", "away", "a", "0", "no"].includes(lower)) return false;
  }
  return fallback;
}

function toStr(val: unknown, fallback = ""): string {
  return typeof val === "string" ? val.trim() : fallback;
}

function buildPrompt(
  mode: ScreenshotImportMode,
  teamHint?: string | null
): string {
  const teamContext = teamHint?.trim()
    ? `Our team is "${teamHint.trim()}". Use this to determine opponent, isHome, ourGoals, and theirGoals when both teams are shown.`
    : `Determine our team from context if highlighted or named; otherwise treat the first listed team as home.`;

  if (mode === "league_table") {
    return [
      "Extract EVERY row of the football league standings table shown in this screenshot.",
      "Return ONLY a valid JSON array of objects. Do not include markdown, prose, or code fences.",
      "Each object must have exactly these keys:",
      '- "teamName": string (club name only — STRIP club badge initials/icons, position numbers, and trailing form dots/letters like W/D/L)',
      '- "played": integer',
      '- "won": integer',
      '- "drawn": integer',
      '- "lost": integer',
      '- "goalsFor": integer',
      '- "goalsAgainst": integer',
      '- "goalDifference": integer',
      '- "points": integer',
      '- "form": string | null (recent form up to 5 characters of W/D/L, e.g. "WWDLW", or null if not visible. Extract the Form column whether it appears as letters (W, D, L) OR coloured dots/circles/pills where green = W, grey/amber/yellow = D, red = L, preserving left-to-right order)',
      "If a column like goalDifference is missing, calculate it as goalsFor - goalsAgainst.",
      "If no standings table is visible, return [].",
    ].join("\n");
  }

  if (mode === "fixtures") {
    return [
      "Extract EVERY upcoming football fixture shown in this screenshot.",
      teamContext,
      "Return ONLY a valid JSON array of objects. Do not include markdown, prose, or code fences.",
      "Each object must have exactly these keys:",
      '- "date": string (ISO YYYY-MM-DD if year can be inferred, otherwise the date text shown)',
      '- "time": string (24h HH:MM format, e.g. "10:30" or "19:30"; use "" if not shown)',
      '- "opponent": string (opponent club name only — STRIP club badge initials/icons and form dots)',
      '- "isHome": boolean (true if our team is home, false if away)',
      '- "competition": string (competition/division/cup name if shown, otherwise "")',
      "If no fixtures are visible, return [].",
    ].join("\n");
  }

  return [
    "Extract EVERY completed football match result shown in this screenshot.",
    teamContext,
    "Return ONLY a valid JSON array of objects. Do not include markdown, prose, or code fences.",
    "Each object must have exactly these keys:",
    '- "date": string (ISO YYYY-MM-DD if year can be inferred, otherwise the date text shown)',
    '- "opponent": string (opponent club name only — STRIP club badge initials/icons and form dots)',
    '- "ourGoals": integer',
    '- "theirGoals": integer',
    '- "isHome": boolean (true if our team was home, false if away)',
    '- "competition": string (competition/division/cup name if shown, otherwise "")',
    "If no completed results are visible, return [].",
  ].join("\n");
}

function extractJsonArray(rawText: string): unknown[] {
  const trimmed = rawText.trim();
  // Strip optional markdown fences if model included them despite responseMimeType
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  const parsed = JSON.parse(withoutFences);
  if (Array.isArray(parsed)) return parsed;
  if (parsed && typeof parsed === "object") {
    for (const key of ["rows", "data", "items", "standings", "fixtures", "results"]) {
      const candidate = (parsed as Record<string, unknown>)[key];
      if (Array.isArray(candidate)) return candidate;
    }
  }
  throw new Error("AI response did not contain a JSON array.");
}

function validateAndCleanRows(
  mode: ScreenshotImportMode,
  rawRows: unknown[]
):
  | ScreenshotLeagueTableRow[]
  | ScreenshotFixtureRow[]
  | ScreenshotResultRow[] {
  if (mode === "league_table") {
    const out: ScreenshotLeagueTableRow[] = [];
    for (const item of rawRows) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const teamName = cleanTeamName(obj.teamName);
      if (!teamName) continue;
      const goalsFor = toInt(obj.goalsFor, 0);
      const goalsAgainst = toInt(obj.goalsAgainst, 0);
      const goalDifference =
        obj.goalDifference !== undefined && obj.goalDifference !== null
          ? toInt(obj.goalDifference, goalsFor - goalsAgainst)
          : goalsFor - goalsAgainst;

      const rawForm =
        typeof obj.form === "string"
          ? obj.form.toUpperCase().replace(/[^WDL]/g, "").slice(0, 5)
          : "";
      const form = rawForm.length > 0 ? rawForm : null;

      out.push({
        teamName,
        played: Math.max(0, toInt(obj.played, 0)),
        won: Math.max(0, toInt(obj.won, 0)),
        drawn: Math.max(0, toInt(obj.drawn, 0)),
        lost: Math.max(0, toInt(obj.lost, 0)),
        goalsFor: Math.max(0, goalsFor),
        goalsAgainst: Math.max(0, goalsAgainst),
        goalDifference,
        points: toInt(obj.points, 0),
        form,
      });
    }
    return out;
  }

  if (mode === "fixtures") {
    const out: ScreenshotFixtureRow[] = [];
    for (const item of rawRows) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const opponent = cleanTeamName(obj.opponent);
      if (!opponent) continue;
      out.push({
        date: toStr(obj.date, ""),
        time: toStr(obj.time, ""),
        opponent,
        isHome: toBool(obj.isHome, true),
        competition: toStr(obj.competition, ""),
      });
    }
    return out;
  }

  const out: ScreenshotResultRow[] = [];
  for (const item of rawRows) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const opponent = cleanTeamName(obj.opponent);
    if (!opponent) continue;
    out.push({
      date: toStr(obj.date, ""),
      opponent,
      ourGoals: Math.max(0, toInt(obj.ourGoals, 0)),
      theirGoals: Math.max(0, toInt(obj.theirGoals, 0)),
      isHome: toBool(obj.isHome, true),
      competition: toStr(obj.competition, ""),
    });
  }
  return out;
}

export async function POST(req: NextRequest) {
  // 1. Manager-only auth check before touching GEMINI_API_KEY or making API calls
  let user;
  try {
    user = await requireUser();
  } catch {
    return NextResponse.json(
      { error: "Authentication required. Please sign in and try again." },
      { status: 401 }
    );
  }

  const FIFTEEN_MINUTES_MS = 15 * 60 * 1000;
  const userRateLimit = checkRateLimit({
    namespace: "ai-parse-screenshot-user",
    identifier: user.id,
    limit: 12,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!userRateLimit.allowed) {
    return NextResponse.json(
      {
        error:
          "Too many screenshot import requests. Please wait a few minutes and try again.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(userRateLimit.retryAfterSeconds) },
      }
    );
  }

  const ipRateLimit = checkRateLimit({
    namespace: "ai-parse-screenshot-ip",
    identifier: getClientIp(req),
    limit: 20,
    windowMs: FIFTEEN_MINUTES_MS,
  });
  if (!ipRateLimit.allowed) {
    return NextResponse.json(
      {
        error:
          "Too many screenshot import requests from this network. Please try again later.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipRateLimit.retryAfterSeconds) },
      }
    );
  }

  let teamId = "";
  let teamHint = "";
  let modeRaw = "";
  let mimeType = "";
  let base64Data = "";

  try {
    const contentType = req.headers.get("content-type") ?? "";

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      teamId = String(formData.get("teamId") ?? "").trim();
      teamHint = String(
        formData.get("teamName") ?? formData.get("teamAlias") ?? ""
      ).trim();
      modeRaw = String(formData.get("mode") ?? "").trim();

      const fileEntry = formData.get("file") ?? formData.get("image");
      if (fileEntry && fileEntry instanceof File) {
        if (fileEntry.size > MAX_IMAGE_BYTES) {
          return NextResponse.json(
            { error: "Screenshot exceeds the 10 MB size limit." },
            { status: 400 }
          );
        }
        mimeType = normalizeMimeType(fileEntry.type);
        const arrayBuffer = await fileEntry.arrayBuffer();
        base64Data = Buffer.from(arrayBuffer).toString("base64");
      } else {
        const rawImageStr = String(
          formData.get("imageBase64") ?? formData.get("dataUrl") ?? ""
        ).trim();
        const dataUrlMatch = rawImageStr.match(
          /^data:([^;]+);base64,(.+)$/s
        );
        if (dataUrlMatch) {
          mimeType = normalizeMimeType(dataUrlMatch[1]);
          base64Data = dataUrlMatch[2].replace(/\s+/g, "");
        } else if (rawImageStr) {
          mimeType = normalizeMimeType(
            String(formData.get("mimeType") ?? "image/png")
          );
          base64Data = rawImageStr.replace(/\s+/g, "");
        }
      }
    } else {
      const body = (await req.json()) as Record<string, unknown>;
      teamId = toStr(body.teamId);
      teamHint = toStr(body.teamName) || toStr(body.teamAlias);
      modeRaw = toStr(body.mode);

      const rawImageStr =
        toStr(body.imageBase64) || toStr(body.dataUrl) || toStr(body.image);
      const dataUrlMatch = rawImageStr.match(/^data:([^;]+);base64,(.+)$/s);
      if (dataUrlMatch) {
        mimeType = normalizeMimeType(dataUrlMatch[1]);
        base64Data = dataUrlMatch[2].replace(/\s+/g, "");
      } else if (rawImageStr) {
        mimeType = normalizeMimeType(toStr(body.mimeType) || "image/png");
        base64Data = rawImageStr.replace(/\s+/g, "");
      }
    }
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload. Send multipart form data or JSON." },
      { status: 400 }
    );
  }

  if (!teamId) {
    return NextResponse.json(
      { error: "Missing teamId for manager authorization check." },
      { status: 400 }
    );
  }

  const access = await getUserTeamAccess(user.id, teamId);
  if (!access?.isManager) {
    return NextResponse.json(
      { error: "Only team managers can import data from screenshots." },
      { status: 403 }
    );
  }

  if (!ALLOWED_MODES.has(modeRaw as ScreenshotImportMode)) {
    return NextResponse.json(
      {
        error:
          'Invalid mode. Must be one of "league_table", "fixtures", or "results".',
      },
      { status: 400 }
    );
  }
  const mode = modeRaw as ScreenshotImportMode;

  if (!base64Data || !ALLOWED_MIME_TYPES.has(mimeType)) {
    return NextResponse.json(
      {
        error:
          "Please upload a valid PNG, JPEG, or WebP screenshot image.",
      },
      { status: 400 }
    );
  }

  const estimatedBytes = Math.floor((base64Data.length * 3) / 4);
  if (estimatedBytes > MAX_IMAGE_BYTES) {
    return NextResponse.json(
      { error: "Screenshot exceeds the 10 MB size limit." },
      { status: 400 }
    );
  }

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "GEMINI_API_KEY is not configured on the server. Add it to your environment variables to enable Screenshot-to-Data import.",
        fallbackSuggested: true,
      },
      { status: 500 }
    );
  }

  const primaryModel = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const modelChain = Array.from(
    new Set([primaryModel, "gemini-2.5-flash-lite", "gemini-2.0-flash"])
  );

  const requestPayload = JSON.stringify({
    contents: [
      {
        parts: [
          { text: buildPrompt(mode, teamHint) },
          {
            inlineData: {
              mimeType,
              data: base64Data,
            },
          },
        ],
      },
    ],
    generationConfig: {
      responseMimeType: "application/json",
      temperature: 0.1,
    },
  });

  const isRetryableModelFailure = (status: number, detail: string): boolean => {
    if (status === 429 || status === 503 || status === 500) return true;
    return /overload|unavailable|quota|resource_exhausted|rate.?limit|high demand|temporarily|try again/i.test(
      detail
    );
  };

  let lastErrorDetail = "Failed to parse screenshot.";
  let lastErrorStatus = 503;

  for (let i = 0; i < modelChain.length; i += 1) {
    const model = modelChain[i];
    const hasNextModel = i < modelChain.length - 1;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const geminiRes = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: requestPayload,
      });

      if (!geminiRes.ok) {
        const errBody = await geminiRes.text().catch(() => "");
        let detail = `Gemini API returned HTTP ${geminiRes.status}.`;
        try {
          const parsedErr = JSON.parse(errBody);
          if (parsedErr?.error?.message) {
            detail = `Gemini API error: ${parsedErr.error.message}`;
          }
        } catch {
          // ignore JSON parse failure on error body
        }

        lastErrorDetail = detail;
        lastErrorStatus =
          geminiRes.status === 429 || geminiRes.status === 503
            ? geminiRes.status
            : 502;

        if (hasNextModel && isRetryableModelFailure(geminiRes.status, detail)) {
          continue;
        }

        return NextResponse.json(
          {
            error: detail,
            fallbackSuggested: true,
          },
          { status: lastErrorStatus }
        );
      }

      const geminiJson = (await geminiRes.json()) as {
        candidates?: Array<{
          content?: {
            parts?: Array<{ text?: string }>;
          };
        }>;
      };

      const textOutput =
        geminiJson.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim() ?? "";

      if (!textOutput) {
        lastErrorDetail =
          "Gemini returned an empty response. Try a clearer, higher-contrast screenshot.";
        lastErrorStatus = 422;
        if (hasNextModel) {
          continue;
        }
        return NextResponse.json(
          {
            error: lastErrorDetail,
            fallbackSuggested: true,
          },
          { status: 422 }
        );
      }

      const rawArray = extractJsonArray(textOutput);
      const rows = validateAndCleanRows(mode, rawArray);

      return NextResponse.json({
        ok: true,
        mode,
        model,
        rows,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to parse screenshot.";
      lastErrorDetail = `Screenshot parsing failed: ${message}`;
      lastErrorStatus = 503;

      if (hasNextModel) {
        continue;
      }

      return NextResponse.json(
        {
          error: lastErrorDetail,
          fallbackSuggested: true,
        },
        { status: lastErrorStatus }
      );
    }
  }

  return NextResponse.json(
    {
      error: lastErrorDetail,
      fallbackSuggested: true,
    },
    { status: lastErrorStatus }
  );
}
