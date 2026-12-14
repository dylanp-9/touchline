/**
 * Formatting helpers for player names with optional nicknames.
 */

export function normalizeNickname(raw: FormDataEntryValue | string | null | undefined): string | null {
  const trimmed = String(raw ?? "").trim();
  return trimmed.length > 0 ? trimmed.slice(0, 40) : null;
}

/**
 * Returns the nickname when set, otherwise the player's full display name.
 */
export function getPrimaryPlayerName(
  displayName: string,
  nickname?: string | null
): string {
  const nick = nickname?.trim();
  return nick && nick.length > 0 ? nick : displayName;
}

/**
 * Returns true when a distinct nickname is set (case-insensitive check against displayName).
 */
export function hasDistinctNickname(
  displayName: string,
  nickname?: string | null
): boolean {
  const nick = nickname?.trim();
  return Boolean(
    nick &&
      nick.length > 0 &&
      nick.toLowerCase() !== displayName.trim().toLowerCase()
  );
}

/**
 * Compact label for pitch shirts, bench chips, and captain/penalty tags.
 * Prefers the nickname when set; otherwise formats as "F. Surname".
 */
export function shortPitchName(
  displayName: string,
  nickname?: string | null
): string {
  const nick = nickname?.trim();
  if (nick && nick.length > 0) {
    return nick.slice(0, 13);
  }
  const clean = displayName.replace(/\(.*?\)/g, "").trim();
  const parts = clean.split(/\s+/);
  if (parts.length <= 1) return clean.slice(0, 11);
  return `${parts[0][0]}. ${parts[parts.length - 1]}`.slice(0, 13);
}
