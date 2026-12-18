export const DEFAULT_COLUMNS = { sidebar: 236, messages: 365 };
export const COLLAPSED_COLUMN_WIDTH = 44;
export const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const numberOr = (value, fallback) =>
  Number.isFinite(value) ? value : fallback;

export function columnLayout(preferred, viewport, collapsed = {}) {
  const readerMin = viewport >= 980 ? 300 : 220;
  const sidebarMin = collapsed.sidebar ? COLLAPSED_COLUMN_WIDTH : 180;
  const messageMin = collapsed.messages ? COLLAPSED_COLUMN_WIDTH : 260;
  const available = Math.max(
    sidebarMin + messageMin,
    viewport - 68 - readerMin,
  );
  const sidebar = collapsed.sidebar
    ? COLLAPSED_COLUMN_WIDTH
    : clamp(
        numberOr(preferred?.sidebar, DEFAULT_COLUMNS.sidebar),
        sidebarMin,
        Math.min(380, available - messageMin),
      );
  const messages = collapsed.messages
    ? COLLAPSED_COLUMN_WIDTH
    : clamp(
        numberOr(preferred?.messages, DEFAULT_COLUMNS.messages),
        messageMin,
        Math.min(680, available - sidebar),
      );
  return { sidebar, messages };
}

export function columnLimits(column, layout, viewport) {
  const readerMin = viewport >= 980 ? 300 : 220;
  const other = column === "sidebar" ? layout.messages : layout.sidebar;
  const min = column === "sidebar" ? 180 : 260;
  return {
    min,
    max: Math.max(
      min,
      Math.min(
        column === "sidebar" ? 380 : 680,
        viewport - 68 - other - readerMin,
      ),
    ),
  };
}
