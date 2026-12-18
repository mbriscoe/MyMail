import React, { useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import ColumnResizer from "./ColumnResizer";
import {
  agendaEvents,
  calendarDays,
  dateKey,
  DEFAULT_AGENDA_WIDTH,
  rangeEnd,
} from "./agenda.js";

const label = (date) =>
  date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
export default function Agenda({
  events,
  range,
  onRangeChange,
  sizing,
  onResize,
  onResizing,
  onClose,
  onOpenCalendar,
  onEvent,
  sidebarSwitch,
}) {
  const [selected, setSelected] = useState(() => new Date());
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const days = calendarDays(month);
  const visible = agendaEvents(events, selected, range);
  const last = rangeEnd(selected, range);
  last.setDate(last.getDate() - 1);
  const today = dateKey(new Date());
  const eventDates = new Set(events.map((event) => event.date));
  return (
    <aside className="agenda" id="day-agenda" aria-label="Calendar agenda">
      <ColumnResizer
        label="Resize calendar sidebar"
        controls="day-agenda"
        value={sizing.width}
        min={sizing.min}
        max={sizing.max}
        direction={-1}
        onChange={onResize}
        onResizing={onResizing}
        onReset={() => onResize(DEFAULT_AGENDA_WIDTH)}
      />
      <div className="agenda-scroll">
        <div className="agenda-heading">
          <h3>Your calendar</h3>
          <button
            className="icon-button"
            title="Close agenda"
            aria-label="Close agenda"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </div>
        <div className="mini-calendar" aria-label="Choose agenda start date">
          <div className="mini-calendar-heading">
            <button
              className="icon-button"
              aria-label="Previous month"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))
              }
            >
              <ChevronLeft size={16} />
            </button>
            <strong aria-live="polite">
              {month.toLocaleDateString("en-GB", {
                month: "long",
                year: "numeric",
              })}
            </strong>
            <button
              className="icon-button"
              aria-label="Next month"
              onClick={() =>
                setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))
              }
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <div className="mini-calendar-grid">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => (
              <span className="mini-weekday" key={day} title={day}>
                {day[0]}
              </span>
            ))}
            {days.map((day) => {
              const key = dateKey(day);
              return (
                <button
                  key={key}
                  aria-label={label(day)}
                  aria-pressed={key === dateKey(selected)}
                  aria-current={key === today ? "date" : undefined}
                  className={
                    (day.getMonth() !== month.getMonth() ? "outside " : "") +
                    (eventDates.has(key) ? "has-events" : "")
                  }
                  onClick={() => {
                    setSelected(day);
                    setMonth(new Date(day.getFullYear(), day.getMonth(), 1));
                  }}
                >
                  {day.getDate()}
                </button>
              );
            })}
          </div>
          <button
            className="agenda-today"
            onClick={() => {
              const now = new Date();
              setSelected(now);
              setMonth(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
          >
            Today
          </button>
        </div>
        <label className="agenda-range">
          Show events
          <select
            value={range}
            onChange={(event) => onRangeChange(event.target.value)}
          >
            <option value="day">Next day</option>
            <option value="week">Next week</option>
            <option value="month">Next month</option>
          </select>
        </label>
        <p className="agenda-dates">
          {label(selected)}
          {range !== "day" && ` – ${label(last)}`}
        </p>
        <div className="agenda-events" aria-live="polite">
          {visible.length === 0 && (
            <p className="agenda-empty">No events in this period.</p>
          )}
          {visible.map((event) => (
            <button
              className={`agenda-event ${event.time === "All day" ? "all-day-event" : ""}`}
              key={`${event.account || "local"}:${event.id}`}
              onClick={() => onEvent(event)}
            >
              <small>
                {label(new Date(`${event.date}T12:00:00`))} · {event.time}
              </small>
              <strong>{event.title}</strong>
              {event.time !== "All day" && (
                <span>{event.duration} minutes</span>
              )}
              {event.location && <span>{event.location}</span>}
            </button>
          ))}
        </div>
        <button className="secondary" onClick={onOpenCalendar}>
          Open calendar
        </button>
      </div>
      {sidebarSwitch}
    </aside>
  );
}
