import React, { useState } from "react";
import { Check, Pencil, Plus, Trash2, X } from "lucide-react";

export default function LabelManager({
  labels,
  selected,
  onApply,
  onSave,
  onDelete,
}) {
  const [editing, setEditing] = useState(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#8895a7");
  const [error, setError] = useState("");
  const reset = () => {
    setEditing(null);
    setName("");
    setError("");
  };
  const submit = (event) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return setError("Enter a label name.");
    if (
      labels.some(
        (item) =>
          item.name !== editing &&
          item.name.toLowerCase() === trimmed.toLowerCase(),
      )
    )
      return setError("A label with that name already exists.");
    onSave(editing, { name: trimmed, color });
    reset();
  };
  return (
    <div className="modal-content label-manager">
      <p>
        {onApply
          ? "Choose a label for this message, or manage your labels below."
          : "Add labels, rename them, or choose their colors."}
      </p>
      <div className="label-manager-list">
        {labels.map((item) => (
          <div className="label-manager-row" key={item.name}>
            <input
              type="color"
              value={item.color}
              aria-label={`Color for ${item.name}`}
              title={`Edit color for ${item.name}`}
              onChange={(event) => {
                onSave(item.name, { ...item, color: event.target.value });
                if (editing === item.name) setColor(event.target.value);
              }}
            />
            <button
              className="label-name"
              title={onApply ? `Apply ${item.name}` : `Rename ${item.name}`}
              onClick={() => {
                if (onApply) onApply(item.name);
                else {
                  setEditing(item.name);
                  setName(item.name);
                  setColor(item.color);
                  setError("");
                }
              }}
            >
              <span>{item.name}</span>
              {onApply && selected === item.name && <Check size={16} />}
            </button>
            <button
              className="icon-button"
              title={`Rename ${item.name}`}
              aria-label={`Rename ${item.name}`}
              onClick={() => {
                setEditing(item.name);
                setName(item.name);
                setColor(item.color);
                setError("");
              }}
            >
              <Pencil size={16} />
            </button>
            <button
              className="icon-button label-delete"
              title={`Delete ${item.name}`}
              aria-label={`Delete ${item.name}`}
              onClick={() => {
                onDelete(item.name);
                if (editing === item.name) reset();
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        ))}
        {!labels.length && <p>No labels yet. Add your first label below.</p>}
      </div>
      {onApply && (
        <button className="label-option" onClick={() => onApply("")}>
          <X size={16} />
          Remove label from message
        </button>
      )}
      <form className="label-editor" onSubmit={submit}>
        <label htmlFor="label-name">
          {editing ? `Rename ${editing}` : "Add a label"}
        </label>
        <div className="label-editor-fields">
          <input
            id="label-name"
            value={name}
            maxLength={80}
            placeholder="Label name"
            onChange={(event) => {
              setName(event.target.value);
              setError("");
            }}
            aria-describedby={error ? "label-error" : undefined}
          />
          <input
            type="color"
            value={color}
            aria-label="Label color"
            onChange={(event) => setColor(event.target.value)}
          />
          <button className="primary" type="submit">
            {editing ? <Check size={16} /> : <Plus size={16} />}
            {editing ? "Save" : "Add"}
          </button>
          {editing && (
            <button type="button" className="secondary" onClick={reset}>
              Cancel
            </button>
          )}
        </div>
        {error && (
          <p id="label-error" role="alert">
            {error}
          </p>
        )}
      </form>
      <p className="fine-print">
        Labels are saved on this device. Deleting a label removes it from
        messages; the messages stay in your mail.
      </p>
    </div>
  );
}
