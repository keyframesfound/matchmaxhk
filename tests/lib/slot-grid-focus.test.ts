import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import i18next from "i18next";
import { I18nextProvider } from "react-i18next";
import { beforeAll, describe, expect, it } from "vitest";

import { SlotGrid } from "../../src/features/cases/slot-grid";
import type { SlotGridCellState, SlotGridSlot } from "../../src/features/cases/slot-grid";

/**
 * A 7x3 matrix is 21 cells. Without roving focus it is 21 tab stops, which is
 * why the grid exposes exactly one and moves with the arrow keys.
 */

const i18n = i18next.createInstance();

beforeAll(async () => {
  await i18n.init({ lng: "en", resources: { en: { translation: {} } }, initImmediate: false });
});

function render(): string {
  return renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(SlotGrid, {
        label: "Availability",
        renderCell: (slot: SlotGridSlot, state: SlotGridCellState) =>
          createElement("button", {
            type: "button",
            "data-slot-cell": slot.index,
            tabIndex: state.tabIndex,
            onFocus: state.onFocus,
            onKeyDown: state.onKeyDown,
          }),
      }),
    ),
  );
}

describe("SlotGrid focus order", () => {
  it("renders every cell of the 7x3 matrix", () => {
    const html = render();
    expect(html.match(/data-slot-cell="\d+"/g) ?? []).toHaveLength(21);
  });

  it("exposes one cell tab stop inside a pan-able scroll region", () => {
    const html = render();
    // Two stops on purpose: the scroll region (so a keyboard user can pan a
    // grid wider than the viewport) and exactly one cell.
    expect(html.match(/tabindex="0"/g) ?? []).toHaveLength(2);
    expect(html.match(/tabindex="-1"/g) ?? []).toHaveLength(20);
  });

  it("names the table and scopes every header", () => {
    const html = render();
    expect(html).toContain('aria-label="Availability"');
    expect(html.match(/<th scope="col"/g) ?? []).toHaveLength(8); // corner + 7 days
    expect(html.match(/<th scope="row"/g) ?? []).toHaveLength(3); // 3 time bands
  });
});
