import { gmailWindow, mapMailBatch } from "./mailPaging.js";

export const GMAIL_PAGE_SIZE = 50;

export function isGmailQuotaError(error) {
  const status = Number(error.response?.status || error.code);
  const details = error.response?.data?.error;
  return status === 429 || (status === 403 && (
    /quota|rate.?limit|resource.exhausted/i.test(details?.message || error.message || "") ||
    !!details?.errors?.some((entry) => /rateLimitExceeded|userRateLimitExceeded|quotaExceeded/.test(entry.reason))
  ));
}

// One queue per account, shared by sync, monitoring and message actions.
export function createGmailQueue({
  now = Date.now,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  budget = 4500,
  period = 60000,
} = {}) {
  let tail = Promise.resolve(), used = [], blockedUntil = 0;
  return (request, { cost = 1, retry = true } = {}) => {
    const run = async () => {
      for (let attempt = 0; ; attempt++) {
        used = used.filter((entry) => entry.time > now() - period);
        while (now() < blockedUntil || used.reduce((sum, entry) => sum + entry.cost, 0) + cost > budget) {
          const budgetWait = used.reduce((sum, entry) => sum + entry.cost, 0) + cost > budget
            ? used[0].time + period - now() : 0;
          const wait = Math.max(blockedUntil - now(), budgetWait, 1);
          await sleep(wait);
          used = used.filter((entry) => entry.time > now() - period);
        }
        used.push({ time: now(), cost });
        try { return await request(); }
        catch (error) {
          const status = Number(error.response?.status || error.code);
          const quota = isGmailQuotaError(error);
          if (!quota && ![500, 502, 503, 504].includes(status)) throw error;
          const header = error.response?.headers;
          const retryAfter = header?.get?.("retry-after") ?? header?.["retry-after"];
          const retryMs = retryAfter && !Number.isFinite(Number(retryAfter))
            ? Date.parse(retryAfter) - now() : Number(retryAfter || 0) * 1000;
          const wait = Math.max((quota ? period : 1000) * 2 ** attempt, Number.isFinite(retryMs) ? retryMs : 0);
          blockedUntil = Math.max(blockedUntil, now() + wait);
          // Writes are never automatically replayed (e.g. sending a message).
          if (!retry || attempt >= 2) throw error;
        }
      }
    };
    const result = tail.then(run);
    tail = result.catch(() => {});
    return result;
  };
}

export async function syncGmail(g, state, limit = GMAIL_PAGE_SIZE, options = {}) {
  const { data: profile } = await g.users.getProfile({ userId: "me" });
  state.cache ||= new Map();
  if (state.historyId && state.historyId !== profile.historyId) {
    const changed = new Set();
    let pageToken;
    try {
      do {
        const { data } = await g.users.history.list({
          userId: "me", startHistoryId: state.historyId,
          ...(pageToken ? { pageToken } : {}),
        });
        for (const entry of data.history || []) {
          for (const message of entry.messages || []) changed.add(message.id);
          for (const type of ["messagesAdded", "messagesDeleted", "labelsAdded", "labelsRemoved"])
            for (const change of entry[type] || []) changed.add(change.message.id);
        }
        pageToken = data.nextPageToken;
      } while (pageToken);
      for (const id of changed) state.cache.delete(id);
    } catch (error) {
      // Gmail expires old history cursors; rebuild the cache in that case.
      if (Number(error.response?.status || error.code) !== 404) throw error;
      state.cache.clear();
    }
  }
  state.historyId = profile.historyId;
  const window = await gmailWindow(g, limit, options);
  // Keep other visited folders available when the UI replaces this account's mail.
  state.windows ||= new Map();
  const windows = new Map(state.windows);
  windows.set(JSON.stringify(options), window.messages);
  const ids = [...new Set([...windows.values()].flat().map(({ id }) => id))];
  const messages = await mapMailBatch(ids, async (id) => {
    if (!state.cache.has(id)) {
      try {
        const { data } = await g.users.messages.get({ userId: "me", id, format: "raw" });
        state.cache.set(id, data);
      } catch (error) {
        if (Number(error.response?.status || error.code) === 404) return null;
        throw error;
      }
    }
    return state.cache.get(id);
  });
  state.windows = windows;
  return { messages: messages.filter(Boolean).sort((a, b) => Number(b.internalDate || 0) - Number(a.internalDate || 0)), hasMore: window.hasMore };
}
