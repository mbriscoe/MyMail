import { test } from "node:test";
import assert from "node:assert/strict";
import { dueReminders } from "./eventDetails.js";
test("reminders trigger once, catch brief sleeps, and skip expired events and email", () => {
  const now = new Date("2026-12-15T10:00:00Z").getTime();
  const event = {
    id: "one",
    startAt: "2026-12-15T10:10:00Z",
    reminders: {
      overrides: [
        { method: "popup", minutes: 10 },
        { method: "email", minutes: 10 },
      ],
    },
  };
  assert.equal(dueReminders([event], now - 1).length, 0);
  const due = dueReminders([event], now);
  assert.equal(due.length, 1);
  assert.equal(dueReminders([event], now + 120000).length, 1);
  assert.equal(dueReminders([event], now, { [due[0].key]: now }).length, 0);
  assert.equal(dueReminders([event], now + 16 * 60000).length, 0);
  assert.equal(
    dueReminders([{ ...event, reminders: { useDefault: true } }], now).length,
    0,
  );
});
test("local all-day reminders are based on 9am", () => {
  const event = {
    id: "day",
    date: "2026-12-15",
    time: "All day",
    reminders: { overrides: [{ method: "popup", minutes: 60 }] },
  };
  assert.equal(
    dueReminders([event], new Date("2026-12-15T08:00:00").getTime()).length,
    1,
  );
});
