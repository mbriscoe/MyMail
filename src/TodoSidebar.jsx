import React, { useState } from "react";
import { ListTodo, Pencil, Plus, Trash2, X } from "lucide-react";
import ColumnResizer from "./ColumnResizer";
import TodoEditor from "./TodoEditor.jsx";
import { dateKey, DEFAULT_AGENDA_WIDTH } from "./agenda.js";

export default function TodoSidebar({ tasks, onChange, sizing, onResize, onResizing, onClose, sidebarSwitch }) {
  const [editor, setEditor] = useState(null);
  const [filter, setFilter] = useState("active");
  const active = tasks.filter(task => !task.completed).length;
  const visible = tasks.filter(task => filter === "all" || (filter === "completed" ? task.completed : !task.completed));
  const save = (title, due) => {
    onChange(previous => editor.id
      ? previous.map(task => task.id === editor.id ? { ...task, title, due } : task)
      : [...previous, { id: crypto.randomUUID(), title, due, completed: false }]);
    if (!editor.id) setFilter("active");
    setEditor(null);
  };
  return (
    <aside className="agenda todo-sidebar" id="todo-sidebar" aria-label="To Do list">
      <ColumnResizer label="Resize To Do sidebar" controls="todo-sidebar" value={sizing.width}
        min={sizing.min} max={sizing.max} direction={-1} onChange={onResize}
        onResizing={onResizing} onReset={() => onResize(DEFAULT_AGENDA_WIDTH)} />
      <div className="agenda-scroll">
        <div className="agenda-heading">
          <h3>To Do</h3>
          <div className="todo-actions">
            <button className="icon-button" title="New task" aria-label="New task" onClick={() => setEditor({})}><Plus size={18} /></button>
            <button className="icon-button" title="Close To Do sidebar" aria-label="Close To Do sidebar" onClick={onClose}><X size={18} /></button>
          </div>
        </div>
        <p className="todo-summary" aria-live="polite">{active} {active === 1 ? "task" : "tasks"} remaining</p>
        <label className="agenda-range">Show tasks
          <select value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="active">Active</option><option value="completed">Completed</option><option value="all">All tasks</option>
          </select>
        </label>
        {visible.length === 0 && <div className="todo-empty"><ListTodo size={28} /><p>{filter === "completed" ? "No completed tasks yet." : filter === "all" ? "Use + to add your first task." : "You're all caught up."}</p></div>}
        <ul className="todo-list">
          {visible.map(task => <li className={"todo-task" + (task.completed ? " completed" : "")} key={task.id}>
            <label className="todo-check">
              <input type="checkbox" checked={!!task.completed} aria-label={`Complete ${task.title}`}
                onChange={() => onChange(previous => previous.map(item => item.id === task.id ? { ...item, completed: !item.completed } : item))} />
              <span className="todo-task-title">{task.title}</span>
            </label>
            {task.due && <time dateTime={task.due} className={!task.completed && task.due < dateKey(new Date()) ? "todo-overdue" : ""}>
              {!task.completed && task.due < dateKey(new Date()) ? "Overdue · " : "Due "}{new Date(`${task.due}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
            </time>}
            <div className="todo-actions">
              <button className="icon-button" aria-label={`Edit ${task.title}`} title="Edit task" onClick={() => { setEditor(task); }}><Pencil size={15} /></button>
              <button className="icon-button" aria-label={`Delete ${task.title}`} title="Delete task" onClick={() => { onChange(previous => previous.filter(item => item.id !== task.id)); }}><Trash2 size={15} /></button>
            </div>
          </li>)}
        </ul>
        <p className="todo-storage-note">Saved on this device.</p>
      </div>
      {sidebarSwitch}
      {editor && <TodoEditor task={editor} onSave={save} onClose={() => setEditor(null)} />}
    </aside>
  );
}
