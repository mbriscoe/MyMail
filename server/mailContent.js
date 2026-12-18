export function messageContent(parsed) {
  return {
    body: parsed.text || "",
    html: parsed.html || null,
    preview: (parsed.text || "").replace(/\s+/g, " ").slice(0, 150),
  };
}

export function outgoingContent(body, html) {
  return { text: body, html: html || undefined };
}
