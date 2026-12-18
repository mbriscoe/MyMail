import { test } from "node:test";
import assert from "node:assert/strict";
import { holidayEvents, mergeHolidays } from "./holidays.js";

const data = {
  "england-and-wales": { events: [
    { title: "Christmas Day", date: "2026-12-25", notes: "" },
    { title: "Boxing Day", date: "2026-12-28", notes: "Substitute day" },
    { title: "New Year’s Day", date: "2027-01-01", notes: "" },
  ] },
  scotland: { events: [
    { title: "Christmas Day", date: "2026-12-25", notes: "" },
    { title: "St Andrew’s Day", date: "2026-11-30", notes: "" },
  ] },
};

test("holiday imports respect region and year and preserve official substitute dates", () => {
  const events = holidayEvents(data, "england-and-wales", 2026);
  assert.equal(events.length, 2);
  assert.equal(events[1].date, "2026-12-28");
  assert.match(events[1].description, /Substitute day/);
  assert.ok(events.every(event => event.time === "All day" && event.lastDate === event.date));
  assert.ok(events.every(event => !event.live && event.transparency === "transparent" && !event.reminders.overrides.length));
  assert.equal(holidayEvents(data, "england-and-wales", 2027).length, 1);
  assert.deepEqual(holidayEvents(data, "unknown", 2026), []);
});

test("repeat and cross-region holiday imports skip duplicates and preserve existing edits", () => {
  const incoming = holidayEvents(data, "england-and-wales", 2026);
  const existing = [{ id: "my-event", title: "Personal appointment" }, { ...incoming[0], title: "Edited Christmas" }];
  const merged = mergeHolidays(existing, incoming);
  assert.equal(merged.length, 3);
  assert.equal(merged[1].title, "Edited Christmas");
  assert.deepEqual(mergeHolidays(merged, incoming), merged);
  assert.equal(mergeHolidays(merged, holidayEvents(data, "scotland", 2026)).length, 4);
  assert.equal(existing.length, 2);
});
