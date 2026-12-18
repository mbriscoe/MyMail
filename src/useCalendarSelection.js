import { useEffect, useRef, useState } from "react";
import { selectionRange } from "./calendarSelection.js";

export default function useCalendarSelection(onCreate) {
  const [range, setRange] = useState(null);
  const active = useRef(null);
  const cancel = () => { active.current = null; setRange(null); };
  useEffect(() => {
    const escape = e => { if (e.key === "Escape") cancel(); };
    window.addEventListener("keydown", escape);
    window.addEventListener("blur", cancel);
    return () => { window.removeEventListener("keydown", escape); window.removeEventListener("blur", cancel); };
  }, []);
  const point = (e, root) => {
    const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest("[data-selection-kind]");
    if (!cell || !root.contains(cell)) return null;
    const { selectionKind: kind, selectionDate: date } = cell.dataset;
    const rect = cell.getBoundingClientRect();
    const minute = kind === "time" ? Math.max(0, Math.min(1425, Math.floor((e.clientY - rect.top) / rect.height * 96) * 15)) : 0;
    return { kind, date, minute };
  };
  const update = e => {
    const drag = active.current;
    if (!drag || drag.id !== e.pointerId) return;
    const focus = point(e, e.currentTarget);
    if (focus?.kind === drag.anchor.kind) {
      drag.range = selectionRange(drag.anchor, focus);
      setRange(drag.range);
    }
  };
  return { range, selectionProps: {
    onPointerDown: e => {
      if (e.button !== 0 || !e.isPrimary || e.target.closest(".calendar-event, .calendar-date-button, .schedule-date")) return;
      const anchor = point(e, e.currentTarget);
      if (!anchor) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      const selected = selectionRange(anchor, anchor);
      active.current = { id: e.pointerId, anchor, range: selected };
      setRange(selected);
    },
    onPointerMove: update,
    onPointerUp: e => {
      if (!active.current || active.current.id !== e.pointerId) return;
      update(e);
      const selected = active.current.range;
      cancel();
      e.currentTarget.releasePointerCapture(e.pointerId);
      onCreate(selected.date, selected.time, selected);
    },
    onPointerCancel: cancel,
    onLostPointerCapture: cancel,
  } };
}
