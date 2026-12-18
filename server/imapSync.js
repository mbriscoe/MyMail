import { imapWindow } from "./mailPaging.js";

// IMAP bodies are immutable for a UID within one UIDVALIDITY generation.
export async function syncImapFolder(client, state, folder, limit, parse) {
  const validity = String(client.mailbox.uidValidity);
  let cache = state.get(folder);
  if (!cache || cache.validity !== validity || client.mailbox.uidValidity === undefined) {
    cache = { validity, messages: new Map() };
    state.set(folder, cache);
  }
  const window = imapWindow(client.mailbox.exists, limit);
  if (!client.mailbox.exists) {
    cache.messages.clear();
    return { messages: [], hasMore: false };
  }
  const flags = [];
  for await (const message of client.fetch(`${window.start}:*`, { uid: true, flags: true })) {
    flags.push(message);
  }
  const missing = flags.filter((message) => !cache.messages.has(message.uid));
  for (let offset = 0; offset < missing.length; offset += 100) {
    const range = missing.slice(offset, offset + 100).map((message) => message.uid).join(",");
    for await (const message of client.fetch(range, { uid: true, source: true }, { uid: true })) {
      if (message.source) cache.messages.set(message.uid, await parse(message.source));
    }
  }
  const loaded = new Set(flags.map((message) => message.uid));
  for (const uid of cache.messages.keys()) if (!loaded.has(uid)) cache.messages.delete(uid);
  return {
    hasMore: window.hasMore,
    messages: flags.filter((message) => cache.messages.has(message.uid)).map((message) => ({
      uid: message.uid, flags: message.flags, parsed: cache.messages.get(message.uid),
    })),
  };
}
