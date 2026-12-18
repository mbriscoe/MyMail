import { test } from "node:test";
import assert from "node:assert/strict";
import nodemailer from "nodemailer";
import { simpleParser } from "mailparser";
import { messageContent, outgoingContent } from "./mailContent.js";

test("outgoing mail round-trips HTML and a plain-text alternative through MIME", async () => {
  const transport = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
  });
  const { message } = await transport.sendMail({
    from: "alice@example.com",
    to: "bob@example.com",
    subject: "Rich message",
    ...outgoingContent(
      "Hello Bob\nAlice",
      "<p>Hello <b>Bob</b></p><p>Alice</p>",
    ),
  });
  const parsed = await simpleParser(message);
  const content = messageContent(parsed);
  assert.match(message.toString(), /multipart\/alternative/);
  assert.match(content.body, /Hello Bob\nAlice/);
  assert.match(content.html, /<b>Bob<\/b>/);
  assert.equal(content.preview, "Hello Bob Alice");
});
test("HTML-only mail retains its formatted body and plain mail has a text fallback", async () => {
  const transport = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
  });
  const { message } = await transport.sendMail({
    from: "a@example.com",
    to: "b@example.com",
    html: "<h1>Welcome</h1>",
  });
  assert.match(
    messageContent(await simpleParser(message)).html,
    /<h1>Welcome<\/h1>/,
  );
  assert.deepEqual(messageContent({ text: "Plain message" }), {
    body: "Plain message",
    html: null,
    preview: "Plain message",
  });
});
