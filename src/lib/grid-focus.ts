/**
 * Roving focus for the availability matrices.
 *
 * A 7x3 grid is 21 tab stops and the hourly editor is 18x7 = 126. Tab is for
 * moving between controls, not across a grid, so each grid exposes ONE tab stop
 * and the arrow keys move inside it (the pattern in the ARIA grid example,
 * minus `role="grid"`: these stay native tables, so screen readers keep the
 * row and column association that a half-implemented grid role would lose).
 */

export type GridNavKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "Home" | "End";

const NAV_KEYS: readonly string[] = [
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
];

export function isGridNavKey(key: string): key is GridNavKey {
  return NAV_KEYS.includes(key);
}

/**
 * The index the given key moves focus to, clamped at the grid edges (focus
 * never wraps, so holding a direction key parks the caret instead of looping).
 * Home and End jump to the ends of the current row.
 */
export function nextGridIndex(
  current: number,
  key: GridNavKey,
  rows: number,
  cols: number,
): number {
  const total = rows * cols;
  if (total <= 0) return 0;
  const index = Math.min(Math.max(current, 0), total - 1);
  const row = Math.floor(index / cols);
  const col = index % cols;

  switch (key) {
    case "ArrowLeft":
      return row * cols + Math.max(col - 1, 0);
    case "ArrowRight":
      return row * cols + Math.min(col + 1, cols - 1);
    case "ArrowUp":
      return Math.max(row - 1, 0) * cols + col;
    case "ArrowDown":
      return Math.min(row + 1, rows - 1) * cols + col;
    case "Home":
      return row * cols;
    case "End":
      return row * cols + (cols - 1);
  }
}
