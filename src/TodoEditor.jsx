import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

export default function TodoEditor({ task, onSave, onClose }) {
  const dialog = useRef(null);
  const [title, setTitle] = useState(task.title || "");
  const [due, setDue] = useState(task.due || "");
  useEffect(() => {
    dialog.current.showModal();
    dialog.current.querySelector("input")?.focus();
  }, []);
  return (
    <dialog ref={dialog} className="todo-dialog" aria-labelledby="todo-dialog-title" onCancel={onClose}
      onClick={event => { if (event.target === dialog.current) {
        const rect = dialog.current.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) onClose();
      } }}>
      <div className="agenda-heading">
        <h2 id="todo-dialog-title">{task.id ? "Edit task" : "New task"}</h2>
        <button type="button" className="icon-button" aria-label="Close task dialog" title="Close task dialog" onClick={onClose}><X size={18} /></button>
      </div>
      <form className="todo-form" onSubmit={event => { event.preventDefault(); if (title.trim()) onSave(title.trim(), due); }}>
        <label htmlFor="todo-title">Task</label>
        <input id="todo-title" value={title} onChange={event => setTitle(event.target.value)} placeholder="What needs doing?" maxLength={500} required autoFocus />
        <label htmlFor="todo-due">Due date <span>(optional)</span></label>
        <input id="todo-due" type="date" value={due} onChange={event => setDue(event.target.value)} />
        <div className="todo-dialog-actions">
          <button type="button" className="secondary" onClick={onClose}>Cancel</button>
          <button className="primary" type="submit" disabled={!title.trim()}>{task.id ? "Save task" : "Add task"}</button>
        </div>
      </form>
    </dialog>
  );
}
