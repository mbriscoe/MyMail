import { test } from "node:test";
import assert from "node:assert/strict";
import { selectionMinutes, selectionRange } from "./calendarSelection.js";

test("time selection snaps to quarter-hour slots and works backwards across days", () => {
  const anchor = { kind: "time", date: "2026-12-15", minute: 60 };
  const focus = { kind: "time", date: "2026-12-14", minute: 1410 };
  const range = selectionRange(anchor, focus);
  assert.deepEqual(range, { date: "2026-12-14", time: "23:30", duration: 105 });
  assert.deepEqual(selectionRange(focus, anchor), range);
  assert.deepEqual(selectionMinutes(range, "2026-12-14"), { begin: 1410, finish: 1440 });
  assert.deepEqual(selectionMinutes(range, "2026-12-15"), { begin: 0, finish: 75 });
  assert.equal(selectionMinutes(range, "2026-12-16"), null);
  assert.equal(selectionRange(anchor, anchor).duration, 15);
});

test("all-day selection includes both dates, across month and year boundaries", () => {
  assert.deepEqual(selectionRange(
    { kind: "day", date: "2027-01-02" },
    { kind: "day", date: "2026-12-30" },
  ), { date: "2026-12-30", lastDate: "2027-01-02", time: "All day" });
});
