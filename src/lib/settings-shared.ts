// User preferences: one validated JSON document per user (shared by server, preview adapter and UI).
import { z } from "zod";

export const START_PAGES = ["habits", "notes", "mind-maps"] as const;
export const START_PAGE_LABEL: Record<(typeof START_PAGES)[number], string> = {
  habits: "Habits & Routines", notes: "Notes", "mind-maps": "Mind Maps",
};

export function isTimeZone(tz: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const fields = {
  theme: z.enum(["dark", "light", "system"]),
  accent: z.enum(["gold", "blue", "emerald", "violet"]),
  time_zone: z.string().min(1).max(64).refine(isTimeZone, "Unknown time zone"),
  density: z.enum(["comfortable", "compact"]),
  start_page: z.enum(START_PAGES),
  text_size: z.enum(["default", "large"]),
  reduce_motion: z.boolean(),
  high_contrast: z.boolean(),
};

export type Settings = { [K in keyof typeof fields]: z.infer<(typeof fields)[K]> };

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark", accent: "gold", time_zone: "Asia/Kolkata",
  density: "comfortable", start_page: "habits",
  text_size: "default", reduce_motion: false, high_contrast: false,
};

/** Strict schema for updates: every key optional, unknown keys rejected. */
export const SettingsPatch = z.object(fields).partial().strict();

/** Lenient read: stored JSON merged over defaults; any invalid or unknown value falls back to its default. */
export function parseSettings(raw: unknown): Settings {
  let obj: unknown = raw;
  if (typeof raw === "string") {
    try { obj = JSON.parse(raw); } catch { obj = {}; }
  }
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  if (obj && typeof obj === "object") {
    for (const [k, schema] of Object.entries(fields)) {
      const r = (schema as z.ZodTypeAny).safeParse((obj as Record<string, unknown>)[k]);
      if (r.success) out[k] = r.data;
    }
  }
  return out as Settings;
}

export const DisplayName = z.string().trim().min(1, "Enter a name").max(80, "Use 80 characters or fewer");
export const PasswordChange = z.object({
  current_password: z.string().min(1).max(200),
  new_password: z.string().min(8, "Use at least 8 characters").max(200),
});
