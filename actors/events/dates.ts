// Date helpers for cafe event lists. Every date is a KST calendar day as
// YYYY-MM-DD, which also sorts correctly as a string.

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n: number) => String(n).padStart(2, "0");

export const isoDate = (year: number, month: number, day: number) =>
  `${year}-${pad(month)}-${pad(day)}`;

/** Today's date in Korea. */
export const kstToday = (now = Date.now()) =>
  new Date(now + KST_OFFSET_MS).toISOString().slice(0, 10);

/** `date` shifted by `days` (negative for earlier). */
export const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

const isValid = (year: number, month: number, day: number) =>
  month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2000;

// 2026-12-09, 2026.12.09, 2026/12/09, 2026년 12월 9일; or two-digit years
// (26.12.09) as Paul Bassett writes them.
const DATE_PATTERN =
  /(\d{4}|\d{2})\s*(?:[-./]|년)\s*(\d{1,2})\s*(?:[-./]|월)\s*(\d{1,2})/g;

/** Every date written in `text`, in order. */
export const findDates = (text: string): string[] => {
  const dates: string[] = [];
  for (const match of text.matchAll(DATE_PATTERN)) {
    const rawYear = Number(match[1]);
    const year = match[1].length === 2 ? 2000 + rawYear : rawYear;
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (isValid(year, month, day)) {
      dates.push(isoDate(year, month, day));
    }
  }
  return dates;
};

/** "start ~ end" (either may be missing) from a period like "2026.12.15(화) ~ 2026.12.18(금)". */
export const parsePeriod = (
  text: string
): { startDate?: string; endDate?: string } => {
  const [startDate, endDate] = findDates(text);
  return { startDate, endDate };
};
