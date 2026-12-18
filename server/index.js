import "dotenv/config";
import { eventBody, mapEvent } from "./calendar.js";
import { loadUKHolidays } from "./ukHolidays.js";
import { messageContent, outgoingContent } from "./mailContent.js";
import { monitorMailbox } from "./mailMonitor.js";
import { MAIL_PAGE_SIZE, mapMailBatch, gmailFolderOptions } from "./mailPaging.js";
import { GMAIL_PAGE_SIZE, createGmailQueue, syncGmail, isGmailQuotaError } from "./gmailSync.js";
import { syncImapFolder } from "./imapSync.js";
import { syncAccounts } from "./accountSync.js";
import express from "express";
import crypto from "node:crypto";
import { ImapFlow } from "imapflow";
import nodemailer from "nodemailer";
import { simpleParser } from "mailparser";
import { google } from "googleapis";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { EventEmitter } from "node:events";

export const desktopEvents = new EventEmitter();
const desktopMode = process.env.MYMAIL_DESKTOP === "1";
const desktopAccounts = new Map();
let persistAccounts = async () => {};
export function configureDesktopAccounts(accounts, persist) {
  for (const a of accounts) desktopAccounts.set(a.id, a);
  persistAccounts = () => persist([...desktopAccounts.values()]);
}

const app = express(),
  port = Number(process.env.PORT || 3001),
  sessions = new Map(),
  states = new Map();
const webOrigin = process.env.APP_ORIGIN || "http://127.0.0.1:5173";
app.use(express.json({ limit: "25mb" }));
app.use((req, res, next) => {
  if (
    desktopMode &&
    req.path.startsWith("/api/") &&
    req.path !== "/api/auth/google/callback" &&
    req.headers["x-mymail-desktop"] !== process.env.MYMAIL_DESKTOP_TOKEN
  ) {
    return res.status(403).json({
      error: "This endpoint is available only inside MyMail desktop.",
    });
  }
  next();
});
// This is a local, single-user server. Sessions and credentials never go to disk.
app.use((req, res, next) => {
  if (req.headers.origin && req.headers.origin !== webOrigin)
    return res.status(403).json({ error: "Untrusted request origin" });
  if (
    req.headers["sec-fetch-site"] === "cross-site" &&
    !req.path.startsWith("/api/auth/google/callback")
  )
    return res.status(403).json({ error: "Cross-site request rejected" });
  next();
});
app.use((req, res, next) => {
  let sid = req.headers.cookie
    ?.split(";")
    .map((s) => s.trim())
    .find((s) => s.startsWith("mymail="))
    ?.slice(7);
  if (!sid || !sessions.has(sid)) {
    sid = crypto.randomBytes(32).toString("hex");
    sessions.set(sid, new Map());
    res.setHeader(
      "Set-Cookie",
      `mymail=${sid}; HttpOnly; SameSite=Lax; Path=/; Max-Age=28800`,
    );
  }
  req.sid = sid;
  req.accounts = desktopMode ? desktopAccounts : sessions.get(sid);
  next();
});
const safe = (a) => ({
  id: a.id,
  email: a.email,
  type: a.type,
  ...(a.mailHasMore !== undefined ? { mailHasMore: a.mailHasMore } : {}),
  ...(a.mailFolder ? { mailFolder: a.mailFolder } : {}),
  ...(a.folders ? { folders: a.folders } : {}),
});
const imapFolderName = (box) =>
  box.path === "INBOX"
    ? "Inbox"
    : {
        "\\Sent": "Sent",
        "\\Drafts": "Drafts",
        "\\Archive": "Archive",
        "\\Trash": "Trash",
        "\\Junk": "Spam",
      }[box.specialUse] || box.path;
async function discoverFolders(a) {
  if (a.type === "google") {
    const { data } = await gmailRequest(a, "users.labels.list", { userId: "me" });
    a.gmailFolders = Object.fromEntries(
      (data.labels || [])
        .filter(
          (l) =>
            l.type === "user" ||
            ["INBOX", "SENT", "DRAFT", "TRASH", "SPAM"].includes(l.id),
        )
        .map((l) => [
          l.id,
          {
            INBOX: "Inbox",
            SENT: "Sent",
            DRAFT: "Drafts",
            TRASH: "Trash",
            SPAM: "Spam",
          }[l.id] || l.name,
        ]),
    );
    a.folders = Object.values(a.gmailFolders);
  } else {
    a.folders = await withImap(a, async (c) =>
      (await c.list())
        .filter((b) => !b.flags.has("\\Noselect"))
        .map(imapFolderName),
    );
  }
}
const route = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res)).catch(next);
const getAccount = (req, id) => {
  const a = req.accounts.get(id);
  if (!a) throw new Error("Account is disconnected. Reconnect in Settings.");
  return a;
};
const oauth = () =>
  new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.GOOGLE_REDIRECT_URI ||
      `http://127.0.0.1:${port}/api/auth/google/callback`,
  );
function googleAuth(a) {
  const auth = oauth();
  auth.setCredentials(a.tokens);
  auth.on("tokens", (t) => {
    a.tokens = { ...a.tokens, ...t };
    persistAccounts().catch(() => desktopEvents.emit("storage-error"));
  });
  return auth;
}
const gmail = (a) => google.gmail({ version: "v1", auth: googleAuth(a) });
const gmailRuntime = new WeakMap();
const gmailQueues = new Map();
function gmailState(a) {
  if (!gmailRuntime.has(a)) {
    const key = a.email.toLowerCase();
    if (!gmailQueues.has(key)) gmailQueues.set(key, createGmailQueue());
    gmailRuntime.set(a, { queue: gmailQueues.get(key), cache: new Map() });
  }
  return gmailRuntime.get(a);
}
function gmailRequest(a, method, params) {
  const client = gmail(a);
  const parts = method.split(".");
  const name = parts.pop();
  const resource = parts.reduce((target, part) => target[part], client);
  const cost = method === "users.messages.get" ? 60
    : method === "users.messages.send" ? 100
    : method === "users.messages.trash" ? 20
    : method === "users.history.list" ? 2
    : ["users.getProfile", "users.labels.list"].includes(method) ? 1 : 5;
  return gmailState(a).queue(() => resource[name](params, { retry: false }), {
    cost, retry: ["list", "get", "getProfile"].includes(name),
  });
}
const monitors = new WeakMap();
function subscribeMail(account, listener) {
  let monitor = monitors.get(account);
  if (!monitor) {
    const listeners = new Set();
    const stop = monitorMailbox(account, {
      createImap: (a) =>
        new ImapFlow({
          host: a.imapHost,
          port: a.imapPort,
          secure: true,
          auth: { user: a.email, pass: a.password },
          logger: false,
          connectionTimeout: 15000,
          socketTimeout: 0,
          maxIdleTime: 240000,
        }),
      getHistoryId: async (a) =>
        (await gmailRequest(a, "users.getProfile", { userId: "me" })).data.historyId,
      changed: () => {
        for (const fn of listeners) fn();
      },
    });
    monitor = { listeners, stop };
    monitors.set(account, monitor);
  }
  monitor.listeners.add(listener);
  return () => {
    monitor.listeners.delete(listener);
    if (!monitor.listeners.size) {
      monitor.stop();
      monitors.delete(account);
    }
  };
}
async function withImap(a, fn) {
  const client = new ImapFlow({
    host: a.imapHost,
    port: a.imapPort,
    secure: true,
    auth: { user: a.email, pass: a.password },
    logger: false,
    connectionTimeout: 15000,
    socketTimeout: 30000,
  });
  try {
    await client.connect();
    return await fn(client);
  } finally {
    await client.logout().catch(() => {});
  }
}
function mapParsed(p, base) {
  return {
    ...base,
    name:
      p.from?.value?.[0]?.name ||
      p.from?.value?.[0]?.address ||
      "Unknown sender",
    email: p.from?.value?.[0]?.address || "",
    to: p.to?.text || "",
    subject: p.subject || "(No subject)",
    ...messageContent(p),
    color: "#dce8dc",
    time: p.date
      ? new Date(p.date).toLocaleDateString("en-GB", {
          month: "short",
          day: "numeric",
        })
      : "",
    attachments: p.attachments.map((x) => ({
      name: x.filename || "Attachment",
      size: Math.round(x.size / 1024) + " KB",
    })),
    live: true,
  };
}
async function gmailMessages(a, folder = "Inbox", older = false) {
  const g = { users: {
    getProfile: (params) => gmailRequest(a, "users.getProfile", params),
    history: { list: (params) => gmailRequest(a, "users.history.list", params) },
    messages: {
      list: (params) => gmailRequest(a, "users.messages.list", params),
      get: (params) => gmailRequest(a, "users.messages.get", params),
    },
  } };
  const options = gmailFolderOptions(folder, a.gmailFolders);
  const key = JSON.stringify(options);
  const previousLimit = a.gmailFolderLimits?.[key] || GMAIL_PAGE_SIZE;
  const limit = previousLimit + (older ? GMAIL_PAGE_SIZE : 0);
  const { messages, hasMore } = await syncGmail(g, gmailState(a), limit, options);
  if (older) {
    a.gmailFolderLimits = { ...a.gmailFolderLimits, [key]: limit };
    await persistAccounts();
  }
  a.mailHasMore = hasMore;
  a.mailFolder = folder;
  return mapMailBatch(
    messages, async (d) => {
      const p = d.parsed || (d.parsed = await simpleParser(Buffer.from(d.raw, "base64url")));
      const labels = d.labelIds || [];
      return mapParsed(p, {
        id: d.id,
        account: a.id,
        folders: labels.map((id) => a.gmailFolders?.[id]).filter(Boolean),
        folder: labels.includes("TRASH")
          ? "Trash"
          : labels.includes("SPAM")
            ? "Spam"
            : labels.includes("DRAFT")
              ? "Drafts"
              : labels.includes("INBOX")
                ? "Inbox"
                : labels.includes("SENT")
                  ? "Sent"
                  : "Archive",
        unread: labels.includes("UNREAD"),
        starred: labels.includes("STARRED"),
      });
    },
  );
}
const imapRuntime = new WeakMap();
async function imapMessages(a) {
  if (!imapRuntime.has(a)) imapRuntime.set(a, new Map());
  return withImap(a, async (c) => {
    const boxes = await c.list(),
      result = [];
    let hasMore = false;
    a.folders = boxes
      .filter((b) => !b.flags.has("\\Noselect"))
      .map(imapFolderName);
    for (const box of boxes.filter((b) => !b.flags.has("\\Noselect"))) {
      const lock = await c.getMailboxLock(box.path);
      try {
        const window = await syncImapFolder(c, imapRuntime.get(a), box.path, a.messageLimit || MAIL_PAGE_SIZE, simpleParser);
        hasMore ||= window.hasMore;
        for (const m of window.messages) {
          result.push(
            mapParsed(m.parsed, {
              id: `${encodeURIComponent(box.path)}:${m.uid}`,
              account: a.id,
              folder: imapFolderName(box),
              unread: !m.flags.has("\\Seen"),
              starred: m.flags.has("\\Flagged"),
            }),
          );
        }
      } finally {
        lock.release();
      }
    }
    a.mailHasMore = hasMore;
    return result.reverse();
  });
}
const accountMailJobs = new WeakMap();
function loadAccountMail(a, older, folder = "Inbox") {
  if (accountMailJobs.has(a)) return accountMailJobs.get(a);
  const previousLimit = a.messageLimit;
  const job = (async () => {
    try {
      if (older && a.type !== "google") {
        const step = a.type === "google" ? GMAIL_PAGE_SIZE : MAIL_PAGE_SIZE;
        a.messageLimit = (a.messageLimit || step) + step;
      }
      if (a.type === "google") await discoverFolders(a);
      return await (a.type === "google" ? gmailMessages(a, folder, older) : imapMessages(a));
    } catch (error) {
      a.messageLimit = previousLimit;
      throw error;
    } finally {
      accountMailJobs.delete(a);
    }
  })();
  accountMailJobs.set(a, job);
  return job;
}
const describeProviderError = (error) => isGmailQuotaError(error)
  ? "Gmail is temporarily limiting requests. Please try syncing again shortly."
  : error.message || "The provider could not complete this request.";
const mapContact = (p, a) => ({
  id: p.resourceName,
  name:
    p.names?.[0]?.displayName ||
    p.emailAddresses?.[0]?.value ||
    "Unnamed contact",
  email: p.emailAddresses?.[0]?.value || "",
  company: p.organizations?.[0]?.name || "",
  phone: p.phoneNumbers?.[0]?.value || "",
  color: "#dce8dc",
  live: true,
  account: a.id,
});
async function googleData(a) {
  const auth = googleAuth(a);
  const [ev, ct] = await Promise.all([
    google.calendar({ version: "v3", auth }).events.list({
      calendarId: "primary",
      timeMin: new Date(
        new Date().getFullYear(),
        new Date().getMonth() - 1,
        1,
      ).toISOString(),
      maxResults: 250,
      singleEvents: true,
      orderBy: "startTime",
    }),
    google.people({ version: "v1", auth }).people.connections.list({
      resourceName: "people/me",
      personFields: "names,emailAddresses,phoneNumbers,organizations",
      pageSize: 100,
    }),
  ]);
  return {
    events: (ev.data.items || [])
      .filter((e) => e.status !== "cancelled")
      .map((e) => mapEvent(e, a)),
    contacts: (ct.data.connections || []).map((p) => mapContact(p, a)),
  };
}
app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.get("/api/holidays/uk", route(async (_req, res) => res.json(await loadUKHolidays())));
app.get("/api/mail/stream", (req, res) => {
  res.set({
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    Connection: "keep-alive",
  });
  res.flushHeaders();
  const send = (accountId) => {
    if (!res.destroyed && req.accounts.has(accountId))
      res.write(`data: ${JSON.stringify({ accountId })}\n\n`);
  };
  const stops = [...req.accounts.values()].map((a) =>
    subscribeMail(a, () => send(a.id)),
  );
  // Refresh once on reconnect, including Gmail's initial history baseline.
  for (const a of req.accounts.values()) send(a.id);
  const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 20000);
  const fallback = setInterval(() => {
    for (const a of req.accounts.values()) send(a.id);
  }, 60000);
  res.on("close", () => {
    clearInterval(heartbeat);
    clearInterval(fallback);
    for (const stop of stops) stop();
  });
});
app.get(
  "/api/accounts",
  route(async (req, res) => {
    const accounts = [...req.accounts.values()];
    await Promise.all(accounts.map((a) => discoverFolders(a).catch(() => {})));
    res.json(accounts.map(safe));
  }),
);
app.delete(
  "/api/accounts/:id",
  route(async (req, res) => {
    const account = req.accounts.get(req.params.id);
    monitors.get(account)?.stop();
    req.accounts.delete(req.params.id);
    await persistAccounts();
    res.json({ ok: true });
  }),
);
app.post(
  "/api/accounts/imap",
  route(async (req, res) => {
    const { email, password, imapHost, smtpHost } = req.body,
      imapPort = Number(req.body.imapPort),
      smtpPort = Number(req.body.smtpPort);
    if (
      !email ||
      !password ||
      !imapHost ||
      !smtpHost ||
      ![993].includes(imapPort) ||
      ![465, 587].includes(smtpPort)
    )
      return res.status(400).json({
        error:
          "Enter email, password, IMAP server (993), and SMTP server (465 or 587).",
      });
    const a = {
      id: crypto.randomUUID(),
      type: "imap",
      email,
      password,
      imapHost,
      imapPort,
      smtpHost,
      smtpPort,
    };
    await withImap(a, async () => {});
    await nodemailer
      .createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpPort === 465,
        requireTLS: true,
        auth: { user: email, pass: password },
        connectionTimeout: 15000,
      })
      .verify();
    req.accounts.set(a.id, a);
    await persistAccounts();
    res.json(safe(a));
  }),
);
app.get(
  "/api/auth/google",
  route(async (req, res) => {
    if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET)
      return res.status(400).json({
        error: desktopMode
          ? "Google setup needed: press Alt to open the menu, choose File → Google connection setup, enter GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, then restart MyMail. Enable Gmail, Calendar and People APIs in Google Cloud."
          : "Google setup needed: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env, enable Gmail, Calendar and People APIs, then restart the server. See README.",
      });
    const state = crypto.randomBytes(24).toString("hex");
    states.set(state, { sid: req.sid, expires: Date.now() + 600000 });
    res.json({
      url: oauth().generateAuthUrl({
        access_type: "offline",
        prompt: "consent",
        state,
        scope: [
          "https://www.googleapis.com/auth/gmail.modify",
          "https://www.googleapis.com/auth/calendar.events",
          "https://www.googleapis.com/auth/contacts",
        ],
      }),
    });
  }),
);
app.get(
  "/api/auth/google/callback",
  route(async (req, res) => {
    const state = states.get(req.query.state);
    states.delete(req.query.state);
    if (
      !state ||
      state.expires < Date.now() ||
      (!desktopMode && state.sid !== req.sid) ||
      !req.query.code
    )
      return res.redirect(webOrigin + "/?error=oauth");
    const auth = oauth();
    const { tokens } = await auth.getToken(req.query.code);
    auth.setCredentials(tokens);
    const { data } = await google
      .gmail({ version: "v1", auth })
      .users.getProfile({ userId: "me" });
    const a = {
      id: crypto.randomUUID(),
      type: "google",
      email: data.emailAddress,
      tokens,
    };
    req.accounts.set(a.id, a);
    await persistAccounts();
    if (desktopMode) {
      desktopEvents.emit("google-connected");
      return res
        .type("html")
        .send(
          '<!doctype html><title>MyMail connected</title><body style="font-family:system-ui;padding:60px;color:#173e35"><h1>Your Google account is connected.</h1><p>Return to MyMail. You can close this browser tab.</p></body>',
        );
    }
    res.redirect(webOrigin + "/?connected=google");
  }),
);
app.get(
  "/api/sync",
  route(async (req, res) => {
    if (req.query.older === "1" && !req.query.accountId)
      return res.status(400).json({ error: "Choose an account to load older messages." });
    const accounts = req.query.accountId
      ? [getAccount(req, req.query.accountId)]
      : [...req.accounts.values()];
    const result = await syncAccounts(accounts, {
      mailOnly: req.query.mailOnly === "1", safe,
      loadMail: (a) => loadAccountMail(a, req.query.older === "1", typeof req.query.folder === "string" ? req.query.folder : "Inbox"),
      loadGoogleData: googleData, describeError: describeProviderError,
    });
    res.json(result);
  }),
);
app.post(
  "/api/messages/action",
  route(async (req, res) => {
    const { id, accountId, patch } = req.body,
      a = getAccount(req, accountId);
    if (a.type === "google") {
      const add = [],
        remove = [];
      if ("unread" in patch) (patch.unread ? add : remove).push("UNREAD");
      if ("starred" in patch) (patch.starred ? add : remove).push("STARRED");
      if (patch.folder === "Trash") {
        await gmailRequest(a, "users.messages.trash", { userId: "me", id });
      } else {
        if (patch.folder === "Archive") remove.push("INBOX");
        if (patch.folder === "Inbox") {
          if (req.body.folder === "Trash") {
            await gmailRequest(a, "users.messages.untrash", { userId: "me", id });
          }
          add.push("INBOX");
        }
        if (add.length || remove.length)
          await gmailRequest(a, "users.messages.modify", {
            userId: "me",
            id,
            requestBody: { addLabelIds: add, removeLabelIds: remove },
          });
      }
      gmailState(a).cache.delete(id);
    } else {
      await withImap(a, async (c) => {
        const idx = id.lastIndexOf(":"),
          box = decodeURIComponent(id.slice(0, idx)),
          uid = Number(id.slice(idx + 1)),
          lock = await c.getMailboxLock(box);
        try {
          if ("unread" in patch)
            await c[patch.unread ? "messageFlagsRemove" : "messageFlagsAdd"](
              uid,
              ["\\Seen"],
              { uid: true },
            );
          if ("starred" in patch)
            await c[patch.starred ? "messageFlagsAdd" : "messageFlagsRemove"](
              uid,
              ["\\Flagged"],
              { uid: true },
            );
          if (patch.folder) {
            const boxes = await c.list();
            const special = {
              Archive: "\\Archive",
              Trash: "\\Trash",
              Inbox: "\\Inbox",
            }[patch.folder];
            const target =
              patch.folder === "Inbox"
                ? "INBOX"
                : boxes.find((b) => b.specialUse === special)?.path;
            if (!target)
              throw new Error(`Your server has no ${patch.folder} folder.`);
            await c.messageMove(uid, target, { uid: true });
          }
        } finally {
          lock.release();
        }
      });
    }
    res.json({ ok: true });
  }),
);
app.post(
  "/api/send",
  route(async (req, res) => {
    const {
        accountId,
        to,
        cc,
        bcc,
        subject,
        body,
        html,
        attachments = [],
      } = req.body,
      a = getAccount(req, accountId);
    if (
      typeof to !== "string" ||
      !to.includes("@") ||
      typeof body !== "string" ||
      (html !== undefined && typeof html !== "string") ||
      typeof subject !== "string"
    )
      return res
        .status(400)
        .json({ error: "Recipient, subject and message are required." });
    const options = {
      from: a.email,
      to,
      cc,
      bcc,
      subject,
      ...outgoingContent(body, html),
      attachments: attachments.map((f) => ({
        filename: f.filename,
        content: Buffer.from(f.content, "base64"),
      })),
    };
    if (a.type === "google") {
      const transport = nodemailer.createTransport({
        streamTransport: true,
        buffer: true,
        newline: "unix",
      });
      const msg = await transport.sendMail(options);
      await gmailRequest(a, "users.messages.send", {
        userId: "me",
        requestBody: { raw: msg.message.toString("base64url") },
      });
    } else {
      const transport = nodemailer.createTransport({
        host: a.smtpHost,
        port: a.smtpPort,
        secure: a.smtpPort === 465,
        requireTLS: true,
        auth: { user: a.email, pass: a.password },
        connectionTimeout: 15000,
      });
      const sent = await transport.sendMail(options);
      if (!sent.accepted?.length)
        throw new Error("SMTP server did not accept the recipient");
      try {
        await withImap(a, async (c) => {
          const boxes = await c.list(),
            sentBox = boxes.find((b) => b.specialUse === "\\Sent");
          if (sentBox) {
            const raw = await nodemailer
              .createTransport({ streamTransport: true, buffer: true })
              .sendMail(options);
            await c.append(sentBox.path, raw.message, ["\\Seen"]);
          }
        });
      } catch {
        /* Delivery succeeded; a Sent-folder copy may be unavailable. */
      }
    }
    res.json({ ok: true });
  }),
);
app.get(
  "/api/attachments",
  route(async (req, res) => {
    const a = getAccount(req, req.query.accountId);
    let parsed;
    if (a.type === "google") {
      const { data } = await gmailRequest(a, "users.messages.get", {
        userId: "me",
        id: req.query.messageId,
        format: "raw",
      });
      parsed = await simpleParser(Buffer.from(data.raw, "base64url"));
    } else
      parsed = await withImap(a, async (c) => {
        const id = req.query.messageId,
          idx = id.lastIndexOf(":"),
          lock = await c.getMailboxLock(decodeURIComponent(id.slice(0, idx)));
        try {
          const m = await c.fetchOne(
            Number(id.slice(idx + 1)),
            { source: true },
            { uid: true },
          );
          return await simpleParser(m.source);
        } finally {
          lock.release();
        }
      });
    const f = parsed.attachments[Number(req.query.index)];
    if (!f) return res.status(404).json({ error: "Attachment not found" });
    res.attachment(f.filename || "attachment");
    res.type(f.contentType);
    res.send(f.content);
  }),
);
app.post(
  "/api/events",
  route(async (req, res) => {
    const a = getAccount(req, req.body.accountId);
    if (a.type !== "google")
      throw new Error("Connect Google to sync your calendar");
    const requestBody = eventBody(req.body);
    const { data } = await google
      .calendar({ version: "v3", auth: googleAuth(a) })
      .events.insert({
        calendarId: "primary",
        requestBody,
      });
    res.json(mapEvent(data, a));
  }),
);
app.delete(
  "/api/events/:id",
  route(async (req, res) => {
    const a = getAccount(req, req.body.accountId);
    await google
      .calendar({ version: "v3", auth: googleAuth(a) })
      .events.delete({ calendarId: "primary", eventId: req.params.id });
    res.json({ ok: true });
  }),
);
app.patch(
  "/api/events/:id",
  route(async (req, res) => {
    const a = getAccount(req, req.body.accountId);
    const requestBody = eventBody(req.body, { patch: true });
    const { data } = await google
      .calendar({ version: "v3", auth: googleAuth(a) })
      .events.patch({
        calendarId: "primary",
        eventId: req.params.id,
        requestBody,
      });
    res.json(mapEvent(data, a));
  }),
);
app.post(
  "/api/contacts",
  route(async (req, res) => {
    const a = getAccount(req, req.body.accountId);
    if (a.type !== "google")
      throw new Error("Connect Google to sync your contacts");
    const { name, email, phone, company } = req.body;
    if (!name || !email) throw new Error("Name and email are required");
    const { data } = await google
      .people({ version: "v1", auth: googleAuth(a) })
      .people.createContact({
        requestBody: {
          names: [{ givenName: name }],
          emailAddresses: [{ value: email }],
          phoneNumbers: phone ? [{ value: phone }] : [],
          organizations: company ? [{ name: company }] : [],
        },
        personFields: "names,emailAddresses,phoneNumbers,organizations",
      });
    res.json(mapContact(data, a));
  }),
);
app.delete(
  "/api/contacts/:id",
  route(async (req, res) => {
    const a = getAccount(req, req.body.accountId);
    await google
      .people({ version: "v1", auth: googleAuth(a) })
      .people.deleteContact({ resourceName: req.params.id });
    res.json({ ok: true });
  }),
);
app.patch(
  "/api/contacts/:id",
  route(async (req, res) => {
    const a = getAccount(req, req.body.accountId);
    const { name, email, phone, company } = req.body;
    if (!name || !email) throw new Error("Name and email are required");
    const people = google.people({ version: "v1", auth: googleAuth(a) }).people;
    const { data: old } = await people.get({
      resourceName: req.params.id,
      personFields: "metadata,names,emailAddresses,phoneNumbers,organizations",
    });
    const { data } = await people.updateContact({
      resourceName: req.params.id,
      updatePersonFields: "names,emailAddresses,phoneNumbers,organizations",
      personFields: "names,emailAddresses,phoneNumbers,organizations",
      requestBody: {
        etag: old.etag,
        metadata: old.metadata,
        names: [{ givenName: name }],
        emailAddresses: [{ value: email }],
        phoneNumbers: phone ? [{ value: phone }] : [],
        organizations: company ? [{ name: company }] : [],
      },
    });
    res.json(mapContact(data, a));
  }),
);
const dirname = path.dirname(fileURLToPath(import.meta.url));
app.use(express.static(path.join(dirname, "../dist")));
app.use((err, req, res, _next) => {
  console.error(`${req.method} ${req.path}: ${err.code || err.name}`);
  res.status(400).json({
    error: describeProviderError(err),
  });
});
export const server = app.listen(port, "127.0.0.1", () =>
  console.log(`MyMail API: http://127.0.0.1:${port}`),
);
