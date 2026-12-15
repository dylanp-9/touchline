import type { FixtureVenueType, LeagueSourceProvider } from "@prisma/client";

export interface ParsedStandingRow {
  position: number;
  teamName: string;
  isOurTeam: boolean;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDiff: number;
  points: number;
  form: string | null;
}

export interface ParsedFixtureRow {
  kickoffIso: string;
  kickoffDisplay: string;
  opponent: string;
  homeTeam?: string;
  awayTeam?: string;
  venueType: FixtureVenueType;
  venueName: string | null;
  competitionName?: string | null;
  externalFixtureKey: string;
}

export interface ParsedDivisionResultRow {
  dateLabel: string | null;
  playedIso: string | null;
  homeTeam: string;
  awayTeam: string;
  homeGoals: number;
  awayGoals: number;
  involvesOurTeam: boolean;
  externalKey: string;
}

export const LEAGUE_PROVIDER_META: Record<
  LeagueSourceProvider,
  {
    label: string;
    badge: string;
    formats: string;
    description: string;
    placeholderUrl: string;
  }
> = {
  FA_FULL_TIME: {
    label: "FA Full-Time",
    badge: "11s / 9s",
    formats: "FA Saturday & Sunday Leagues",
    description:
      "Supports FA Full-Time CSV exports, Bookmarklet 1-click push, authorized lrcode snippets, and Smart Paste.",
    placeholderUrl: "https://fulltime.thefa.com/index.html?league=...",
  },
  POWERLEAGUE: {
    label: "Powerleague (Spawtz)",
    badge: "5s / 7s",
    formats: "Powerleague & Spawtz Venues",
    description:
      "Auto-parses Spawtz division tables, fixtures/results pages, and Spawtz iCal (.ics) team calendar feeds.",
    placeholderUrl: "https://powerleague.spawtz.com/Leagues/Standings?...",
  },
  GOALS: {
    label: "Goals Soccer Centres",
    badge: "5s / 7s",
    formats: "Goals 5-a-side & 7-a-side",
    description:
      "Syncs Goals centre league pages via Bookmarklet push, Partner Webhook API, or Smart Paste.",
    placeholderUrl: "https://www.goalsfootball.co.uk/...",
  },
  ICAL_FEED: {
    label: "iCal (.ics) Auto-Feed",
    badge: "Auto Sync",
    formats: "Spawtz / Pitchero / LeagueRepublic / Google Cal",
    description:
      "Subscribe to any webcal:// or https:// .ics calendar feed to auto-import & update upcoming fixtures.",
    placeholderUrl: "webcal://.../fixtures.ics",
  },
  PARTNER_API: {
    label: "Partner Webhook API",
    badge: "REST JSON",
    formats: "Official League / Venue Partnerships",
    description:
      "Authenticated JSON webhook endpoint (/api/league-sync/ingest) for automated venue & partner pushes.",
    placeholderUrl: "",
  },
  MANUAL_PASTE: {
    label: "Universal Smart Paste",
    badge: "Any Site",
    formats: "Any Browser Table / Results List",
    description:
      "Copy any standings table, fixture list, or results page and paste straight in.",
    placeholderUrl: "https://...",
  },
  CSV_IMPORT: {
    label: "CSV / FA Admin Export",
    badge: "CSV",
    formats: "FA Full-Time Export / Excel",
    description:
      "Upload official FA Full-Time fixture/results CSV downloads or custom spreadsheets.",
    placeholderUrl: "",
  },
};

export const SAMPLE_FA_TABLE_TEXT = `Pos\tTeam\tP\tW\tD\tL\tGF\tGA\tGD\tPts\tForm
1\tOakwood Rovers First\t8\t6\t1\t1\t24\t9\t+15\t19\tWWDWW
2\tRed Lion Athletic\t8\t5\t2\t1\t19\t10\t+9\t17\tWDWWL
3\tCrown & Anchor FC\t8\t5\t1\t2\t18\t12\t+6\t16\tLWWWD
4\tParkside United\t8\t4\t2\t2\t16\t13\t+3\t14\tDWLWW
5\tGreenfield Albion\t8\t3\t2\t3\t14\t14\t0\t11\tWLDWL
6\tSt Jude Wanderers\t8\t2\t2\t4\t11\t16\t-5\t8\tLLDWL
7\tVictoria Arms Res\t8\t1\t2\t5\t9\t20\t-11\t5\tLDLLL
8\tMillbrook Sporting\t8\t0\t2\t6\t6\t23\t-17\t2\tLLDLL`;

export const SAMPLE_FIXTURES_TEXT = `Date, Time, Home Team, Away Team, Venue, Competition
2026-12-20, 10:30, Oakwood Rovers First, Crown & Anchor FC, Oakwood Rec Pitch 1, Sunday Premier Division
2027-01-10, 10:30, Parkside United, Oakwood Rovers First, Parkside Playing Fields, Sunday Premier Division
2027-01-17, 10:30, Oakwood Rovers First, Greenfield Albion, Oakwood Rec Pitch 1, County Challenge Cup`;

export const SAMPLE_RESULTS_TEXT = `06/12/2026, Oakwood Rovers First, 3 - 0, Red Lion Athletic
06/12/2026, Crown & Anchor FC, 2 - 2, Parkside United
06/12/2026, Greenfield Albion, 4 - 1, Millbrook Sporting
29/11/2026, St Jude Wanderers, 1 - 2, Oakwood Rovers First`;

export const SAMPLE_ICAL_TEXT = `BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Spawtz Powerleague Fixture Feed//EN
BEGIN:VEVENT
UID:pl-fix-20261223-01@spawtz.com
DTSTART:20261223T193000Z
SUMMARY:Oakwood Rovers First vs Victoria Arms Res
LOCATION:Pitch 2 - 3G Arena
END:VEVENT
BEGIN:VEVENT
UID:pl-fix-20270106-02@spawtz.com
DTSTART:20270106T201500Z
SUMMARY:St Jude Wanderers v Oakwood Rovers First
LOCATION:St Jude Sports Ground
END:VEVENT
END:VCALENDAR`;

export function normalizeName(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchesOurTeam(
  rowTeamName: string,
  aliasList: string[]
): boolean {
  const normRow = normalizeName(rowTeamName);
  if (!normRow) return false;
  for (const alias of aliasList) {
    const normAlias = normalizeName(alias);
    if (!normAlias) continue;
    if (
      normRow === normAlias ||
      normRow.includes(normAlias) ||
      normAlias.includes(normRow)
    ) {
      return true;
    }
  }
  return false;
}

function extractRowsFromHtmlFragment(html: string): string[][] {
  const rows: string[][] = [];
  const trMatches = html.match(/<tr[\s\S]*?<\/tr>/gi) ?? [];
  for (const tr of trMatches) {
    const cells: string[] = [];
    const tdMatches = tr.match(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi) ?? [];
    for (const td of tdMatches) {
      const text = td
        .replace(/<[^>]+>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/&amp;/gi, "&")
        .replace(/&#39;/gi, "'")
        .replace(/&quot;/gi, '"')
        .replace(/\s+/g, " ")
        .trim();
      cells.push(text);
    }
    if (cells.length >= 3) rows.push(cells);
  }
  return rows;
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function extractLinesFromHtmlOrText(raw: string): string[][] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  if (/<tr[\s>]/i.test(trimmed) && /<t[dh][\s>]/i.test(trimmed)) {
    return extractRowsFromHtmlFragment(trimmed);
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  return lines.map((line) => {
    if (line.includes("\t")) {
      return line.split("\t").map((c) => c.trim().replace(/^"|"$/g, ""));
    }
    if (line.includes(",")) {
      return splitCsvLine(line);
    }
    return line.split(/\s{2,}/).map((c) => c.trim());
  });
}

function toInt(val: string | undefined, fallback = 0): number {
  if (!val) return fallback;
  const cleaned = val.replace(/[+,]/g, "").trim();
  const n = parseInt(cleaned, 10);
  return Number.isNaN(n) ? fallback : n;
}

const STANDING_EXCLUDED_PREFIXES = new Set(["FC", "AC", "AF", "SC", "AS", "ST"]);

/**
 * Strips leading 2-letter avatar initials prepended by Goals Soccer Centres / Spawtz
 * (e.g. "SS Sporting Sydenham" -> "Sporting Sydenham", "JA JDG Athletic FC" -> "JDG Athletic FC",
 * "VF Valley FC" -> "Valley FC") while preserving legitimate prefixes like "FC" or "AC".
 */
export function stripAvatarInitials(name: string): string {
  const trimmed = name.trim().replace(/\s+/g, " ");
  const m = trimmed.match(/^([A-Z]{2})\s+(.+)$/);
  if (!m) return trimmed;
  const [, prefix, rest] = m;
  if (STANDING_EXCLUDED_PREFIXES.has(prefix)) return trimmed;

  const words = rest.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    const p0 = prefix[0];
    const p1 = prefix[1];
    const w0 = words[0][0]?.toUpperCase();
    const w1 = words[1][0]?.toUpperCase();
    const w2 = words[2]?.[0]?.toUpperCase();
    if (
      p0 === w0 &&
      (p1 === w1 || p1 === w2 || words[0].toUpperCase().startsWith(prefix))
    ) {
      return rest.trim();
    }
  }
  return trimmed;
}

interface StandingsHeaderMap {
  posIdx: number;
  teamIdx: number;
  playedIdx: number;
  wonIdx: number;
  drawnIdx: number;
  lostIdx: number;
  gfIdx: number;
  gaIdx: number;
  gdIdx: number;
  ptsIdx: number;
  formIdx: number;
}

function detectStandingsHeaderMap(cells: string[]): StandingsHeaderMap | null {
  const norm = cells.map((c) => normalizeName(c));
  const posIdx = norm.findIndex((c) => c === "pos" || c === "position" || c === "rank" || c === "#");
  const teamIdx = norm.findIndex((c) => c === "team" || c === "club" || c === "name" || c === "team name");
  const playedIdx = norm.findIndex((c) => c === "p" || c === "pl" || c === "pld" || c === "played" || c === "mp" || c === "gp");
  const wonIdx = norm.findIndex((c) => c === "w" || c === "won" || c === "win" || c === "wins");
  const drawnIdx = norm.findIndex((c) => c === "d" || c === "dr" || c === "drawn" || c === "draw" || c === "draws");
  const lostIdx = norm.findIndex((c) => c === "l" || c === "lost" || c === "loss" || c === "losses");
  const gfIdx = norm.findIndex((c) => c === "gf" || c === "f" || c === "for" || c === "goals for");
  const gaIdx = norm.findIndex((c) => c === "ga" || c === "a" || c === "ag" || c === "against" || c === "goals against");
  const gdIdx = norm.findIndex((c) => c === "gd" || c === "diff" || c === "goal diff" || c === "goal difference");
  const ptsIdx = norm.findIndex((c) => c === "pts" || c === "pt" || c === "points");
  const formIdx = norm.findIndex((c) => c === "form" || c === "last 5" || c === "recent");

  if (teamIdx !== -1 && (ptsIdx !== -1 || playedIdx !== -1)) {
    return {
      posIdx,
      teamIdx,
      playedIdx,
      wonIdx,
      drawnIdx,
      lostIdx,
      gfIdx,
      gaIdx,
      gdIdx,
      ptsIdx,
      formIdx,
    };
  }
  return null;
}

export function parseStandingsText(
  raw: string,
  ourTeamAliases: string[]
): ParsedStandingRow[] {
  const grid = extractLinesFromHtmlOrText(raw);
  const parsed: ParsedStandingRow[] = [];
  let headerMap: StandingsHeaderMap | null = null;

  for (const cells of grid) {
    if (cells.length < 4) continue;

    const detectedHeader = detectStandingsHeaderMap(cells);
    if (detectedHeader) {
      headerMap = detectedHeader;
      continue;
    }

    const joined = cells.join(" ").toLowerCase();
    if (
      (joined.includes("team") || joined.includes("club")) &&
      (joined.includes("pts") ||
        joined.includes("points") ||
        joined.includes("played"))
    ) {
      continue;
    }

    let pos = parsed.length + 1;
    let teamIdx = 0;

    if (/^\d+\.?$/.test(cells[0]) && cells[1] && /[a-zA-Z]/.test(cells[1])) {
      pos = toInt(cells[0], parsed.length + 1);
      teamIdx = 1;
      // Handle Goals/Spawtz tables with a separate 2-letter avatar initials cell
      if (
        /^[A-Z]{2}$/.test(cells[1].trim()) &&
        !STANDING_EXCLUDED_PREFIXES.has(cells[1].trim()) &&
        cells[2] &&
        /[a-zA-Z]/.test(cells[2]) &&
        !/^[WDLwdl\s-]{3,10}$/.test(cells[2])
      ) {
        teamIdx = 2;
      }
    } else if (/[a-zA-Z]/.test(cells[0])) {
      teamIdx = 0;
    } else {
      continue;
    }

    const rawTeamName = cells[teamIdx];
    const teamName = stripAvatarInitials(rawTeamName ?? "");
    if (!teamName || teamName.length < 2) continue;
    // Skip lines that look like a date or fixture "v" row
    if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(teamName)) continue;

    // Exact header-aligned parsing when column count matches header
    if (headerMap && cells.length >= Math.max(headerMap.playedIdx, headerMap.ptsIdx) + 1) {
      const hPos = headerMap.posIdx !== -1 ? toInt(cells[headerMap.posIdx], parsed.length + 1) : pos;
      const hPlayed = headerMap.playedIdx !== -1 ? toInt(cells[headerMap.playedIdx]) : 0;
      const hWon = headerMap.wonIdx !== -1 ? toInt(cells[headerMap.wonIdx]) : 0;
      const hDrawn = headerMap.drawnIdx !== -1 ? toInt(cells[headerMap.drawnIdx]) : 0;
      const hLost = headerMap.lostIdx !== -1 ? toInt(cells[headerMap.lostIdx]) : 0;
      const hGf = headerMap.gfIdx !== -1 ? toInt(cells[headerMap.gfIdx]) : 0;
      const hGa = headerMap.gaIdx !== -1 ? toInt(cells[headerMap.gaIdx]) : 0;
      const hGd = headerMap.gdIdx !== -1 ? toInt(cells[headerMap.gdIdx], hGf - hGa) : hGf - hGa;
      const hPts = headerMap.ptsIdx !== -1 ? toInt(cells[headerMap.ptsIdx]) : hWon * 3 + hDrawn;
      const hFormRaw = headerMap.formIdx !== -1 ? cells[headerMap.formIdx] : undefined;
      const hForm =
        hFormRaw && /^[WDLwdl\s-]{1,10}$/.test(hFormRaw)
          ? hFormRaw.replace(/[\s-]/g, "").toUpperCase().slice(0, 5)
          : null;

      if (hPlayed === 0 || hWon + hDrawn + hLost <= hPlayed + 2) {
        const hTeamRaw = headerMap.teamIdx !== -1 ? cells[headerMap.teamIdx] : rawTeamName;
        const hTeamName = stripAvatarInitials(hTeamRaw ?? teamName);
        if (hTeamName && hTeamName.length >= 2) {
          parsed.push({
            position: hPos,
            teamName: hTeamName,
            isOurTeam: matchesOurTeam(hTeamName, ourTeamAliases),
            played: hPlayed,
            won: hWon,
            drawn: hDrawn,
            lost: hLost,
            goalsFor: hGf,
            goalsAgainst: hGa,
            goalDiff: hGd,
            points: hPts,
            form: hForm,
          });
          continue;
        }
      }
    }

    const rest = cells.slice(teamIdx + 1);
    const nums: number[] = [];
    let form: string | null = null;

    for (const token of rest) {
      if (/^[+-]?\d+$/.test(token.replace(/,/g, ""))) {
        nums.push(toInt(token));
      } else if (/^[WDLwdl\s-]{3,10}$/.test(token)) {
        form = token.replace(/[\s-]/g, "").toUpperCase().slice(0, 5);
      }
    }

    if (nums.length < 4) continue;

    // Detect off-by-one column shift (e.g. rank change or extra leading number before P)
    let offset = 0;
    if (
      nums.length >= 5 &&
      nums[0] !== nums[1] + nums[2] + nums[3] &&
      nums[1] >= 0 &&
      nums[1] === nums[2] + nums[3] + nums[4]
    ) {
      offset = 1;
    }

    const statNums = offset > 0 ? nums.slice(offset) : nums;
    if (statNums.length < 4) continue;

    const played = statNums[0] ?? 0;
    const won = statNums[1] ?? 0;
    const drawn = statNums[2] ?? 0;
    const lost = statNums[3] ?? 0;

    // Basic sanity check for standings rows: W + D + L should roughly equal P (or <= P)
    if (played > 0 && won + drawn + lost > played + 2) continue;

    let goalsFor = 0;
    let goalsAgainst = 0;
    let goalDiff = 0;
    let points = 0;

    if (statNums.length >= 8) {
      goalsFor = statNums[4];
      goalsAgainst = statNums[5];
      goalDiff = statNums[6];
      points = statNums[7];
      // Verify GF - GA matches GD; if not, check whether a bonus/adj column sits before Pts
      if (goalsFor - goalsAgainst !== goalDiff && statNums.length === 9 && goalsFor - goalsAgainst === statNums[7]) {
        goalDiff = statNums[7];
        points = statNums[8];
      }
    } else if (statNums.length === 7) {
      goalsFor = statNums[4];
      goalsAgainst = statNums[5];
      goalDiff = goalsFor - goalsAgainst;
      points = statNums[6];
    } else if (statNums.length === 6) {
      goalDiff = statNums[4];
      points = statNums[5];
    } else {
      points = statNums[statNums.length - 1];
    }

    parsed.push({
      position: pos,
      teamName,
      isOurTeam: matchesOurTeam(teamName, ourTeamAliases),
      played,
      won,
      drawn,
      lost,
      goalsFor,
      goalsAgainst,
      goalDiff,
      points,
      form,
    });
  }

  return parsed.sort((a, b) => a.position - b.position);
}

function normalizeTimeToken(raw?: string): string | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s) return null;
  const m = s.match(/^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*(am|pm)?$/);
  if (!m) return null;
  let hh = parseInt(m[1], 10);
  const mm = parseInt(m[2], 10);
  const mer = m[3];
  if (mm < 0 || mm > 59) return null;
  if (mer === "pm" && hh < 12) hh += 12;
  if (mer === "am" && hh === 12) hh = 0;
  if (hh < 0 || hh > 23) return null;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

function parseFlexibleDate(dateStr: string, timeStr = "10:30"): Date | null {
  const cleanDate = dateStr
    .trim()
    .replace(/^(mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)[a-z]*\.?,?\s+/i, "");
  const cleanTime = normalizeTimeToken(timeStr) ?? "10:30";

  const isoMatch = cleanDate.match(
    /^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:[T\s]+(\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:am|pm)?))?$/i
  );
  if (isoMatch) {
    const year = isoMatch[1];
    const month = isoMatch[2].padStart(2, "0");
    const day = isoMatch[3].padStart(2, "0");
    const t = normalizeTimeToken(isoMatch[4]) ?? cleanTime;
    const d = new Date(`${year}-${month}-${day}T${t}:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const uk = cleanDate.match(
    /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})(?:\s+(\d{1,2}[:.]\d{2}(?::\d{2})?\s*(?:am|pm)?))?$/i
  );
  if (uk) {
    const day = uk[1].padStart(2, "0");
    const month = uk[2].padStart(2, "0");
    const year = uk[3].length === 2 ? `20${uk[3]}` : uk[3];
    const t = normalizeTimeToken(uk[4]) ?? cleanTime;
    const d = new Date(`${year}-${month}-${day}T${t}:00`);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // Natural date strings like "20 Dec 2026" or "20 December 2026 10:30"
  const parsed = new Date(`${cleanDate} ${cleanTime}`);
  if (!Number.isNaN(parsed.getTime())) return parsed;

  const direct = new Date(cleanDate);
  return Number.isNaN(direct.getTime()) ? null : direct;
}

interface FixtureColumnMap {
  dateIdx: number;
  timeIdx: number;
  homeIdx: number;
  awayIdx: number;
  venueIdx: number;
  competitionIdx: number;
  scoreIdx: number;
  homeScoreIdx: number;
  awayScoreIdx: number;
}

function detectFixtureHeaderMap(cells: string[]): FixtureColumnMap | null {
  const norm = cells.map((c) => normalizeName(c));
  const dateIdx = norm.findIndex(
    (c) => c === "date" || c === "match date" || c === "kickoff date" || c === "date time" || c === "datetime" || c === "kickoff"
  );
  const timeIdx = norm.findIndex(
    (c) => c === "time" || c === "ko" || c === "kick off" || c === "kickoff time" || c === "start time"
  );
  const homeIdx = norm.findIndex(
    (c) => c === "home" || c === "home team" || c === "home club"
  );
  const awayIdx = norm.findIndex(
    (c) => c === "away" || c === "away team" || c === "away club"
  );
  const venueIdx = norm.findIndex(
    (c) => c === "venue" || c === "pitch" || c === "location" || c === "ground"
  );
  const competitionIdx = norm.findIndex(
    (c) =>
      c === "competition" ||
      c === "comp" ||
      c === "league" ||
      c === "division" ||
      c === "cup"
  );
  const scoreIdx = norm.findIndex(
    (c) => c === "score" || c === "result" || c === "ft"
  );
  const homeScoreIdx = norm.findIndex(
    (c) => c === "home score" || c === "home goals" || c === "h score" || c === "hg"
  );
  const awayScoreIdx = norm.findIndex(
    (c) => c === "away score" || c === "away goals" || c === "a score" || c === "ag"
  );

  if (homeIdx !== -1 && awayIdx !== -1) {
    return {
      dateIdx: dateIdx !== -1 ? dateIdx : 0,
      timeIdx,
      homeIdx,
      awayIdx,
      venueIdx,
      competitionIdx,
      scoreIdx,
      homeScoreIdx,
      awayScoreIdx,
    };
  }
  return null;
}

export function parseFixturesText(
  raw: string,
  ourTeamAliases: string[]
): ParsedFixtureRow[] {
  const grid = extractLinesFromHtmlOrText(raw);
  const results: ParsedFixtureRow[] = [];
  let headerMap: FixtureColumnMap | null = null;

  for (const cells of grid) {
    if (cells.length < 3) continue;

    const detectedHeader = detectFixtureHeaderMap(cells);
    if (detectedHeader) {
      headerMap = detectedHeader;
      continue;
    }

    const joined = cells.join(" ").toLowerCase();
    if (joined.includes("home") && joined.includes("away")) continue;

    let dateStr = "";
    let timeStr = "10:30";
    let home = "";
    let away = "";
    let venue: string | null = null;
    let competitionName: string | null = null;

    if (headerMap) {
      // Skip rows that already have a completed score
      if (
        headerMap.scoreIdx !== -1 &&
        /^\d+\s*[-–:]\s*\d+$/.test((cells[headerMap.scoreIdx] ?? "").trim())
      ) {
        continue;
      }
      if (
        headerMap.homeScoreIdx !== -1 &&
        headerMap.awayScoreIdx !== -1 &&
        /^\d+$/.test((cells[headerMap.homeScoreIdx] ?? "").trim()) &&
        /^\d+$/.test((cells[headerMap.awayScoreIdx] ?? "").trim())
      ) {
        continue;
      }

      dateStr = cells[headerMap.dateIdx] ?? "";
      timeStr =
        headerMap.timeIdx !== -1 ? cells[headerMap.timeIdx] || "10:30" : "10:30";
      home = (cells[headerMap.homeIdx] ?? "").trim();
      away = (cells[headerMap.awayIdx] ?? "").trim();
      venue =
        headerMap.venueIdx !== -1
          ? (cells[headerMap.venueIdx] ?? "").trim() || null
          : null;
      competitionName =
        headerMap.competitionIdx !== -1
          ? (cells[headerMap.competitionIdx] ?? "").trim() || null
          : null;
    } else {
      // Skip lines containing a completed score like "3 - 1" between teams
      if (
        cells.some(
          (c, idx) =>
            idx > 1 && /^\d+\s*[-–]\s*\d+$/.test(c.trim())
        )
      ) {
        continue;
      }

      dateStr = cells[0] ?? "";
      const secondCell = (cells[1] ?? "").trim();
      const secondIsTime =
        Boolean(normalizeTimeToken(secondCell)) ||
        secondCell === "" ||
        /^(tbc|tbd)$/i.test(secondCell);

      if (secondIsTime && cells.length >= 4) {
        timeStr = normalizeTimeToken(secondCell) ?? "10:30";
        if (/^(v|vs\.?|versus)$/i.test((cells[3] ?? "").trim())) {
          home = (cells[2] ?? "").trim();
          away = (cells[4] ?? "").trim();
          venue = (cells[5] ?? "").trim() || null;
          competitionName = (cells[6] ?? "").trim() || null;
        } else {
          home = (cells[2] ?? "").trim();
          away = (cells[3] ?? "").trim();
          venue = (cells[4] ?? "").trim() || null;
          competitionName = (cells[5] ?? "").trim() || null;
        }
      } else if (/^(v|vs\.?|versus)$/i.test((cells[2] ?? "").trim())) {
        // [Date, Home, "v", Away, Venue?, Competition?] (common on FA Full-Time & Spawtz!)
        home = secondCell;
        away = (cells[3] ?? "").trim();
        venue = (cells[4] ?? "").trim() || null;
        competitionName = (cells[5] ?? "").trim() || null;
      } else if (/\s+(?:vs?\.?|versus)\s+/i.test(secondCell)) {
        const vsParts = secondCell.split(/\s+(?:vs?\.?|versus)\s+/i);
        home = (vsParts[0] ?? "").trim();
        away = (vsParts.slice(1).join(" ") ?? "").trim();
        venue = (cells[2] ?? "").trim() || null;
        competitionName = (cells[3] ?? "").trim() || null;
      } else {
        home = secondCell;
        away = (cells[2] ?? "").trim();
        venue = (cells[3] ?? "").trim() || null;
        competitionName = (cells[4] ?? "").trim() || null;
      }
    }

    const dt = parseFlexibleDate(dateStr, timeStr);
    if (!dt || !home || !away) continue;

    const homeIsUs = matchesOurTeam(home, ourTeamAliases);
    const awayIsUs = matchesOurTeam(away, ourTeamAliases);

    const venueType: FixtureVenueType = awayIsUs && !homeIsUs
      ? "AWAY"
      : "HOME";
    const opponent = awayIsUs && !homeIsUs ? home : away;

    const externalFixtureKey = `${dt.toISOString().slice(0, 10)}_${normalizeName(
      opponent
    )}_${venueType}`;

    results.push({
      kickoffIso: dt.toISOString(),
      kickoffDisplay: `${dt.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })} ${dt.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      })}`,
      opponent,
      homeTeam: home,
      awayTeam: away,
      venueType,
      venueName: venue || null,
      competitionName: competitionName || null,
      externalFixtureKey,
    });
  }

  return results;
}

/**
 * Parses completed division results from FA Full-Time CSV exports, Spawtz/Powerleague
 * results tables, Goals results lists, or pasted lines like:
 * - "06/12/2026, Red Lion Athletic, 2 - 2, Crown & Anchor FC"
 * - "Red Lion Athletic 2 - 1 Parkside United"
 */
export function parseDivisionResultsText(
  raw: string,
  ourTeamAliases: string[]
): ParsedDivisionResultRow[] {
  const results: ParsedDivisionResultRow[] = [];
  const grid = extractLinesFromHtmlOrText(raw);
  let headerMap: FixtureColumnMap | null = null;

  for (const cells of grid) {
    const detectedHeader = detectFixtureHeaderMap(cells);
    if (detectedHeader) {
      headerMap = detectedHeader;
      continue;
    }

    // Header-mapped CSV with separate Home Score / Away Score or Score column
    if (headerMap) {
      const homeTeam = (cells[headerMap.homeIdx] ?? "").trim();
      const awayTeam = (cells[headerMap.awayIdx] ?? "").trim();
      const rawDate = (cells[headerMap.dateIdx] ?? "").trim() || null;
      let homeGoals: number | null = null;
      let awayGoals: number | null = null;

      if (
        headerMap.homeScoreIdx !== -1 &&
        headerMap.awayScoreIdx !== -1 &&
        /^\d+$/.test((cells[headerMap.homeScoreIdx] ?? "").trim()) &&
        /^\d+$/.test((cells[headerMap.awayScoreIdx] ?? "").trim())
      ) {
        homeGoals = parseInt(cells[headerMap.homeScoreIdx].trim(), 10);
        awayGoals = parseInt(cells[headerMap.awayScoreIdx].trim(), 10);
      } else if (
        headerMap.scoreIdx !== -1 &&
        /^\d+\s*[-–:]\s*\d+$/.test((cells[headerMap.scoreIdx] ?? "").trim())
      ) {
        const parts = cells[headerMap.scoreIdx]
          .trim()
          .split(/[-–:]/)
          .map((s) => parseInt(s.trim(), 10));
        homeGoals = parts[0] ?? 0;
        awayGoals = parts[1] ?? 0;
      }

      if (homeTeam && awayTeam && homeGoals !== null && awayGoals !== null) {
        const parsedDt = rawDate ? parseFlexibleDate(rawDate) : null;
        const dateLabel = parsedDt
          ? parsedDt.toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
            })
          : rawDate;

        const involvesOurTeam =
          matchesOurTeam(homeTeam, ourTeamAliases) ||
          matchesOurTeam(awayTeam, ourTeamAliases);

        const externalKey = `${dateLabel ?? "res"}_${normalizeName(
          homeTeam
        )}_${homeGoals}_${awayGoals}_${normalizeName(awayTeam)}`;

        results.push({
          dateLabel,
          playedIso: parsedDt ? parsedDt.toISOString() : null,
          homeTeam,
          awayTeam,
          homeGoals,
          awayGoals,
          involvesOurTeam,
          externalKey,
        });
        continue;
      }
    }

    const scoreIdx = cells.findIndex(
      (c, idx) =>
        idx >= 1 &&
        /^\d+\s*[-–]\s*\d+$/.test(c.trim())
    );

    if (scoreIdx >= 1 && cells[scoreIdx + 1]) {
      const scoreParts = cells[scoreIdx]
        .trim()
        .split(/[-–:]/)
        .map((s) => parseInt(s.trim(), 10));
      const homeGoals = scoreParts[0] ?? 0;
      const awayGoals = scoreParts[1] ?? 0;
      const homeTeam = cells[scoreIdx - 1].trim();
      const awayTeam = cells[scoreIdx + 1].trim();
      if (!homeTeam || !awayTeam) continue;

      const rawDate = scoreIdx >= 2 ? cells[0].trim() : null;
      const parsedDt = rawDate ? parseFlexibleDate(rawDate) : null;
      const dateLabel = parsedDt
        ? parsedDt.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
          })
        : rawDate;

      const involvesOurTeam =
        matchesOurTeam(homeTeam, ourTeamAliases) ||
        matchesOurTeam(awayTeam, ourTeamAliases);

      const externalKey = `${dateLabel ?? "res"}_${normalizeName(
        homeTeam
      )}_${homeGoals}_${awayGoals}_${normalizeName(awayTeam)}`;

      results.push({
        dateLabel,
        playedIso: parsedDt ? parsedDt.toISOString() : null,
        homeTeam,
        awayTeam,
        homeGoals,
        awayGoals,
        involvesOurTeam,
        externalKey,
      });
      continue;
    }

    // Single-line regex fallback: "[Optional Date] Home Team 3 - 1 Away Team"
    const line = cells.join(" ");
    const inlineMatch = line.match(
      /^(?:(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{2}-\d{2})\s+)?([A-Za-z0-9&'.\s-]{2,36}?)\s+(\d+)\s*[-–]\s*(\d+)\s+([A-Za-z0-9&'.\s-]{2,36})$/
    );
    if (inlineMatch) {
      const rawDate = inlineMatch[1] ?? null;
      const homeTeam = inlineMatch[2].trim();
      const homeGoals = parseInt(inlineMatch[3], 10);
      const awayGoals = parseInt(inlineMatch[4], 10);
      const awayTeam = inlineMatch[5].trim();
      const parsedDt = rawDate ? parseFlexibleDate(rawDate) : null;
      const dateLabel = parsedDt
        ? parsedDt.toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
          })
        : rawDate;

      const involvesOurTeam =
        matchesOurTeam(homeTeam, ourTeamAliases) ||
        matchesOurTeam(awayTeam, ourTeamAliases);

      const externalKey = `${dateLabel ?? "res"}_${normalizeName(
        homeTeam
      )}_${homeGoals}_${awayGoals}_${normalizeName(awayTeam)}`;

      results.push({
        dateLabel,
        playedIso: parsedDt ? parsedDt.toISOString() : null,
        homeTeam,
        awayTeam,
        homeGoals,
        awayGoals,
        involvesOurTeam,
        externalKey,
      });
    }
  }

  return results;
}

/**
 * RFC-5545 iCal (.ics / webcal://) parser for Spawtz (Powerleague), Pitchero,
 * LeagueRepublic, Spond, and Google Calendar fixture subscriptions.
 */
export function parseIcalFixtures(
  icsRaw: string,
  ourTeamAliases: string[]
): ParsedFixtureRow[] {
  // Unfold RFC-5545 continuation lines
  const unfolded = icsRaw.replace(/\r?\n[ \t]/g, "");
  const events = unfolded.split(/BEGIN:VEVENT/i).slice(1);
  const fixtures: ParsedFixtureRow[] = [];

  for (const rawEv of events) {
    const block = rawEv.split(/END:VEVENT/i)[0] ?? "";
    const lines = block.split(/\r?\n/).map((l) => l.trim());

    let uid = "";
    let summary = "";
    let dtStartRaw = "";
    let location: string | null = null;

    for (const line of lines) {
      const colonIdx = line.indexOf(":");
      if (colonIdx === -1) continue;
      const keyPart = line.slice(0, colonIdx).toUpperCase();
      const valPart = line
        .slice(colonIdx + 1)
        .replace(/\\,/g, ",")
        .replace(/\\n/gi, " ")
        .trim();

      if (keyPart.startsWith("UID")) uid = valPart;
      else if (keyPart.startsWith("SUMMARY")) summary = valPart;
      else if (keyPart.startsWith("DTSTART")) dtStartRaw = valPart;
      else if (keyPart.startsWith("LOCATION")) location = valPart || null;
    }

    if (!summary || !dtStartRaw) continue;

    // Parse iCal timestamp: YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS or YYYYMMDD
    const dtMatch = dtStartRaw.match(
      /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/
    );
    if (!dtMatch) continue;

    const [, yr, mo, dy, hh = "10", mm = "30", ss = "00", zFlag = ""] = dtMatch;
    const isoCandidate = `${yr}-${mo}-${dy}T${hh}:${mm}:${ss}${zFlag || ""}`;
    const dt = new Date(isoCandidate);
    if (Number.isNaN(dt.getTime())) continue;

    // Clean competition prefixes like "[Div 1] Team A vs Team B"
    const cleanedSummary = summary.replace(/^\[.*?\]\s*/, "").trim();
    const vsSplit = cleanedSummary.split(/\s+(?:vs?\.?|versus|-|@)\s+/i);

    let opponent = cleanedSummary;
    let venueType: FixtureVenueType = "HOME";

    if (vsSplit.length >= 2) {
      const left = vsSplit[0].trim();
      const right = vsSplit.slice(1).join(" ").trim();
      const leftIsUs = matchesOurTeam(left, ourTeamAliases);
      const rightIsUs = matchesOurTeam(right, ourTeamAliases);

      if (rightIsUs && !leftIsUs) {
        venueType = "AWAY";
        opponent = left;
      } else {
        venueType = "HOME";
        opponent = right;
      }
    }

    const externalFixtureKey = uid
      ? `ical_${uid.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 48)}`
      : `${dt.toISOString().slice(0, 10)}_${normalizeName(
          opponent
        )}_${venueType}`;

    fixtures.push({
      kickoffIso: dt.toISOString(),
      kickoffDisplay: `${dt.toLocaleDateString("en-GB", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })} ${dt.toLocaleTimeString("en-GB", {
        hour: "2-digit",
        minute: "2-digit",
      })}`,
      opponent,
      venueType,
      venueName: location,
      externalFixtureKey,
    });
  }

  return fixtures;
}

/**
 * Multi-table webpage inspector: scans every <table> on a Spawtz/Powerleague,
 * Goals, or FA Full-Time page and simultaneously extracts Standings, Fixtures,
 * and Division Results!
 */
export function parseMultiTableWebPage(
  htmlOrText: string,
  ourTeamAliases: string[]
): {
  standings: ParsedStandingRow[];
  fixtures: ParsedFixtureRow[];
  results: ParsedDivisionResultRow[];
} {
  if (/<table[\s>]/i.test(htmlOrText)) {
    const tables = htmlOrText.match(/<table[\s\S]*?<\/table>/gi) ?? [];
    let bestStandings: ParsedStandingRow[] = [];
    const allFixtures: ParsedFixtureRow[] = [];
    const allResults: ParsedDivisionResultRow[] = [];

    for (const tbl of tables) {
      const st = parseStandingsText(tbl, ourTeamAliases);
      if (st.length > bestStandings.length) {
        bestStandings = st;
      }
      const res = parseDivisionResultsText(tbl, ourTeamAliases);
      allResults.push(...res);
      if (st.length === 0) {
        const fx = parseFixturesText(tbl, ourTeamAliases);
        allFixtures.push(...fx);
      }
    }

    return {
      standings: bestStandings,
      fixtures: allFixtures,
      results: allResults,
    };
  }

  return {
    standings: parseStandingsText(htmlOrText, ourTeamAliases),
    fixtures: parseFixturesText(htmlOrText, ourTeamAliases),
    results: parseDivisionResultsText(htmlOrText, ourTeamAliases),
  };
}

/**
 * Auto-detects whether pasted/uploaded text or CSV is an iCal feed,
 * standings table, division results list, or upcoming fixtures list.
 */
export function detectSmartImportKind(
  raw: string,
  ourTeamAliases: string[]
): "ical" | "fixtures" | "results" | "standings" | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.includes("BEGIN:VCALENDAR") || trimmed.includes("BEGIN:VEVENT")) {
    return "ical";
  }

  const standings = parseStandingsText(trimmed, ourTeamAliases);
  const fixtures = parseFixturesText(trimmed, ourTeamAliases);
  const results = parseDivisionResultsText(trimmed, ourTeamAliases);

  if (fixtures.length > 0 && fixtures.length >= results.length && standings.length === 0) {
    return "fixtures";
  }
  if (results.length > 0 && results.length > fixtures.length && standings.length === 0) {
    return "results";
  }
  if (standings.length > 0) {
    return "standings";
  }
  if (fixtures.length > 0) {
    return "fixtures";
  }
  if (results.length > 0) {
    return "results";
  }
  return null;
}

/**
 * Auto-calculates a full League Standings table directly from division match results
 * (handy when a 5-a-side venue or cup group only lists match scores!).
 */
export function computeStandingsFromResults(
  results: ParsedDivisionResultRow[],
  ourTeamAliases: string[]
): ParsedStandingRow[] {
  const map = new Map<
    string,
    {
      teamName: string;
      played: number;
      won: number;
      drawn: number;
      lost: number;
      gf: number;
      ga: number;
      pts: number;
      form: string[];
    }
  >();

  const ensure = (name: string) => {
    const key = normalizeName(name);
    let rec = map.get(key);
    if (!rec) {
      rec = {
        teamName: name.trim(),
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        pts: 0,
        form: [],
      };
      map.set(key, rec);
    }
    return rec;
  };

  for (const r of results) {
    const home = ensure(r.homeTeam);
    const away = ensure(r.awayTeam);
    home.played += 1;
    away.played += 1;
    home.gf += r.homeGoals;
    home.ga += r.awayGoals;
    away.gf += r.awayGoals;
    away.ga += r.homeGoals;

    if (r.homeGoals > r.awayGoals) {
      home.won += 1;
      home.pts += 3;
      home.form.push("W");
      away.lost += 1;
      away.form.push("L");
    } else if (r.homeGoals < r.awayGoals) {
      away.won += 1;
      away.pts += 3;
      away.form.push("W");
      home.lost += 1;
      home.form.push("L");
    } else {
      home.drawn += 1;
      away.drawn += 1;
      home.pts += 1;
      away.pts += 1;
      home.form.push("D");
      away.form.push("D");
    }
  }

  return Array.from(map.values())
    .sort(
      (a, b) =>
        b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf
    )
    .map((t, idx) => ({
      position: idx + 1,
      teamName: t.teamName,
      isOurTeam: matchesOurTeam(t.teamName, ourTeamAliases),
      played: t.played,
      won: t.won,
      drawn: t.drawn,
      lost: t.lost,
      goalsFor: t.gf,
      goalsAgainst: t.ga,
      goalDiff: t.gf - t.ga,
      points: t.pts,
      form: t.form.slice(-5).join("") || null,
    }));
}
