/**
 * Explore "Recommended" order, per the matching SOP the team locked in the
 * 27 Nov 2026 meeting: tutors who reply fast first, then tutors on Hong Kong
 * time, then more tutoring experience, then the lower rate, then tutor code
 * for a stable order.
 *
 * Ordering only: nobody is hidden, and a new tutor with no listed experience
 * still appears (#894 anti-skim). Explicit price sorts never use this.
 */

export type RecommendedOrderInput = {
  tutor_code: string;
  is_fast_responder?: boolean | null;
  timezone?: string | null;
  experience_years?: number | null;
};

const HK_TIMEZONES = new Set(["Asia/Hong_Kong", "Asia/Macau"]);

/** A tutor with no timezone on file is treated as Hong Kong (the default). */
export function isHongKongTime(timezone: string | null | undefined): boolean {
  return !timezone || HK_TIMEZONES.has(timezone);
}

export function compareRecommended<T extends RecommendedOrderInput>(
  a: T,
  b: T,
  rateOf: (tutor: T) => number,
): number {
  return (
    Number(b.is_fast_responder === true) - Number(a.is_fast_responder === true) ||
    Number(isHongKongTime(b.timezone)) - Number(isHongKongTime(a.timezone)) ||
    (b.experience_years ?? 0) - (a.experience_years ?? 0) ||
    rateOf(a) - rateOf(b) ||
    a.tutor_code.localeCompare(b.tutor_code)
  );
}
