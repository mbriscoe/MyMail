import React, { useMemo, useRef, useEffect, useState } from "react";
import { ImageDown } from "lucide-react";
import { emailDocument } from "./mailHtml";

export default function EmailBody({ html, body, downloadImagesAutomatically = true }) {
  const frame = useRef(null);
  const [imagesAllowedFor, setImagesAllowedFor] = useState(null);
  const allowImages = downloadImagesAutomatically || imagesAllowedFor === html;
  const document = useMemo(
    () => (html ? emailDocument(html, allowImages) : ""),
    [html, allowImages],
  );
  const hasRemoteImages = useMemo(() => {
    if (!document) return false;
    const doc = new DOMParser().parseFromString(document, "text/html");
    return [...doc.querySelectorAll("img[src]")].some((image) =>
      /^(https:)?\/\//i.test(image.getAttribute("src").trim()),
    ) || [...doc.querySelectorAll("style, [style]")].some((element) =>
      /url\(\s*["']?(?:https:)?\/\//i.test(
        element.tagName === "STYLE" ? element.textContent : element.getAttribute("style"),
      ),
    );
  }, [document]);
  useEffect(() => {
    if (!html) return;
    let observer;
    const element = frame.current;
    const measure = () => {
      const doc = element.contentDocument;
      if (!doc?.body) return;
      element.style.height =
        Math.max(120, doc.documentElement.scrollHeight, doc.body.scrollHeight) +
        "px";
    };
    const loaded = () => {
      observer?.disconnect();
      measure();
      observer = new ResizeObserver(measure);
      if (element.contentDocument?.body)
        observer.observe(element.contentDocument.body);
    };
    element.addEventListener("load", loaded);
    loaded();
    return () => {
      observer?.disconnect();
      element.removeEventListener("load", loaded);
    };
  }, [html, document]);
  return html ? (
    <>
      {!allowImages && hasRemoteImages && (
        <div className="email-images-blocked">
          <span>Remote images are hidden.</span>
          <button
            type="button"
            title="Download images for this message"
            aria-label="Download images for this message"
            onClick={() => setImagesAllowedFor(html)}
          >
            <ImageDown size={17} />
            Download images
          </button>
        </div>
      )}
    <iframe
      ref={frame}
      className="email-html"
      title="Email message"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={document}
    />
    </>
  ) : (
    <div className="email-body">
      {(body || "").split("\n").map((p, i) => (
        <p key={i}>{p || <br />}</p>
      ))}
    </div>
  );
}
