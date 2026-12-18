import { test } from "node:test";
import assert from "node:assert/strict";
import { dateKey } from "./agenda.js";
import { daySchedule, movePeriod, periodDays } from "./calendarView.js";

test("calendar periods navigate across years, clamp short months and start weeks on Monday", () => {
  const date = new Date(2027, 0, 1);
  assert.deepEqual(periodDays(date, "week").map(dateKey), [
    "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31",
    "2027-01-01", "2027-01-02", "2027-01-03",
  ]);
  assert.deepEqual(periodDays(date, "day").map(dateKey), ["2027-01-01"]);
  assert.equal(dateKey(movePeriod(date, "day", -1)), "2026-12-31");
  assert.equal(dateKey(movePeriod(date, "week", -1)), "2026-12-25");
  assert.equal(dateKey(movePeriod(new Date(2028, 0, 31), "month", 1)), "2028-02-29");
  assert.equal(dateKey(movePeriod(new Date(2027, 0, 31), "month", 1)), "2027-02-28");
  assert.equal(dateKey(date), "2027-01-01");
});

test("schedule includes all-day ranges and clips overnight appointments to each day", () => {
  const events = [
    { id: "holiday", date: "2026-12-14", lastDate: "2026-12-16", time: "All day" },
    { id: "late", date: "2026-12-14", time: "23:30", duration: 120 },
    { id: "midnight", date: "2026-12-14", time: "23:00", duration: 60 },
  ];
  const schedule = daySchedule(events, new Date(2026, 11, 15));
  assert.deepEqual(schedule.allDay.map(e => e.id), ["holiday"]);
  assert.equal(schedule.timed.length, 1);
  assert.equal(schedule.timed[0].begin, 0);
  assert.equal(schedule.timed[0].finish, 90);
  assert.equal(daySchedule(events, new Date(2026, 11, 17)).allDay.length, 0);
});

test("overlapping events share lanes and later appointments recover full width", () => {
  const events = [
    { id: "a", date: "2026-12-14", time: "09:00", duration: 120 },
    { id: "b", date: "2026-12-14", time: "09:30", duration: 30 },
    { id: "c", date: "2026-12-14", time: "10:00", duration: 60 },
    { id: "d", date: "2026-12-14", time: "11:00", duration: 60 },
  ];
  const { timed } = daySchedule(events, new Date(2026, 11, 14));
  assert.deepEqual(timed.map(e => [e.event.id, e.lane, e.lanes]), [
    ["a", 0, 2], ["b", 1, 2], ["c", 1, 2], ["d", 0, 1],
  ]);
  assert.equal(events[0].lane, undefined);
});
