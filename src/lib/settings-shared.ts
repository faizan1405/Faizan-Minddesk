// User preferences: one validated JSON document per user (shared by server, preview adapter and UI).
// Older stored keys (time zone, density, opening page, text size, motion, contrast) are ignored on read.
import { z } from "zod";

const fields = {
  theme: z.enum(["dark", "light", "system"]),
  accent: z.enum(["gold", "blue", "emerald", "violet"]),
};

export type Settings = { [K in keyof typeof fields]: z.infer<(typeof fields)[K]> };

export const DEFAULT_SETTINGS: Settings = { theme: "dark", accent: "gold" };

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
