import { test, before } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
let cleanEditorHtml,
  htmlToText,
  textToHtml,
  withSignature,
  emailDocument,
  messagePreview;
before(async () => {
  const { window } = new JSDOM("");
  globalThis.window = window;
  globalThis.DOMParser = window.DOMParser;
  ({
    cleanEditorHtml,
    htmlToText,
    textToHtml,
    withSignature,
    emailDocument,
    messagePreview,
  } = await import("./mailHtml.js"));
});
test("message previews remove link and formatting noise while preserving readable text", () => {
  assert.equal(
    messagePreview(
      "[https://example.com/tracking] Hello Mark,\n your order is ready.",
    ),
    "Hello Mark, your order is ready.",
  );
  assert.equal(
    messagePreview(
      "Thanks for your purchase! **** {font-family:Arial!important;font-size:12px;} Payment received.",
    ),
    "Thanks for your purchase! Payment received.",
  );
  assert.equal(
    messagePreview(
      "Your payment succeeded {font-family:Arial!important;font-size:12",
    ),
    "Your payment succeeded",
  );
  assert.equal(
    messagePreview(
      "",
      "<style>p{color:red}</style><p>Hello &amp; welcome</p><script>bad()</script>",
    ),
    "Hello & welcome",
  );
  assert.equal(
    messagePreview("Meet at 12:30. Use {reference} in your reply."),
    "Meet at 12:30. Use {reference} in your reply.",
  );
  assert.equal(messagePreview("a".repeat(200)).length, 150);
});
test("plain-text migration escapes markup and preserves line breaks", () => {
  const text = 'Hello <Alice> & "Bob"\nSecond line';
  assert.equal(htmlToText(textToHtml(text)), text);
});
test("editor preserves formatting while removing active content and styling", () => {
  const html = cleanEditorHtml(
    '<b>Hello</b><a href="javascript:alert(1)">bad</a><img src=x onerror="alert(1)"><style>body{display:none}</style><div style="position:fixed" onclick="alert(1)">Text</div>',
  );
  assert.match(html, /<b>Hello<\/b>/);
  assert.doesNotMatch(
    html,
    /javascript:|onerror|onclick|<img|<style|position:/,
  );
});
test("switching accounts replaces only the signature and clearing removes it", () => {
  const html = withSignature("<p>My <b>message</b></p>", "<p>Alice</p>");
  const switched = withSignature(html, "<p>Bob</p>");
  assert.match(switched, /My <b>message<\/b>/);
  assert.equal((switched.match(/data-mymail-signature/g) || []).length, 1);
  assert.doesNotMatch(switched, /Alice/);
  assert.match(switched, /Bob/);
  assert.equal(withSignature(switched, ""), "<p>My <b>message</b></p>");
});
test("rich signature styles, pasted tables and embedded logos survive cleanup and insertion", () => {
  const signature =
    '<table><tr><td><img src="data:image/png;base64,abc" alt="Logo" width="80"></td><td><font face="Georgia" size="5" color="#123456">Alice</font><p style="text-align:center;background-color:yellow;position:fixed;background-image:url(https://bad.example)">Role</p></td></tr></table>';
  const clean = cleanEditorHtml(signature);
  assert.match(clean, /font-family: Georgia/);
  assert.match(clean, /font-size: 24px/);
  assert.match(clean, /color: rgb\(18, 52, 86\)/);
  assert.match(clean, /text-align: center/);
  assert.match(clean, /background-color: yellow/);
  assert.match(clean, /<table>/);
  assert.match(clean, /<img.*alt="Logo"/);
  assert.doesNotMatch(clean, /position|background-image|bad\.example|<font/);
  assert.equal(cleanEditorHtml(clean), clean);
  assert.match(withSignature("Hello", signature), /font-size: 24px/);
  assert.match(
    withSignature("Hello", '<img src="https://example.com/logo.png">'),
    /<img/,
  );
  assert.equal(htmlToText(signature), "LogoAliceRole");
});
test("rich editor rejects active images, attributes and CSS while retaining safe presentation", () => {
  const clean = cleanEditorHtml(
    '<img src="javascript:alert(1)" onerror="bad()"><img src="data:image/svg+xml;base64,abc"><img src="file:///secret.png"><span style="color:red;position:absolute;z-index:999;display:none;background-image:url(https://bad.example)" onclick="bad()">Safe</span>',
  );
  assert.equal(clean, '<span style="color: red;">Safe</span>');
});
test("account changes preserve quoted signatures and keep the new signature before the quote", () => {
  const html =
    '<p>Reply</p><div data-mymail-signature="true">Alice</div><blockquote><div data-mymail-signature="true">Original sender</div></blockquote>';
  const result = withSignature(html, "Bob");
  assert.doesNotMatch(result, /Alice/);
  assert.match(result, /Original sender/);
  assert.ok(result.indexOf("Bob") < result.indexOf("<blockquote>"));
});
test("reader preserves email layout in an isolated document and blocks scripts and forms", () => {
  const html = emailDocument(
    '<html><head><style>td{color:red}</style></head><body><table><tr><td>Mail</td></tr></table><a href="https://example.com">Link</a><script>alert(1)</script><form action="https://example.com"><input></form><img src=x onerror="alert(1)"></body></html>',
  );
  assert.match(html, /<table>/);
  assert.match(html, /td\{color:red\}/);
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /target="_blank"/);
  assert.match(html, /noopener noreferrer/);
  assert.doesNotMatch(html, /<script|onerror|<form|<input/);
});

test("image preference blocks remote images including CSS images while allowing embedded images", () => {
  const html =
    '<img src="https://example.com/image.png"><img src="data:image/png;base64,abc"><style>body{background-image:url(https://example.com/background.png)}</style>';
  const policy = (enabled) =>
    new DOMParser()
      .parseFromString(emailDocument(html, enabled), "text/html")
      .querySelector('meta[http-equiv="Content-Security-Policy"]').content;
  assert.match(policy(true), /img-src https: data:;/);
  assert.match(policy(false), /img-src data:;/);
  assert.doesNotMatch(policy(false), /https:/);
  assert.match(emailDocument(html), /img-src https: data:;/);
});
