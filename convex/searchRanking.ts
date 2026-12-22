/**
 * Order of product search results. Plain name order put Ediya's
 * "(EX) …" and "(L) …" sizes ahead of every other cafe's drink, so results
 * are ranked by how well the name matches, reading past size and temperature
 * markers.
 */

// Markers written around a drink's name, in nameKey form (lowercase, no
// spaces): "(l)iced카페라떼", "아이스바닐라라떼", "i-아메리카노", "아메리카노(라지)".
// "아이스크림" and "icecream" are a food, not the iced marker.
const MARKER_PREFIX =
  /^(?:\((?:l|ex)\))?(?:iced|ice(?!cream)|hot|아이스(?!크림)|핫|i-|h-)?/;
const MARKER_SUFFIX = /\((?:hot|ice|iced|라지|라지\/점보)\)$/;

/** The name without size or temperature markers. */
export const coreNameKey = (nameKey: string) =>
  nameKey.replace(MARKER_PREFIX, "").replace(MARKER_SUFFIX, "");

/**
 * 0 for the drink itself ("말차라떼" for 말차라떼), 1 for names that start
 * with the term, 2 for the rest. Both the full name and the core name count,
 * so "아이스크림" still ranks first for 아이스크림.
 */
export function searchRank(nameKey: string, term: string): number {
  const core = coreNameKey(nameKey);
  if (core === term || nameKey === term) {
    return 0;
  }
  if (core.startsWith(term) || nameKey.startsWith(term)) {
    return 1;
  }
  return 2;
}

/** Best match first; within a rank, by name without its markers. */
export function compareSearchRows(
  a: { nameKey: string },
  b: { nameKey: string },
  term: string | undefined
): number {
  if (term) {
    const rankDiff = searchRank(a.nameKey, term) - searchRank(b.nameKey, term);
    if (rankDiff !== 0) {
      return rankDiff;
    }
  }
  return (
    coreNameKey(a.nameKey).localeCompare(coreNameKey(b.nameKey), "ko") ||
    a.nameKey.localeCompare(b.nameKey, "ko")
  );
}
