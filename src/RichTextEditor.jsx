import React, { useLayoutEffect, useRef, useState } from "react";
import {
  Bold,
  Italic,
  Underline,
  Link,
  List,
  ListOrdered,
  RemoveFormatting,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  IndentIncrease,
  IndentDecrease,
  Image,
  Unlink,
  Undo,
  Redo,
} from "lucide-react";
import { cleanEditorHtml } from "./mailHtml";

export default function RichTextEditor({
  value,
  onChange,
  label,
  placeholder,
  autoFocus = false,
}) {
  const editor = useRef(null);
  const selection = useRef(null);
  const emitted = useRef(null);
  const imageFile = useRef(null);
  const [insert, setInsert] = useState(null);
  const [address, setAddress] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [formats, setFormats] = useState({});
  useLayoutEffect(() => {
    if (value === emitted.current) return;
    const clean = cleanEditorHtml(value);
    if (editor.current.innerHTML !== clean) {
      editor.current.innerHTML = clean;
      selection.current = null;
    }
  }, [value]);
  useLayoutEffect(() => {
    if (autoFocus) editor.current.focus();
  }, [autoFocus]);
  function publish() {
    emitted.current = cleanEditorHtml(editor.current.innerHTML);
    onChange(emitted.current);
  }
  function rememberSelection() {
    const sel = window.getSelection();
    if (
      sel.rangeCount &&
      editor.current.contains(sel.anchorNode) &&
      editor.current.contains(sel.focusNode)
    ) {
      selection.current = sel.getRangeAt(0).cloneRange();
      setFormats(
        Object.fromEntries(
          [
            "bold",
            "italic",
            "underline",
            "strikeThrough",
            "insertUnorderedList",
            "insertOrderedList",
            "justifyLeft",
            "justifyCenter",
            "justifyRight",
            "justifyFull",
          ].map((name) => [name, document.queryCommandState(name)]),
        ),
      );
    }
  }
  function command(name, argument) {
    const savedSelection = selection.current;
    editor.current.focus();
    if (
      savedSelection &&
      editor.current.contains(savedSelection.commonAncestorContainer)
    ) {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedSelection);
    }
    document.execCommand(name, false, argument);
    rememberSelection();
    publish();
  }
  function openInsert(kind) {
    rememberSelection();
    setInsert(kind);
    setAddress("");
    setDescription("");
    setError("");
  }
  function insertImage(src, alt) {
    const img = document.createElement("img");
    img.src = src;
    img.alt = alt;
    img.style.maxWidth = "100%";
    command("insertHTML", cleanEditorHtml(img.outerHTML));
    setInsert(null);
  }
  function applyInsert() {
    const url = address.trim();
    if (insert === "link") {
      if (!/^(https?:\/\/|mailto:|tel:)\S+$/i.test(url)) {
        setError("Enter an https://, http://, mailto: or tel: address.");
        return;
      }
      if (
        selection.current &&
        !selection.current.collapsed &&
        !description.trim()
      )
        command("createLink", url);
      else {
        const link = document.createElement("a");
        link.href = url;
        link.textContent = description.trim() || url;
        command("insertHTML", link.outerHTML);
      }
      setInsert(null);
    } else {
      if (!/^https:\/\/\S+$/i.test(url)) {
        setError("Enter an https:// image address, or choose an image file.");
        return;
      }
      insertImage(url, description.trim());
    }
  }
  return (
    <div className="rich-text-editor">
      <div
        className="formatting-toolbar"
        role="toolbar"
        aria-label={`${label} formatting`}
      >
        <select
          aria-label="Font family"
          defaultValue=""
          onFocus={rememberSelection}
          onChange={(e) => {
            command("fontName", e.target.value);
            e.target.value = "";
          }}
        >
          <option value="" disabled>
            Font
          </option>
          {[
            "Arial",
            "Calibri",
            "Verdana",
            "Tahoma",
            "Georgia",
            "Times New Roman",
            "Courier New",
          ].map((font) => (
            <option key={font}>{font}</option>
          ))}
        </select>
        <select
          aria-label="Font size"
          defaultValue=""
          onFocus={rememberSelection}
          onChange={(e) => {
            command("fontSize", e.target.value);
            e.target.value = "";
          }}
        >
          <option value="" disabled>
            Size
          </option>
          {[10, 13, 16, 18, 24, 32, 48].map((size, index) => (
            <option key={size} value={index + 1}>
              {size}px
            </option>
          ))}
        </select>
        {[
          ["bold", Bold, "Bold"],
          ["italic", Italic, "Italic"],
          ["underline", Underline, "Underline"],
          ["strikeThrough", Strikethrough, "Strikethrough"],
          ["createLink", Link, "Insert link"],
          ["unlink", Unlink, "Remove link"],
          ["insertImage", Image, "Insert image"],
          ["insertUnorderedList", List, "Bulleted list"],
          ["insertOrderedList", ListOrdered, "Numbered list"],
          ["justifyLeft", AlignLeft, "Align left"],
          ["justifyCenter", AlignCenter, "Align centre"],
          ["justifyRight", AlignRight, "Align right"],
          ["justifyFull", AlignJustify, "Justify"],
          ["outdent", IndentDecrease, "Decrease indent"],
          ["indent", IndentIncrease, "Increase indent"],
          ["removeFormat", RemoveFormatting, "Clear formatting"],
          ["undo", Undo, "Undo"],
          ["redo", Redo, "Redo"],
        ].map(([name, Icon, title]) => (
          <button
            key={name}
            type="button"
            title={title}
            aria-label={title}
            aria-pressed={name in formats ? formats[name] : undefined}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              name === "createLink"
                ? openInsert("link")
                : name === "insertImage"
                  ? openInsert("image")
                  : command(name)
            }
          >
            <Icon size={16} />
          </button>
        ))}
        <label className="editor-colour" title="Text colour">
          Text{" "}
          <input
            type="color"
            aria-label="Text colour"
            defaultValue="#30353b"
            onFocus={rememberSelection}
            onChange={(e) => command("foreColor", e.target.value)}
          />
        </label>
        <label className="editor-colour" title="Highlight colour">
          Highlight{" "}
          <input
            type="color"
            aria-label="Highlight colour"
            defaultValue="#fff2a8"
            onFocus={rememberSelection}
            onChange={(e) => command("hiliteColor", e.target.value)}
          />
        </label>
      </div>
      {insert && (
        <div
          className="editor-insert"
          role="group"
          aria-label={insert === "link" ? "Insert link" : "Insert image"}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.stopPropagation();
              applyInsert();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              e.stopPropagation();
              setInsert(null);
              editor.current.focus();
            }
          }}
        >
          <label>
            {insert === "link" ? "Link address" : "Image address"}
            <input
              autoFocus
              type="url"
              value={address}
              placeholder={
                insert === "link"
                  ? "https://example.com"
                  : "https://example.com/logo.png"
              }
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <label>
            {insert === "link"
              ? "Display text (optional)"
              : "Image description"}
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <button type="button" onClick={applyInsert}>
            Insert
          </button>
          {insert === "image" && (
            <button type="button" onClick={() => imageFile.current.click()}>
              Choose image file
            </button>
          )}
          <button type="button" onClick={() => setInsert(null)}>
            Cancel
          </button>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      <input
        ref={imageFile}
        type="file"
        accept="image/png,image/jpeg,image/gif,image/webp"
        hidden
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = "";
          if (!file) return;
          if (
            !/^image\/(png|jpeg|gif|webp)$/.test(file.type) ||
            file.size > 2 * 1024 * 1024
          ) {
            setError("Choose a PNG, JPEG, GIF or WebP image under 2 MB.");
            return;
          }
          const reader = new FileReader();
          reader.onload = () =>
            insertImage(reader.result, description.trim() || file.name);
          reader.onerror = () =>
            setError("This image could not be read. Try another file.");
          reader.readAsDataURL(file);
        }}
      />
      <div
        ref={editor}
        className="rich-text-input"
        role="textbox"
        aria-label={label}
        aria-multiline="true"
        contentEditable
        suppressContentEditableWarning
        data-placeholder={placeholder}
        onInput={publish}
        onKeyUp={rememberSelection}
        onMouseUp={rememberSelection}
        onBlur={rememberSelection}
        onFocus={rememberSelection}
        onPaste={(e) => {
          e.preventDefault();
          const html = e.clipboardData.getData("text/html");
          if (html)
            document.execCommand("insertHTML", false, cleanEditorHtml(html));
          else
            document.execCommand(
              "insertText",
              false,
              e.clipboardData.getData("text/plain"),
            );
          rememberSelection();
          publish();
        }}
        onDrop={(e) => e.preventDefault()}
      />
    </div>
  );
}
