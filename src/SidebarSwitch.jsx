import React from "react";

export default function SidebarSwitch({ mode, onChange }) {
  return (
    <div className="sidebar-switch" role="group" aria-label="Side panel content">
      <button type="button" aria-pressed={mode === "agenda"} onClick={() => onChange("agenda")}>Agenda</button>
      <button type="button" aria-pressed={mode === "todo"} onClick={() => onChange("todo")}>To Do</button>
    </div>
  );
}
