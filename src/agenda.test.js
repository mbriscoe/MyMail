import { test } from "node:test";
import assert from "node:assert/strict";
import {
  agendaEvents,
  agendaSizing,
  calendarDays,
  dateKey,
  rangeEnd,
} from "./agenda.js";
import { columnLayout } from "./layout.js";

test("agenda ranges cross months and years and exclude the end boundary", () => {
  const start = new Date(2026, 11, 29);
  assert.equal(dateKey(rangeEnd(start, "day")), "2026-12-30");
  assert.equal(dateKey(rangeEnd(start, "week")), "2027-01-05");
  assert.equal(dateKey(rangeEnd(new Date(2027, 0, 31), "month")), "2027-02-28");
  assert.equal(dateKey(rangeEnd(new Date(2028, 0, 31), "month")), "2028-02-29");
  const events = [
    { id: 1, date: "2027-01-05", time: "10:00" },
    { id: 2, date: "2026-12-29", time: "14:00" },
    { id: 3, date: "2026-12-28", time: "10:00" },
    { id: 4, date: "2026-12-29", time: "All day" },
    { id: 5, date: "2027-01-04", time: "09:00" },
    { id: 6, date: "2026-12-29", time: "09:00" },
  ];
  assert.deepEqual(
    agendaEvents(events, start, "week").map((e) => e.id),
    [4, 6, 2, 5],
  );
  assert.deepEqual(
    events.map((e) => e.id),
    [1, 2, 3, 4, 5, 6],
  );
});
test("agenda sizing reserves reader space with expanded and collapsed columns", () => {
  for (const viewport of [961, 1100, 1200, 1440, 1920]) {
    for (const collapsed of [
      {},
      { sidebar: true },
      { messages: true },
      { sidebar: true, messages: true },
    ]) {
      const size = agendaSizing(9999, viewport, collapsed);
      const columns = columnLayout(
        { sidebar: 380, messages: 680 },
        viewport - size.width,
        collapsed,
      );
      assert.ok(size.width >= 200 && size.width <= 480);
      assert.ok(
        viewport - 68 - size.width - columns.sidebar - columns.messages >= 220,
      );
    }
  }
  assert.equal(agendaSizing("broken", 1440).width, 280);
});

test("calendar columns remain Monday to Sunday for every month and selected date", () => {
  for (const year of [2026, 2027, 2028]) {
    for (let month = 0; month < 12; month++) {
      const expected = calendarDays(new Date(year, month, 1)).map(dateKey);
      for (const day of [1, 12, 20, 28]) {
        const days = calendarDays(new Date(year, month, day));
        assert.deepEqual(days.map(dateKey), expected);
        days.forEach((date, index) =>
          assert.equal(date.getDay(), (index + 1) % 7),
        );
        assert.equal(
          days.filter(
            (date) => date.getMonth() === month && date.getDate() === 1,
          ).length,
          1,
        );
      }
    }
  }
  const december = calendarDays(new Date(2026, 11, 12));
  assert.equal(dateKey(december[0]), "2026-11-30");
  assert.equal(dateKey(december[12]), "2026-12-12");
  assert.equal(december[12].getDay(), 6);
});
