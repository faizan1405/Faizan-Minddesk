// Profile 1 and Profile 2 keep notes and mind maps apart. Only the Profile 2 ids are stored (inside the
// user's settings JSON), so everything that already exists is Profile 1 and no database change is needed.
export type Profile = 1 | 2;
export type ProfileStore = { pages: string[]; maps: string[] };

const asObject = (raw: unknown): Record<string, unknown> => {
  let value = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { value = null; }
  }
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
};

const ids = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];

export function readProfileStore(raw: unknown): ProfileStore {
  const stored = asObject(asObject(raw)["profile2"]);
  return { pages: ids(stored["pages"]), maps: ids(stored["maps"]) };
}

/** The settings JSON to store: the given preferences plus the Profile 2 ids. */
export function withProfileStore(settings: object, store: ProfileStore): string {
  return JSON.stringify(
    store.pages.length || store.maps.length ? { ...settings, profile2: store } : settings,
  );
}

/** A sub-note is in the profile of the note it sits inside (also if that one is in the Recycle Bin). */
export function pageProfile(id: string, parentOf: Map<string, string | null>, second: Set<string>): Profile {
  const seen = new Set<string>();
  for (let at: string | null | undefined = id; at && !seen.has(at); at = parentOf.get(at)) {
    if (second.has(at)) return 2;
    seen.add(at);
  }
  return 1;
}

export function toggleId(list: string[], id: string, on: boolean): string[] {
  const rest = list.filter((x) => x !== id);
  return on ? [...rest, id] : rest;
}
