export interface TeamStatConfig {
  appearances: boolean;
  goals: boolean;
  assists: boolean;
  cleanSheets: boolean;
  motm: boolean;
  minutes: boolean;
  starterSub: boolean;
  cards: boolean;
}

export const DEFAULT_TEAM_STAT_CONFIG: TeamStatConfig = {
  appearances: true,
  goals: true,
  assists: true,
  cleanSheets: true,
  motm: true,
  minutes: true,
  starterSub: true,
  cards: true,
};

export const FIVE_A_SIDE_SIMPLE_STAT_CONFIG: TeamStatConfig = {
  appearances: true,
  goals: true,
  assists: false,
  cleanSheets: false,
  motm: true,
  minutes: false,
  starterSub: false,
  cards: false,
};

export function resolveTeamStatConfig(raw: unknown): TeamStatConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ...DEFAULT_TEAM_STAT_CONFIG };
  }
  const obj = raw as Record<string, unknown>;
  return {
    appearances:
      typeof obj.appearances === "boolean"
        ? obj.appearances
        : DEFAULT_TEAM_STAT_CONFIG.appearances,
    goals:
      typeof obj.goals === "boolean"
        ? obj.goals
        : DEFAULT_TEAM_STAT_CONFIG.goals,
    assists:
      typeof obj.assists === "boolean"
        ? obj.assists
        : DEFAULT_TEAM_STAT_CONFIG.assists,
    cleanSheets:
      typeof obj.cleanSheets === "boolean"
        ? obj.cleanSheets
        : DEFAULT_TEAM_STAT_CONFIG.cleanSheets,
    motm:
      typeof obj.motm === "boolean" ? obj.motm : DEFAULT_TEAM_STAT_CONFIG.motm,
    minutes:
      typeof obj.minutes === "boolean"
        ? obj.minutes
        : DEFAULT_TEAM_STAT_CONFIG.minutes,
    starterSub:
      typeof obj.starterSub === "boolean"
        ? obj.starterSub
        : DEFAULT_TEAM_STAT_CONFIG.starterSub,
    cards:
      typeof obj.cards === "boolean"
        ? obj.cards
        : DEFAULT_TEAM_STAT_CONFIG.cards,
  };
}
