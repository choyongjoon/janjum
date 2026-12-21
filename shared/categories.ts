/** Janjum's menu categories, in display order. */
export const CATEGORIES = [
  "커피",
  "차",
  "블렌디드",
  "스무디",
  "주스",
  "에이드",
  "아이스크림",
  "그 외",
] as const;

export type Category = (typeof CATEGORIES)[number];
