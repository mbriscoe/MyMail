import React, { useRef } from "react";
import { clamp } from "./layout";

export default function ColumnResizer({
  label,
  controls,
  value,
  min,
  max,
  onChange,
  onResizing,
  onReset,
  direction = 1,
}) {
  const drag = useRef(null);
  function finish(event) {
    drag.current = null;
    onResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  return (
    <div
      className="column-resizer"
      role="separator"
      aria-label={label}
      aria-controls={controls}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={Math.round(max)}
      aria-valuenow={Math.round(value)}
      aria-valuetext={`${Math.round(value)} pixels`}
      title="Drag to resize. Double-click to reset. Use arrow keys for fine adjustments."
      tabIndex={0}
      onDoubleClick={onReset}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.currentTarget.focus();
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width: value };
        onResizing(true);
      }}
      onPointerMove={(event) => {
        if (drag.current)
          onChange(
            clamp(
              drag.current.width + direction * (event.clientX - drag.current.x),
              min,
              max,
            ),
          );
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
      onLostPointerCapture={() => {
        drag.current = null;
        onResizing(false);
      }}
      onKeyDown={(event) => {
        const step = event.shiftKey ? 40 : 12;
        const next = {
          ArrowLeft: value - direction * step,
          ArrowRight: value + direction * step,
          Home: min,
          End: max,
        }[event.key];
        if (next !== undefined) {
          event.preventDefault();
          onChange(clamp(next, min, max));
        }
        if (event.key === "Enter") {
          event.preventDefault();
          onReset();
        }
      }}
    >
      <span />
    </div>
  );
}
