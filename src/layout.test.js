import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_COLUMNS,
  COLLAPSED_COLUMN_WIDTH,
  columnLayout,
  columnLimits,
  clamp,
} from "./layout.js";

test("collapsed columns free reader space without changing saved widths", () => {
  const preferred = { sidebar: 310, messages: 500 };
  for (const collapsed of [
    { sidebar: true },
    { messages: true },
    { sidebar: true, messages: true },
  ]) {
    for (const viewport of [761, 980, 1440]) {
      const result = columnLayout(preferred, viewport, collapsed);
      for (const column of ["sidebar", "messages"])
        if (collapsed[column])
          assert.equal(result[column], COLLAPSED_COLUMN_WIDTH);
      assert.ok(
        viewport - 68 - result.sidebar - result.messages >=
          (viewport >= 980 ? 300 : 220),
      );
    }
  }
  assert.deepEqual(columnLayout(preferred, 1440), preferred);
});

test("resizing beside a collapsed column uses the newly available space", () => {
  const viewport = 980;
  const layout = columnLayout(DEFAULT_COLUMNS, viewport, { sidebar: true });
  const limits = columnLimits("messages", layout, viewport);
  assert.equal(limits.max, viewport - 68 - COLLAPSED_COLUMN_WIDTH - 300);
});

test("preferred column widths fit without changing them when space allows", () => {
  assert.deepEqual(columnLayout({ sidebar: 310, messages: 500 }, 1440), {
    sidebar: 310,
    messages: 500,
  });
});
test("narrowing the window preserves room for reading without destroying preferred widths", () => {
  const preferred = { sidebar: 380, messages: 680 };
  for (const viewport of [761, 900, 980, 1100, 1440, 1920]) {
    const actual = columnLayout(preferred, viewport);
    assert.ok(actual.sidebar >= 180 && actual.sidebar <= 380);
    assert.ok(actual.messages >= 260 && actual.messages <= 680);
    assert.ok(
      viewport - 68 - actual.sidebar - actual.messages >=
        (viewport >= 980 ? 300 : 220),
    );
  }
  assert.deepEqual(preferred, { sidebar: 380, messages: 680 });
  assert.deepEqual(columnLayout(preferred, 1920), preferred);
});
test("drag limits leave the other column width unchanged and keep the reader usable", () => {
  const viewport = 1100,
    current = columnLayout(DEFAULT_COLUMNS, viewport);
  for (const column of ["sidebar", "messages"]) {
    const limits = columnLimits(column, current, viewport);
    const next = columnLayout(
      { ...current, [column]: clamp(2000, limits.min, limits.max) },
      viewport,
    );
    const other = column === "sidebar" ? "messages" : "sidebar";
    assert.equal(next[other], current[other]);
    assert.ok(viewport - 68 - next.sidebar - next.messages >= 300);
  }
});
test("invalid saved values recover to defaults and extreme widths are bounded", () => {
  assert.deepEqual(
    columnLayout({ sidebar: "broken", messages: NaN }, 1440),
    DEFAULT_COLUMNS,
  );
  assert.deepEqual(columnLayout(null, 1440), DEFAULT_COLUMNS);
  assert.deepEqual(columnLayout({ sidebar: -100, messages: 99999 }, 1920), {
    sidebar: 180,
    messages: 680,
  });
});
