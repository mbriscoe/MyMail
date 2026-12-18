export const MAIL_PAGE_SIZE = 100;

export function imapWindow(total, limit = MAIL_PAGE_SIZE) {
  return { start: Math.max(1, total - limit + 1), hasMore: total > limit };
}

export function gmailFolderOptions(folder = "Inbox", labels = {}) {
  if (folder === "Archive") return { q: "-in:inbox -in:sent -in:drafts -in:spam -in:trash" };
  if (folder === "Snoozed") return {};
  const label = { Inbox: "INBOX", Sent: "SENT", Drafts: "DRAFT", Trash: "TRASH", Spam: "SPAM", Starred: "STARRED", Important: "IMPORTANT" }[folder]
    || Object.keys(labels).find((id) => labels[id] === folder) || "INBOX";
  return { labelIds: [label] };
}

export async function gmailWindow(g, limit = MAIL_PAGE_SIZE, options = {}) {
  const messages = [];
  let pageToken;
  do {
    const { data } = await g.users.messages.list({
      userId: "me",
      maxResults: Math.min(500, limit - messages.length),
      includeSpamTrash: true,
      ...options,
      ...(pageToken ? { pageToken } : {}),
    });
    messages.push(...(data.messages || []));
    pageToken = data.nextPageToken;
  } while (pageToken && messages.length < limit);
  return { messages, hasMore: !!pageToken };
}

export async function mapMailBatch(items, map) {
  const result = [];
  // Keep larger mailbox loads within provider connection/rate limits.
  for (let offset = 0; offset < items.length; offset += 8) {
    result.push(...await Promise.all(items.slice(offset, offset + 8).map(map)));
  }
  return result;
}
