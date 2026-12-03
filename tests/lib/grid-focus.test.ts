import { describe, expect, it } from "vitest";

import { isGridNavKey, nextGridIndex } from "../../src/lib/grid-focus";

// A 3-row x 7-column matrix, the shape both availability grids use.
const ROWS = 3;
const COLS = 7;

describe("nextGridIndex", () => {
  it("moves one cell left and right", () => {
    expect(nextGridIndex(3, "ArrowLeft", ROWS, COLS)).toBe(2);
    expect(nextGridIndex(3, "ArrowRight", ROWS, COLS)).toBe(4);
  });

  it("moves one row up and down", () => {
    // index 9 is row 1, col 2
    expect(nextGridIndex(9, "ArrowUp", ROWS, COLS)).toBe(2);
    expect(nextGridIndex(9, "ArrowDown", ROWS, COLS)).toBe(16);
  });

  it("clamps at every edge instead of wrapping", () => {
    expect(nextGridIndex(0, "ArrowLeft", ROWS, COLS)).toBe(0);
    expect(nextGridIndex(0, "ArrowUp", ROWS, COLS)).toBe(0);
    expect(nextGridIndex(COLS - 1, "ArrowRight", ROWS, COLS)).toBe(COLS - 1);
    expect(nextGridIndex(ROWS * COLS - 1, "ArrowDown", ROWS, COLS)).toBe(ROWS * COLS - 1);
  });

  it("does not jump rows when moving left past the row start", () => {
    // index 7 is the first cell of row 2, so left stays in row 2
    expect(nextGridIndex(7, "ArrowLeft", ROWS, COLS)).toBe(7);
  });

  it("Home and End stay on the current row", () => {
    expect(nextGridIndex(9, "Home", ROWS, COLS)).toBe(7);
    expect(nextGridIndex(7, "End", ROWS, COLS)).toBe(13);
  });

  it("survives an empty grid and an out-of-range index", () => {
    expect(nextGridIndex(0, "ArrowRight", 0, 0)).toBe(0);
    expect(nextGridIndex(999, "ArrowLeft", ROWS, COLS)).toBe(ROWS * COLS - 1 - 1);
    expect(nextGridIndex(-5, "ArrowRight", ROWS, COLS)).toBe(1);
  });
});

describe("isGridNavKey", () => {
  it("accepts the six navigation keys and nothing else", () => {
    for (const key of ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End"]) {
      expect(isGridNavKey(key)).toBe(true);
    }
    for (const key of ["Tab", "Enter", " ", "a", "Escape"]) {
      expect(isGridNavKey(key)).toBe(false);
    }
  });
});
