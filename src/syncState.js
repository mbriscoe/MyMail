export function retainUnsynced(records, successfulAccounts) {
  const synced = new Set(successfulAccounts);
  return records.filter((record) => !record.live || !synced.has(record.account));
}
