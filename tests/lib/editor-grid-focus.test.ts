import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { beforeAll, describe, expect, it } from "vitest";

import { EditableAvailabilityGrid } from "../../src/features/tutors/availability-editor-fields";
import {
  GRID_DAYS,
  GRID_SLOTS,
  emptyAvailabilityGrid,
} from "../../src/features/tutors/availability-grid-model";

/** The 3-slot by 7-day editor used by the Dashboard card and the admin editor. */

const i18n = i18next.createInstance();

beforeAll(async () => {
  await i18n.init({ lng: "en", resources: { en: { translation: {} } }, initImmediate: false });
});

function render(): string {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(EditableAvailabilityGrid, { grid: emptyAvailabilityGrid(), onChange: () => {} }),
    ),
  );
}

describe("EditableAvailabilityGrid focus order", () => {
  it("renders one button per cell", () => {
    const html = render();
    expect(html.match(/<button/g) ?? []).toHaveLength(GRID_DAYS.length * GRID_SLOTS.length);
  });

  it("exposes one tab stop for the matrix", () => {
    const html = render();
    expect(html.match(/tabindex="0"/g) ?? []).toHaveLength(1);
    expect(html.match(/tabindex="-1"/g) ?? []).toHaveLength(
      GRID_DAYS.length * GRID_SLOTS.length - 1,
    );
  });
});
