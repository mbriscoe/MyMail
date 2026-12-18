import { test } from "node:test";
import assert from "node:assert/strict";
import { loadUKHolidays } from "./ukHolidays.js";

const feed = () => Object.fromEntries(["england-and-wales", "scotland", "northern-ireland"].map(region => [region, {
  events: [{ title: "Christmas Day", date: "2026-12-25", notes: "", bunting: true }],
}]));

test("holiday loader uses the official feed and exposes only expected fields", async () => {
  const result = await loadUKHolidays(async (url, options) => {
    assert.equal(url, "https://www.gov.uk/bank-holidays.json");
    assert.ok(options.signal);
    return { ok: true, json: async () => feed() };
  });
  assert.deepEqual(result.scotland.events[0], { title: "Christmas Day", date: "2026-12-25", notes: "" });
});

test("holiday loader handles offline, non-success and malformed feeds without importing partial data", async () => {
  const invalid = feed();
  invalid.scotland.events[0].date = "2026-02-30";
  for (const fetcher of [
    async () => { throw new Error("Offline"); },
    async () => ({ ok: false }),
    async () => ({ ok: true, json: async () => ({}) }),
    async () => ({ ok: true, json: async () => invalid }),
  ]) await assert.rejects(loadUKHolidays(fetcher), /Could not load UK bank holidays/);
});
