import { describe, expect, it, vi } from "vitest";

// Minimal driver.js stand-in: destroy() fires onDestroyed like the real one.
vi.mock("driver.js", () => ({
  driver: (config: { onDestroyed?: () => void }) => {
    let active = false;
    return {
      drive: () => {
        active = true;
      },
      isActive: () => active,
      refresh: () => {},
      destroy: () => {
        if (!active) return;
        active = false;
        config.onDestroyed?.();
      },
    };
  },
}));

import { abortCoachTour, runCoachTour } from "../../src/features/tours/coach-tours";
import en from "../../src/features/i18n/locales/en.json";

const texts = { next: "n", back: "b", done: "d", skip: "s" };
const step = { popover: { title: "t", description: "d" } };

describe("#899 tour empty-search guard", () => {
  it("abort closes the tour without marking it seen", () => {
    const onDismissed = vi.fn();
    const tour = runCoachTour([step], texts, onDismissed);
    expect(tour?.isActive()).toBe(true);
    abortCoachTour(tour);
    expect(tour?.isActive()).toBe(false);
    expect(onDismissed).not.toHaveBeenCalled();
  });

  it("a user skip still marks the tour seen", () => {
    const onDismissed = vi.fn();
    const tour = runCoachTour([step], texts, onDismissed);
    tour?.destroy();
    expect(onDismissed).toHaveBeenCalledTimes(1);
  });

  it("abort is a no-op without a running tour", () => {
    expect(() => abortCoachTour(null)).not.toThrow();
  });
});

describe("#899 stale tour policy copy", () => {
  it("no longer claims 80% or a mandatory proof step", () => {
    expect(en.tour.tutor.shop_body).not.toMatch(/80%/);
    expect(en.tour.tutor.shop_body).toMatch(/2% platform fee/);
    expect(en.tour.tutor.verification_body).not.toMatch(/must show proof/);
  });
});
