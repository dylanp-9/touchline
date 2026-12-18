import type { MatchFormat, PositionGroup } from "@prisma/client";

export interface FormationSlotPreset {
  slotCode: string;
  positionGroup: PositionGroup;
  pitchXPermille: number; // 0 (left touchline) .. 1000 (right touchline)
  pitchYPermille: number; // 0 (opponent goal) .. 1000 (our goal)
  isGoalkeeper?: boolean;
}

export interface FormationPreset {
  code: string;
  label: string;
  slots: FormationSlotPreset[];
}

export interface FormatDefinition {
  format: MatchFormat;
  label: string;
  shortBadge: string;
  playersOnPitch: number;
  defaultDurationMins: number;
  rollingSubs: boolean;
  description: string;
  defaultFormation: string;
  formations: FormationPreset[];
}

export const POSITION_SLOTS_BY_GROUP: Record<PositionGroup, string[]> = {
  GK: ["GK"],
  DEF: ["LB", "LCB", "CB", "RCB", "RB", "LWB", "RWB"],
  MID: ["CDM", "LDM", "RDM", "LCM", "CM", "RCM", "LM", "RM", "CAM"],
  FWD: ["LW", "RW", "LF", "RF", "LST", "ST", "RST", "CF"],
};

export function derivePositionGroup(slotCode: string): PositionGroup {
  const upper = slotCode.trim().toUpperCase();
  if (upper === "GK") return "GK";
  if (upper === "DEF" || POSITION_SLOTS_BY_GROUP.DEF.includes(upper) || upper.endsWith("B")) {
    return "DEF";
  }
  if (
    upper === "FWD" ||
    POSITION_SLOTS_BY_GROUP.FWD.includes(upper) ||
    upper === "LW" ||
    upper === "RW" ||
    upper.endsWith("ST") ||
    upper === "CF"
  ) {
    return "FWD";
  }
  return "MID";
}

export function isSmallSidedFormat(format: MatchFormat): boolean {
  return MATCH_FORMATS[format].playersOnPitch <= 7;
}

export function formatPositionLabel(
  format: MatchFormat,
  slot: string,
  group?: PositionGroup | null
): string {
  if (isSmallSidedFormat(format)) {
    return group ?? derivePositionGroup(slot);
  }
  return slot || group || "CM";
}

export const MATCH_FORMATS: Record<MatchFormat, FormatDefinition> = {
  ELEVEN_A_SIDE: {
    format: "ELEVEN_A_SIDE",
    label: "11-a-side",
    shortBadge: "11s",
    playersOnPitch: 11,
    defaultDurationMins: 90,
    rollingSubs: false,
    description: "Full-size FA Saturday/Sunday league football (11 players, 90 mins).",
    defaultFormation: "4-3-3",
    formations: [
      {
        code: "4-3-3",
        label: "4-3-3 Attacking",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 900, isGoalkeeper: true },
          { slotCode: "LB", positionGroup: "DEF", pitchXPermille: 160, pitchYPermille: 720 },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 380, pitchYPermille: 750 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 620, pitchYPermille: 750 },
          { slotCode: "RB", positionGroup: "DEF", pitchXPermille: 840, pitchYPermille: 720 },
          { slotCode: "CDM", positionGroup: "MID", pitchXPermille: 500, pitchYPermille: 560 },
          { slotCode: "LCM", positionGroup: "MID", pitchXPermille: 310, pitchYPermille: 470 },
          { slotCode: "RCM", positionGroup: "MID", pitchXPermille: 690, pitchYPermille: 470 },
          { slotCode: "LW", positionGroup: "FWD", pitchXPermille: 200, pitchYPermille: 250 },
          { slotCode: "ST", positionGroup: "FWD", pitchXPermille: 500, pitchYPermille: 180 },
          { slotCode: "RW", positionGroup: "FWD", pitchXPermille: 800, pitchYPermille: 250 },
        ],
      },
      {
        code: "4-2-3-1",
        label: "4-2-3-1 Modern",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 900, isGoalkeeper: true },
          { slotCode: "LB", positionGroup: "DEF", pitchXPermille: 160, pitchYPermille: 730 },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 380, pitchYPermille: 760 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 620, pitchYPermille: 760 },
          { slotCode: "RB", positionGroup: "DEF", pitchXPermille: 840, pitchYPermille: 730 },
          { slotCode: "LDM", positionGroup: "MID", pitchXPermille: 370, pitchYPermille: 570 },
          { slotCode: "RDM", positionGroup: "MID", pitchXPermille: 630, pitchYPermille: 570 },
          { slotCode: "LW", positionGroup: "FWD", pitchXPermille: 200, pitchYPermille: 360 },
          { slotCode: "CAM", positionGroup: "MID", pitchXPermille: 500, pitchYPermille: 370 },
          { slotCode: "RW", positionGroup: "FWD", pitchXPermille: 800, pitchYPermille: 360 },
          { slotCode: "ST", positionGroup: "FWD", pitchXPermille: 500, pitchYPermille: 180 },
        ],
      },
      {
        code: "4-4-2",
        label: "4-4-2 Classic",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 900, isGoalkeeper: true },
          { slotCode: "LB", positionGroup: "DEF", pitchXPermille: 160, pitchYPermille: 730 },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 380, pitchYPermille: 760 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 620, pitchYPermille: 760 },
          { slotCode: "RB", positionGroup: "DEF", pitchXPermille: 840, pitchYPermille: 730 },
          { slotCode: "LM", positionGroup: "MID", pitchXPermille: 160, pitchYPermille: 480 },
          { slotCode: "LCM", positionGroup: "MID", pitchXPermille: 390, pitchYPermille: 500 },
          { slotCode: "RCM", positionGroup: "MID", pitchXPermille: 610, pitchYPermille: 500 },
          { slotCode: "RM", positionGroup: "MID", pitchXPermille: 840, pitchYPermille: 480 },
          { slotCode: "LST", positionGroup: "FWD", pitchXPermille: 380, pitchYPermille: 210 },
          { slotCode: "RST", positionGroup: "FWD", pitchXPermille: 620, pitchYPermille: 210 },
        ],
      },
      {
        code: "3-5-2",
        label: "3-5-2 Wingbacks",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 900, isGoalkeeper: true },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 280, pitchYPermille: 750 },
          { slotCode: "CB", positionGroup: "DEF", pitchXPermille: 500, pitchYPermille: 770 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 720, pitchYPermille: 750 },
          { slotCode: "LWB", positionGroup: "DEF", pitchXPermille: 140, pitchYPermille: 500 },
          { slotCode: "CDM", positionGroup: "MID", pitchXPermille: 500, pitchYPermille: 570 },
          { slotCode: "LCM", positionGroup: "MID", pitchXPermille: 340, pitchYPermille: 450 },
          { slotCode: "RCM", positionGroup: "MID", pitchXPermille: 660, pitchYPermille: 450 },
          { slotCode: "RWB", positionGroup: "DEF", pitchXPermille: 860, pitchYPermille: 500 },
          { slotCode: "LST", positionGroup: "FWD", pitchXPermille: 380, pitchYPermille: 200 },
          { slotCode: "RST", positionGroup: "FWD", pitchXPermille: 620, pitchYPermille: 200 },
        ],
      },
    ],
  },
  NINE_A_SIDE: {
    format: "NINE_A_SIDE",
    label: "9-a-side",
    shortBadge: "9s",
    playersOnPitch: 9,
    defaultDurationMins: 70,
    rollingSubs: true,
    description: "Development & intermediate 9v9 format with rolling subs.",
    defaultFormation: "3-3-2",
    formations: [
      {
        code: "3-3-2",
        label: "3-3-2 Balanced",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 900, isGoalkeeper: true },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 250, pitchYPermille: 730 },
          { slotCode: "CB", positionGroup: "DEF", pitchXPermille: 500, pitchYPermille: 760 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 750, pitchYPermille: 730 },
          { slotCode: "LM", positionGroup: "MID", pitchXPermille: 220, pitchYPermille: 480 },
          { slotCode: "CM", positionGroup: "MID", pitchXPermille: 500, pitchYPermille: 500 },
          { slotCode: "RM", positionGroup: "MID", pitchXPermille: 780, pitchYPermille: 480 },
          { slotCode: "LST", positionGroup: "FWD", pitchXPermille: 370, pitchYPermille: 220 },
          { slotCode: "RST", positionGroup: "FWD", pitchXPermille: 630, pitchYPermille: 220 },
        ],
      },
    ],
  },
  SEVEN_A_SIDE: {
    format: "SEVEN_A_SIDE",
    label: "7-a-side",
    shortBadge: "7s",
    playersOnPitch: 7,
    defaultDurationMins: 50,
    rollingSubs: true,
    description: "Powerleague / Goals / 3G 7-a-side leagues with rolling subs.",
    defaultFormation: "2-3-1",
    formations: [
      {
        code: "2-3-1",
        label: "2-3-1 Control",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 890, isGoalkeeper: true },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 330, pitchYPermille: 710 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 670, pitchYPermille: 710 },
          { slotCode: "LM", positionGroup: "MID", pitchXPermille: 200, pitchYPermille: 460 },
          { slotCode: "CM", positionGroup: "MID", pitchXPermille: 500, pitchYPermille: 490 },
          { slotCode: "RM", positionGroup: "MID", pitchXPermille: 800, pitchYPermille: 460 },
          { slotCode: "ST", positionGroup: "FWD", pitchXPermille: 500, pitchYPermille: 210 },
        ],
      },
      {
        code: "3-2-1",
        label: "3-2-1 Christmas Tree",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 890, isGoalkeeper: true },
          { slotCode: "LB", positionGroup: "DEF", pitchXPermille: 220, pitchYPermille: 710 },
          { slotCode: "CB", positionGroup: "DEF", pitchXPermille: 500, pitchYPermille: 740 },
          { slotCode: "RB", positionGroup: "DEF", pitchXPermille: 780, pitchYPermille: 710 },
          { slotCode: "LCM", positionGroup: "MID", pitchXPermille: 360, pitchYPermille: 470 },
          { slotCode: "RCM", positionGroup: "MID", pitchXPermille: 640, pitchYPermille: 470 },
          { slotCode: "ST", positionGroup: "FWD", pitchXPermille: 500, pitchYPermille: 210 },
        ],
      },
    ],
  },
  SIX_A_SIDE: {
    format: "SIX_A_SIDE",
    label: "6-a-side",
    shortBadge: "6s",
    playersOnPitch: 6,
    defaultDurationMins: 40,
    rollingSubs: true,
    description: "Leisure Leagues / Soccersixes 6-a-side midweek format.",
    defaultFormation: "2-2-1",
    formations: [
      {
        code: "2-2-1",
        label: "2-2-1 Standard",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 890, isGoalkeeper: true },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 320, pitchYPermille: 700 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 680, pitchYPermille: 700 },
          { slotCode: "LM", positionGroup: "MID", pitchXPermille: 280, pitchYPermille: 450 },
          { slotCode: "RM", positionGroup: "MID", pitchXPermille: 720, pitchYPermille: 450 },
          { slotCode: "ST", positionGroup: "FWD", pitchXPermille: 500, pitchYPermille: 210 },
        ],
      },
    ],
  },
  FIVE_A_SIDE: {
    format: "FIVE_A_SIDE",
    label: "5-a-side",
    shortBadge: "5s",
    playersOnPitch: 5,
    defaultDurationMins: 40,
    rollingSubs: true,
    description: "Goals / Powerleague caged 5-a-side with rolling subs.",
    defaultFormation: "1-2-1",
    formations: [
      {
        code: "1-2-1",
        label: "1-2-1 Diamond",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 880, isGoalkeeper: true },
          { slotCode: "CB", positionGroup: "DEF", pitchXPermille: 500, pitchYPermille: 680 },
          { slotCode: "LM", positionGroup: "MID", pitchXPermille: 240, pitchYPermille: 450 },
          { slotCode: "RM", positionGroup: "MID", pitchXPermille: 760, pitchYPermille: 450 },
          { slotCode: "ST", positionGroup: "FWD", pitchXPermille: 500, pitchYPermille: 220 },
        ],
      },
      {
        code: "2-2",
        label: "2-2 Box",
        slots: [
          { slotCode: "GK", positionGroup: "GK", pitchXPermille: 500, pitchYPermille: 880, isGoalkeeper: true },
          { slotCode: "LCB", positionGroup: "DEF", pitchXPermille: 320, pitchYPermille: 660 },
          { slotCode: "RCB", positionGroup: "DEF", pitchXPermille: 680, pitchYPermille: 660 },
          { slotCode: "LST", positionGroup: "FWD", pitchXPermille: 320, pitchYPermille: 280 },
          { slotCode: "RST", positionGroup: "FWD", pitchXPermille: 680, pitchYPermille: 280 },
        ],
      },
    ],
  },
};

export const MATCH_FORMAT_LIST: FormatDefinition[] = [
  MATCH_FORMATS.ELEVEN_A_SIDE,
  MATCH_FORMATS.SEVEN_A_SIDE,
  MATCH_FORMATS.FIVE_A_SIDE,
  MATCH_FORMATS.SIX_A_SIDE,
  MATCH_FORMATS.NINE_A_SIDE,
];
