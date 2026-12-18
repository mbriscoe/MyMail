import { HOLIDAY_REGIONS } from "../src/holidays.js";

export async function loadUKHolidays(fetcher = fetch) {
  try {
    const response = await fetcher("https://www.gov.uk/bank-holidays.json", {
      signal: AbortSignal.timeout(10000),
      headers: { Accept: "application/json" },
    });
    if (!response.ok) throw new Error("Unavailable");
    const data = await response.json();
    const result = {};
    for (const region of Object.keys(HOLIDAY_REGIONS)) {
      const events = data?.[region]?.events;
      if (!Array.isArray(events) || !events.length || events.some(event =>
        typeof event.title !== "string" || !event.title.trim() ||
        !/^\d{4}-\d{2}-\d{2}$/.test(event.date || "") ||
        !Number.isFinite(Date.parse(`${event.date}T00:00:00Z`)) ||
        new Date(`${event.date}T00:00:00Z`).toISOString().slice(0, 10) !== event.date)) {
        throw new Error("Invalid holiday feed");
      }
      result[region] = { events: events.map(({ title, date, notes }) => ({ title, date, notes: typeof notes === "string" ? notes : "" })) };
    }
    return result;
  } catch {
    throw new Error("Could not load UK bank holidays from GOV.UK. Check your connection and try again.");
  }
}
