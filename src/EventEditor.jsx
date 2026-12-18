import React, { useState } from "react";
import { dateKey } from "./agenda.js";
import { initialEventTiming, timeKey } from "./eventTiming.js";

export default function EventEditor({ event, date, time = "09:00", selection }) {
  const [allDay, setAllDay] = useState((event?.time || selection?.time) === "All day");
  const [timing, setTiming] = useState(() => initialEventTiming(event, date, time, selection));
  const [lastDate, setLastDate] = useState(event?.lastDate || event?.date || selection?.lastDate || date);
  const changeStart = (field, value) => {
    setTiming(previous => {
      const next = { ...previous, [field]: value };
      const oldStart = new Date(`${previous.date}T${previous.time}:00`);
      const newStart = new Date(`${next.date}T${next.time}:00`);
      const oldEnd = new Date(`${previous.endDate}T${previous.endTime}:00`);
      const end = new Date(+oldEnd + (newStart - oldStart));
      if (Number.isFinite(+end)) {
        next.endDate = dateKey(end);
        next.endTime = timeKey(end);
      }
      return next;
    });
    if (field === "date" && value > lastDate) setLastDate(value);
  };
  const [reminders, setReminders] = useState(
    event?.reminders || {
      useDefault: false,
      overrides: [{ method: "popup", minutes: 10 }],
    },
  );
  return (
    <>
      <label className="event-wide">
        Event title
        <input name="title" required defaultValue={event?.title || ""} />
      </label>
      <label>
        {allDay ? "Date" : "Start date"}
        <input
          name="date"
          type="date"
          required
          value={timing.date}
          onChange={e => changeStart("date", e.target.value)}
        />
      </label>
      <label className="event-all-day">
        <span>All day</span>
        <input
          type="checkbox"
          checked={allDay}
          onChange={(e) => setAllDay(e.target.checked)}
        />
      </label>
      <input type="hidden" name="allDay" value={String(allDay)} />
      {allDay ? (
        <label className="event-wide">
          Last day
          <input
            name="lastDate"
            type="date"
            required
            value={lastDate}
            min={timing.date}
            onChange={e => setLastDate(e.target.value)}
          />
        </label>
      ) : (
        <>
          <label>
            Start time
            <input
              name="time"
              type="time"
              required
              value={timing.time}
              onChange={e => changeStart("time", e.target.value)}
            />
          </label>
          <label>
            End time
            <input
              name="endTime"
              type="time"
              required
              value={timing.endTime}
              onChange={e => setTiming({ ...timing, endTime: e.target.value })}
            />
          </label>
          <label className="event-wide">
            End date
            <input name="endDate" type="date" required min={timing.date} value={timing.endDate}
              onChange={e => setTiming({ ...timing, endDate: e.target.value })} />
          </label>
        </>
      )}
      <label className="event-wide">
        Location or meeting link
        <input name="location" defaultValue={event?.location || ""} />
      </label>
      <label className="event-wide">
        Description / notes
        <textarea
          name="description"
          rows="3"
          defaultValue={event?.description || ""}
          placeholder="Agenda, notes, or anything people need to know"
        />
      </label>
      <label>
        Show as
        <select
          name="transparency"
          defaultValue={event?.transparency || "opaque"}
        >
          <option value="opaque">Busy</option>
          <option value="transparent">Free</option>
        </select>
      </label>
      <label>
        Visibility
        <select name="visibility" defaultValue={event?.visibility || "default"}>
          <option value="default">Calendar default</option>
          <option value="private">Private</option>
          <option value="public">Public</option>
          <option value="confidential">Confidential</option>
        </select>
      </label>
      <fieldset className="event-reminders event-wide">
        <legend>Reminders</legend>
        {event?.live && (
          <label className="event-default-reminder">
            <input
              type="checkbox"
              checked={reminders.useDefault}
              onChange={(e) =>
                setReminders({ ...reminders, useDefault: e.target.checked })
              }
            />{" "}
            Use Google Calendar defaults
          </label>
        )}
        {!reminders.useDefault && (
          <>
            {!(reminders.overrides || []).length && <p>No reminders set.</p>}
            {(reminders.overrides || []).map((r, i) => (
              <div className="event-reminder-row" key={i}>
                <input
                  aria-label={`Reminder ${i + 1} minutes before`}
                  type="number"
                  min="0"
                  max="40320"
                  required
                  value={r.minutes}
                  onChange={(e) =>
                    setReminders({
                      ...reminders,
                      overrides: reminders.overrides.map((x, j) =>
                        j === i ? { ...x, minutes: e.target.value } : x,
                      ),
                    })
                  }
                />
                <span>minutes before</span>
                <span>
                  {r.method === "email" ? "Google email" : "Notification"}
                </span>
                <button
                  type="button"
                  className="text-button"
                  aria-label={`Remove reminder ${i + 1}`}
                  onClick={() =>
                    setReminders({
                      ...reminders,
                      overrides: reminders.overrides.filter((_, j) => j !== i),
                    })
                  }
                >
                  Remove
                </button>
              </div>
            ))}
            {(reminders.overrides || []).length < 5 && (
              <button
                type="button"
                className="secondary"
                onClick={() =>
                  setReminders({
                    ...reminders,
                    overrides: [
                      ...(reminders.overrides || []),
                      { method: "popup", minutes: 30 },
                    ],
                  })
                }
              >
                Add reminder
              </button>
            )}
          </>
        )}
        <input
          type="hidden"
          name="reminders"
          value={JSON.stringify(reminders)}
        />
        <p className="fine-print">
          MyMail shows notifications while running, including in the tray.
          All-day reminders are based on 9am. Google reminders also sync to
          Google Calendar. Calendar defaults are delivered by Google.
        </p>
      </fieldset>
    </>
  );
}
