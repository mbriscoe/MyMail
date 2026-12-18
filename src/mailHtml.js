import DOMPurify from "dompurify";

// Display-only cleanup; the original message body stays intact in the reader.
export function messagePreview(text = "", html = "") {
  let preview = text || html;
  if (/<\/?(?:html|body|div|p|br|span|table|style)\b/i.test(preview)) {
    preview = htmlToText(preview);
  }
  return preview
    .replace(/(?:[#.][\w-]+\s*)?\{(?=[^{}]*[\w-]+\s*:)[^{}]*(?:\}|$)/g, " ")
    .replace(
      /\b(?:font-family|font-size|font-weight|line-height|background(?:-color)?|color|padding|margin|display|text-align|width|height)\s*:[^;{}]*(?:;|$)/gi,
      " ",
    )
    .replace(/\[?https?:\/\/[^\s\]<>]+\]?/gi, " ")
    .replace(/(?:\*|_|=|-){4,}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 150);
}

export const textToHtml = (text = "") =>
  text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/\n/g, "<br>");

export function cleanEditorHtml(html = "") {
  const safe = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "p",
      "div",
      "br",
      "strong",
      "b",
      "em",
      "i",
      "u",
      "s",
      "a",
      "ul",
      "ol",
      "li",
      "blockquote",
      "span",
      "font",
      "strike",
      "sub",
      "sup",
      "h1",
      "h2",
      "h3",
      "h4",
      "hr",
      "img",
      "table",
      "tbody",
      "tr",
      "td",
      "th",
    ],
    ALLOWED_ATTR: [
      "href",
      "data-mymail-signature",
      "style",
      "src",
      "alt",
      "width",
      "height",
      "colspan",
      "rowspan",
      "face",
      "color",
      "size",
    ],
    ALLOW_DATA_ATTR: false,
  });
  const doc = new DOMParser().parseFromString(safe, "text/html");
  // Chromium's formatting commands emit <font>; store portable inline styles.
  doc.querySelectorAll("font").forEach((font) => {
    const span = doc.createElement("span");
    span.style.cssText = font.style.cssText;
    if (font.hasAttribute("face"))
      span.style.fontFamily = font.getAttribute("face");
    if (font.hasAttribute("color"))
      span.style.color = font.getAttribute("color");
    const sizes = ["", "10px", "13px", "16px", "18px", "24px", "32px", "48px"];
    if (sizes[font.getAttribute("size")])
      span.style.fontSize = sizes[font.getAttribute("size")];
    span.append(...font.childNodes);
    font.replaceWith(span);
  });
  const allowedStyles = new Set([
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "color",
    "background-color",
    "text-decoration",
    "text-align",
    "line-height",
    "vertical-align",
    "margin-left",
    "padding",
    "padding-left",
    "padding-right",
    "padding-top",
    "padding-bottom",
    "border",
    "border-collapse",
    "width",
    "height",
    "max-width",
  ]);
  doc.querySelectorAll("[style]").forEach((el) => {
    const clean = doc.createElement("span").style;
    for (const property of allowedStyles) {
      const value = el.style.getPropertyValue(property);
      if (value && !/url\s*\(|expression\s*\(|var\s*\(|[\\@<>]/i.test(value))
        clean.setProperty(property, value);
    }
    if (clean.cssText) el.setAttribute("style", clean.cssText);
    else el.removeAttribute("style");
  });
  doc.querySelectorAll("img").forEach((img) => {
    if (
      !/^(https:\/\/|data:image\/(?:png|jpe?g|gif|webp);base64,)/i.test(
        img.getAttribute("src") || "",
      )
    )
      img.remove();
  });
  return doc.body.innerHTML;
}

export function htmlToText(html = "") {
  const doc = new DOMParser().parseFromString(
    cleanEditorHtml(html),
    "text/html",
  );
  doc.querySelectorAll("br").forEach((el) => el.replaceWith("\n"));
  doc
    .querySelectorAll("img")
    .forEach((el) => el.replaceWith(el.alt || "[Image]"));
  doc
    .querySelectorAll("p, div, li, blockquote, h1, h2, h3, h4, tr")
    .forEach((el) => el.append("\n"));
  return doc.body.textContent.replace(/\n{3,}/g, "\n\n").trim();
}

export function withSignature(html, signature) {
  const doc = new DOMParser().parseFromString(
    cleanEditorHtml(html),
    "text/html",
  );
  const signatures = [
    ...doc.querySelectorAll("[data-mymail-signature]"),
  ].filter((el) => !el.closest("blockquote"));
  if (htmlToText(signature)) {
    const el = doc.createElement("div");
    el.setAttribute("data-mymail-signature", "true");
    el.innerHTML = "<br>" + cleanEditorHtml(signature);
    if (signatures.length) signatures[0].before(el);
    else
      doc.body.insertBefore(el, doc.body.querySelector(":scope > blockquote"));
  }
  signatures.forEach((el) => el.remove());
  return doc.body.innerHTML;
}

export function emailDocument(html, downloadImagesAutomatically = true) {
  const safe = DOMPurify.sanitize(html, {
    WHOLE_DOCUMENT: true,
    USE_PROFILES: { html: true },
    FORBID_TAGS: [
      "form",
      "input",
      "button",
      "textarea",
      "select",
      "iframe",
      "object",
      "embed",
      "base",
      "meta",
      "link",
    ],
    FORBID_ATTR: ["srcset", "background"],
  });
  const doc = new DOMParser().parseFromString(safe, "text/html");
  doc.querySelectorAll("a").forEach((el) => {
    el.setAttribute("target", "_blank");
    el.setAttribute("rel", "noopener noreferrer");
  });
  const policy = doc.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content = `default-src 'none'; script-src 'none'; img-src ${downloadImagesAutomatically ? "https: " : ""}data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`;
  doc.head.prepend(policy);
  const style = doc.createElement("style");
  style.textContent =
    "body{margin:0;padding:8px;font:14px/1.7 Arial,sans-serif;overflow-wrap:anywhere;color:#243449;background:white}img{max-width:100%;height:auto}a{color:#3268a8}blockquote{border-left:2px solid #ddd;margin-left:0;padding-left:16px}";
  doc.head.append(style);
  return "<!doctype html>" + doc.documentElement.outerHTML;
}
