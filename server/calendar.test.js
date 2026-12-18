import { test } from "node:test";
import assert from "node:assert/strict";
import { eventBody, mapEvent } from "./calendar.js";

test("calendar details and multiple reminder methods survive a Google round trip", () => {
  const body = eventBody({
    title: "Review",
    date: "2026-12-15",
    time: "10:30",
    duration: "90",
    description: "Bring notes",
    location: "Room 2",
    visibility: "private",
    transparency: "transparent",
    reminders: JSON.stringify({
      useDefault: false,
      overrides: [
        { method: "popup", minutes: "10" },
        { method: "email", minutes: 60 },
      ],
    }),
  });
  const event = mapEvent(
    {
      ...body,
      id: "test",
      attendees: [{ email: "guest@example.com", responseStatus: "accepted" }],
      organizer: { email: "host@example.com" },
      hangoutLink: "https://meet.google.com/example",
    },
    { id: "account" },
  );
  assert.equal(event.duration, 90);
  assert.equal(event.description, "Bring notes");
  assert.equal(event.visibility, "private");
  assert.equal(event.attendees[0].responseStatus, "accepted");
  assert.equal(event.meetingLink, "https://meet.google.com/example");
  assert.deepEqual(event.reminders.overrides, [
    { method: "popup", minutes: 10 },
    { method: "email", minutes: 60 },
  ]);
  assert.equal("attendees" in body, false); // Details edits must not replace guests.
});
test("all-day ranges use Google's exclusive end date across years", () => {
  const body = eventBody({
    title: "Holiday",
    date: "2026-12-31",
    allDay: "true",
    lastDate: "2027-01-02",
  });
  assert.deepEqual(body.end, { date: "2027-01-03" });
  const event = mapEvent({ ...body, id: "holiday" }, { id: "account" });
  assert.equal(event.time, "All day");
  assert.equal(event.lastDate, "2027-01-02");
});
test("Google updates clear timed fields for all-day events and date fields for timed events", () => {
  const allDay = eventBody({ title: "Holiday", date: "2026-12-14", allDay: "true", lastDate: "2026-12-14" }, { patch: true });
  assert.deepEqual(allDay.start, { date: "2026-12-14", dateTime: null, timeZone: null });
  assert.deepEqual(allDay.end, { date: "2026-12-15", dateTime: null, timeZone: null });
  const timed = eventBody({ title: "Meeting", date: "2026-12-14", time: "10:00", duration: 60 }, { patch: true });
  assert.equal(timed.start.date, null);
  assert.equal(timed.end.date, null);
  assert.ok(timed.start.dateTime);
  assert.ok(timed.end.dateTime);
});

test("invalid dates and reminders are rejected; omitted reminders remain untouched", () => {
  const base = {
    title: "Test",
    date: "2026-12-15",
    time: "10:00",
    duration: 30,
  };
  assert.equal("reminders" in eventBody(base), false);
  for (const minutes of [-1, 40321, "", 1.5, "bad"])
    assert.throws(() =>
      eventBody({
        ...base,
        reminders: { overrides: [{ method: "popup", minutes }] },
      }),
    );
  assert.throws(() => eventBody({ ...base, date: "2026-02-30" }));
  assert.throws(() =>
    eventBody({ ...base, allDay: true, lastDate: "2026-12-14" }),
  );
  assert.deepEqual(
    eventBody({ ...base, reminders: { useDefault: false, overrides: [] } })
      .reminders,
    { useDefault: false, overrides: [] },
  );
});
