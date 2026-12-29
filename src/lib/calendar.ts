// Shared date, time-zone and colour helpers (used by Plan Your Day, habits and settings).
// Day keys are "YYYY-MM-DD" strings in the viewer's time zone; timed instants are UTC Dates.
import { prefs } from "@/lib/prefs-runtime";

export const EVENT_COLORS = ["blue", "green", "amber", "red", "violet", "teal", "gray"] as const;
export type EventColor = (typeof EVENT_COLORS)[number];
export const colorVar = (c: string) => `var(--event-${EVENT_COLORS.includes(c as EventColor) ? c : "blue"})`;

// ---------- day-key arithmetic (pure calendar dates, UTC-based so no DST surprises) ----------
const pad = (n: number) => String(n).padStart(2, "0");
export const dayKey = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const parseKey = (k: string) => k.split("-").map(Number) as [number, number, number];
const keyToUtc = (k: string) => {
  const [y, m, d] = parseKey(k);
  return Date.UTC(y, m - 1, d);
};
const utcToKey = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (k: string, n: number) => utcToKey(keyToUtc(k) + n * 864e5);
export const diffDays = (a: string, b: string) => Math.round((keyToUtc(b) - keyToUtc(a)) / 864e5);
export const weekday = (k: string) => new Date(keyToUtc(k)).getUTCDay();
/** First day of the week containing k, following the Monday/Sunday preference. */
export const startOfWeek = (k: string) => addDays(k, -((weekday(k) - prefs.weekStart + 7) % 7));
// ---------- time-zone conversion via Intl ----------
const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsIn(d: Date, tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    });
    fmtCache.set(tz, f);
  }
  const p = { year: 0, month: 0, day: 0, hour: 0, minute: 0, second: 0 };
  for (const x of f.formatToParts(d)) if (x.type in p) p[x.type as keyof typeof p] = Number(x.value);
  return { y: p.year, m: p.month, d: p.day, h: p.hour % 24, mi: p.minute, s: p.second };
}
const offsetMs = (t: number, tz: string) => {
  const p = partsIn(new Date(t), tz);
  return Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s) - Math.floor(t / 1000) * 1000;
};
/** Wall-clock date + "HH:mm" in `tz` → UTC instant (handles DST gaps/overlaps sensibly). */
export function zonedToUtc(day: string, hm: string, tz: string) {
  const [y, m, d] = parseKey(day);
  const [h = 0, mi = 0] = hm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  const o1 = offsetMs(guess, tz);
  let t = guess - o1;
  const o2 = offsetMs(t, tz);
  if (o2 !== o1) t = guess - o2;
  return new Date(t);
}
export function dayIn(d: Date, tz: string) {
  const p = partsIn(d, tz);
  return dayKey(p.y, p.m, p.d);
}
export function timeIn(d: Date, tz: string) {
  const p = partsIn(d, tz);
  return `${pad(p.h)}:${pad(p.mi)}`;
}
export const todayKey = (tz: string) => dayIn(new Date(), tz);
export const dayStart = (k: string, tz: string) => zonedToUtc(k, "00:00", tz);

export function formatTime(d: Date, tz: string) {
  return prefs.clock === "24"
    ? new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d)
    : new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" }).format(d);
}
