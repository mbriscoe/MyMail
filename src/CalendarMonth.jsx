import React from "react";
import { calendarDays, dateKey } from "./agenda.js";
import useCalendarSelection from "./useCalendarSelection.js";

export default function CalendarMonth({ date, events, onCreate, onEvent, onDay }) {
  const { range, selectionProps } = useCalendarSelection(onCreate);
  return <div className="calendar-grid" {...selectionProps}>
    {["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"].map(day => <div className="weekday" key={day}>{day}</div>)}
    {calendarDays(date).map(day => {
      const key = dateKey(day);
      const selected = range && range.date <= key && range.lastDate >= key;
      return <div key={key} data-selection-kind="day" data-selection-date={key}
        className={`calendar-day ${day.getMonth() !== date.getMonth() ? "outside" : ""} ${key === dateKey(new Date()) ? "today" : ""} ${selected ? "calendar-selected" : ""}`}
        onDoubleClick={() => onCreate(key)}>
        <span><button className="calendar-date-button" aria-label={`Open ${key} in day view`} onClick={() => onDay(day)} onDoubleClick={e => e.stopPropagation()}>{day.getDate()}</button></span>
        {selected && <div className="calendar-selection-label">New event</div>}
        {events.filter(event => event.date <= key && (event.lastDate || event.date) >= key).map(event =>
          <button key={event.id} className={`calendar-event ${event.color || ""} ${event.time === "All day" ? "all-day-event" : ""}`} onDoubleClick={e => e.stopPropagation()} onClick={() => onEvent(event)}><small>{event.time}</small>{event.title}</button>)}
      </div>;
    })}
  </div>;
}
