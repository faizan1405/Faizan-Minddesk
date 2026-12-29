// Shared colour and clock helpers (used by habits and settings).
export const EVENT_COLORS = ["blue", "green", "amber", "red", "violet", "teal", "gray"] as const;
export type EventColor = (typeof EVENT_COLORS)[number];
export const colorVar = (c: string) => `var(--event-${EVENT_COLORS.includes(c as EventColor) ? c : "blue"})`;

export function formatTime(d: Date, tz: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d);
}
