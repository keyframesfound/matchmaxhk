import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { beforeAll, describe, expect, it } from "vitest";

import {
  GRID_DAYS,
  type GridDay,
  type HourlyOpenHours,
} from "../../src/features/tutors/availability-grid-model";
import { HourlyAvailabilityEditor } from "../../src/features/tutors/availability-hourly-editor";

/**
 * The hourly editor is 18 hours by 7 days: 126 cells. Before roving focus every
 * one of them was a tab stop, so reaching the save button meant 126 presses.
 */

const i18n = i18next.createInstance();

beforeAll(async () => {
  await i18n.init({ lng: "en", resources: { en: { translation: {} } }, initImmediate: false });
});

const closed: HourlyOpenHours = Object.fromEntries(
  GRID_DAYS.map((day: GridDay) => [day, [] as number[]]),
) as HourlyOpenHours;

function render(): string {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(HourlyAvailabilityEditor, { value: closed, onChange: () => {} }),
    ),
  );
}

describe("HourlyAvailabilityEditor focus order", () => {
  it("renders all 126 cells", () => {
    const html = render();
    expect(html.match(/<button/g) ?? []).toHaveLength(126);
  });

  it("exposes one tab stop for the whole matrix", () => {
    const html = render();
    expect(html.match(/tabindex="0"/g) ?? []).toHaveLength(1);
    expect(html.match(/tabindex="-1"/g) ?? []).toHaveLength(125);
  });
});
