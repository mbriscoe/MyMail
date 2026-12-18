import React, { useLayoutEffect, useRef } from "react";

const storageKey = "mymail-calendar-dialog";

export default function ModalFrame({ calendar, children, ...props }) {
  const frame = useRef(null);
  const drag = useRef(null);
  useLayoutEffect(() => {
    if (!calendar) return;
    const el = frame.current;
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
    const fit = (rect) => {
      const width = Math.min(Math.max(rect.width, 360), window.innerWidth - 32);
      const height = Math.min(Math.max(rect.height, 280), window.innerHeight - 32);
      return {
        width, height,
        x: Math.max(16, Math.min(rect.x, window.innerWidth - width - 16)),
        y: Math.max(16, Math.min(rect.y, window.innerHeight - height - 16)),
      };
    };
    const apply = (rect) => {
      Object.assign(el.style, {
        width: `${rect.width}px`, height: `${rect.height}px`,
        left: `${rect.x}px`, top: `${rect.y}px`,
      });
    };
    const valid = saved && ["x", "y", "width", "height"].every((key) => Number.isFinite(saved[key]));
    const initial = valid ? saved : {
      width: 560, height: 700,
      x: (window.innerWidth - 560) / 2, y: (window.innerHeight - 700) / 2,
    };
    apply(fit(initial));
    const remember = () => {
      const { x, y, width, height } = el.getBoundingClientRect();
      try { localStorage.setItem(storageKey, JSON.stringify({ x, y, width, height })); } catch {}
    };
    const constrain = () => {
      apply(fit(el.getBoundingClientRect()));
      remember();
    };
    const observer = new ResizeObserver(constrain);
    observer.observe(el);
    window.addEventListener("resize", constrain);
    return () => {
      remember();
      observer.disconnect();
      window.removeEventListener("resize", constrain);
    };
  }, [calendar]);

  return (
    <div {...props} ref={frame}
      onPointerDown={(e) => {
        if (!calendar || e.button !== 0 || !e.target.closest(".modal-header") ||
          e.target.closest("button, input, select, a")) return;
        const rect = frame.current.getBoundingClientRect();
        drag.current = { x: e.clientX - rect.x, y: e.clientY - rect.y };
        frame.current.setPointerCapture(e.pointerId);
        e.preventDefault();
      }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        const el = frame.current;
        const rect = el.getBoundingClientRect();
        el.style.left = `${Math.max(16, Math.min(e.clientX - drag.current.x, window.innerWidth - rect.width - 16))}px`;
        el.style.top = `${Math.max(16, Math.min(e.clientY - drag.current.y, window.innerHeight - rect.height - 16))}px`;
      }}
      onLostPointerCapture={() => {
        if (!drag.current) return;
        drag.current = null;
        const { x, y, width, height } = frame.current.getBoundingClientRect();
        try { localStorage.setItem(storageKey, JSON.stringify({ x, y, width, height })); } catch {}
      }}
      onPointerUp={(e) => {
        if (frame.current.hasPointerCapture(e.pointerId)) frame.current.releasePointerCapture(e.pointerId);
      }}
    >{children}</div>
  );
}
