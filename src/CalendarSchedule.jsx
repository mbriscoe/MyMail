import React, { useEffect, useRef } from "react";
import { dateKey } from "./agenda.js";
import { daySchedule, periodDays } from "./calendarView.js";
import useCalendarSelection from "./useCalendarSelection.js";
import { selectionMinutes } from "./calendarSelection.js";

const hours = Array.from({ length: 24 }, (_, hour) => hour);
const hourLabel = hour => `${String(hour).padStart(2, "0")}:00`;

export default function CalendarSchedule({ date, view, events, onEvent, onCreate, onDay }) {
  const scroll = useRef(null);
  const { range, selectionProps } = useCalendarSelection(onCreate);
  const days = periodDays(date, view);
  const schedules = days.map(day => daySchedule(events, day));
  useEffect(() => { scroll.current.scrollTop = 8 * 56; }, [view, dateKey(date)]);
  const eventButton = event => (
    <button key={event.id} className={`calendar-event all-day-event ${event.color || ""}`} onClick={() => onEvent(event)}>
      {event.title}
    </button>
  );
  return (
    <div className={`calendar-schedule calendar-schedule-${view}`} ref={scroll} aria-label={`${view === "day" ? "Day" : "Week"} schedule`}>
      <div className="schedule-inner" style={{ "--schedule-days": days.length }} {...selectionProps}>
        <div className="schedule-header">
          <span className="schedule-corner">Time</span>
          {days.map(day => <button key={dateKey(day)} className={`schedule-date ${dateKey(day) === dateKey(new Date()) ? "today" : ""}`} onClick={() => onDay(day)}>
            {day.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}
          </button>)}
        </div>
        <div className="schedule-all-day">
          <span>All day</span>
          {schedules.map((schedule, index) => {
            const key = dateKey(days[index]);
            const selected = range?.time === "All day" && range.date <= key && range.lastDate >= key;
            return <div key={key} data-selection-kind="day" data-selection-date={key} className={selected ? "calendar-selected" : ""}>
              {selected && <div className="calendar-selection-label">New event</div>}{schedule.allDay.map(eventButton)}
            </div>;
          })}
        </div>
        <div className="schedule-body">
          <div className="schedule-hours">{hours.map(hour => <span key={hour}>{hourLabel(hour)}</span>)}</div>
          {days.map((day, index) => {
            const preview = range && range.time !== "All day" ? selectionMinutes(range, dateKey(day)) : null;
            return <div className="schedule-column" key={dateKey(day)} data-selection-kind="time" data-selection-date={dateKey(day)}>
            {hours.map(hour => <button key={hour} className="schedule-slot" aria-label={`Create event on ${dateKey(day)} at ${hourLabel(hour)}`} onClick={e => { if (e.detail === 0) onCreate(dateKey(day), hourLabel(hour)); }} onDoubleClick={() => onCreate(dateKey(day), hourLabel(hour))} />)}
            {preview && <div className="schedule-selection" style={{ top: `${preview.begin / 60 * 56}px`, height: `${(preview.finish - preview.begin) / 60 * 56}px` }}>
              New event · {`${String(Math.floor(preview.begin / 60)).padStart(2, "0")}:${String(preview.begin % 60).padStart(2, "0")}`}–{`${String(Math.floor(preview.finish / 60)).padStart(2, "0")}:${String(preview.finish % 60).padStart(2, "0")}`}
            </div>}
            {schedules[index].timed.map(({ event, begin, finish, lane, lanes }) => <button
              key={event.id}
              className={`calendar-event schedule-event ${event.color || ""}`}
              style={{ top: `${begin / 60 * 56}px`, height: `${Math.max(22, (finish - begin) / 60 * 56 - 2)}px`, left: `calc(${lane / lanes * 100}% + 2px)`, width: `calc(${100 / lanes}% - 4px)` }}
              title={`${event.time} · ${event.title}`}
              onDoubleClick={event => event.stopPropagation()}
              onClick={() => onEvent(event)}
            ><small>{event.time}</small><strong>{event.title}</strong></button>)}
          </div>; })}
        </div>
      </div>
    </div>
  );
}
