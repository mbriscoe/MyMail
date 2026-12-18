// A monitor only signals changes; fetching/parsing mail happens outside IMAP event handlers.
export function monitorMailbox(
  account,
  { createImap, getHistoryId, changed, delay = 10000 },
) {
  let stopped = false,
    client,
    timer,
    retry = 1000,
    historyId;
  const schedule = (fn, ms) => {
    if (!stopped) {
      timer = setTimeout(fn, ms);
      timer.unref?.();
    }
  };
  async function checkGoogle() {
    try {
      const next = await getHistoryId(account);
      if (stopped) return;
      if (historyId !== undefined && next !== historyId) changed();
      historyId = next;
      retry = delay;
    } catch {
      retry = Math.min(Math.max(retry * 2, delay), 60000);
    }
    schedule(checkGoogle, retry);
  }
  async function connect() {
    if (stopped) return;
    const current = createImap(account);
    client = current;
    let closed = false;
    const reconnect = () => {
      if (closed) return;
      closed = true;
      current.close();
      schedule(connect, retry);
      retry = Math.min(retry * 2, 60000);
    };
    current.on("error", reconnect);
    current.on("close", reconnect);
    for (const event of ["exists", "expunge", "flags"]) {
      current.on(event, () => {
        if (!stopped && !closed) changed();
      });
    }
    try {
      await current.connect();
      if (stopped || closed) return current.close();
      await current.mailboxOpen("INBOX");
      if (stopped || closed) return current.close();
      retry = 1000;
      // Catch messages delivered while the stream was disconnected.
      changed();
    } catch {
      reconnect();
    }
  }
  if (account.type === "google") checkGoogle();
  else connect();
  return () => {
    stopped = true;
    clearTimeout(timer);
    client?.close();
  };
}
