import { test } from "node:test";
import assert from "node:assert/strict";
import { durationFromEnd, initialEventTiming } from "./eventTiming.js";

test("existing events and dragged ranges populate end date and time", () => {
  assert.deepEqual(initialEventTiming({ date: "2026-12-14", time: "09:00", duration: 90 }), {
    date: "2026-12-14", time: "09:00", endDate: "2026-12-14", endTime: "10:30",
  });
  assert.equal(initialEventTiming(null, "2026-12-14", "09:00", { duration: 1515 }).endTime, "10:15");
  assert.equal(initialEventTiming(null, "2026-12-14", "09:00", { duration: 1515 }).endDate, "2026-12-15");
  assert.equal(initialEventTiming({ date: "2026-12-14", time: "All day", duration: 1440 }).endTime, "10:00");
});

test("end times produce valid same-day and overnight durations and reject invalid ranges", () => {
  const base = { date: "2026-12-31", time: "23:30", endDate: "2027-01-01", endTime: "00:30" };
  assert.equal(durationFromEnd(base), 60);
  assert.equal(durationFromEnd({ ...base, time: "09:00", endDate: base.date, endTime: "10:30" }), 90);
  assert.throws(() => durationFromEnd({ ...base, endDate: base.date, endTime: "23:30" }), /after/);
  assert.throws(() => durationFromEnd({ ...base, endDate: base.date, endTime: "22:30" }), /after/);
  assert.throws(() => durationFromEnd({ ...base, endTime: "" }), /valid/);
  assert.throws(() => durationFromEnd({ ...base, endDate: "2027-02-30" }), /valid/);
});
