// Colours that make notes and mind maps easy to tell apart. Everything gets one automatically; the
// user can pick another. Only the picked ones are stored, inside the user's settings JSON.
export const PALETTE = [
  { key: "violet", label: "Violet", css: "oklch(0.62 0.19 295)" },
  { key: "blue", label: "Blue", css: "oklch(0.63 0.17 250)" },
  { key: "teal", label: "Teal", css: "oklch(0.66 0.11 195)" },
  { key: "green", label: "Green", css: "oklch(0.65 0.15 150)" },
  { key: "amber", label: "Amber", css: "oklch(0.75 0.15 80)" },
  { key: "orange", label: "Orange", css: "oklch(0.68 0.18 48)" },
  { key: "red", label: "Red", css: "oklch(0.62 0.2 25)" },
  { key: "pink", label: "Pink", css: "oklch(0.66 0.19 355)" },
] as const;

export type ColorKind = "pages" | "maps";
export type ItemColors = Record<ColorKind, Record<string, string>>;

export const COLOR_VALUE = new RegExp(`^(${PALETTE.map((c) => c.key).join("|")}|#[0-9a-fA-F]{6})$`);

export const cssColor = (value: string): string =>
  PALETTE.find((c) => c.key === value)?.css ?? (value.startsWith("#") ? value : PALETTE[0].css);

/** The same item always gets the same colour. */
export function autoColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[hash % PALETTE.length]!.key;
}

/** A sub-note without a colour of its own takes the colour of the note it sits inside. */
export function itemColor(id: string, picked: Record<string, string>, parentOf?: Map<string, string | null>): string {
  const seen = new Set<string>();
  let top = id;
  for (let at: string | null | undefined = id; at && !seen.has(at); at = parentOf?.get(at)) {
    const own = picked[at];
    if (own) return own;
    seen.add(at);
    top = at;
  }
  return autoColor(top);
}

export function readColors(raw: unknown): ItemColors {
  let value = raw;
  if (typeof raw === "string") {
    try { value = JSON.parse(raw); } catch { value = null; }
  }
  const stored = (value as { colors?: unknown } | null)?.colors as Partial<Record<ColorKind, unknown>> | undefined;
  const clean = (map: unknown): Record<string, string> =>
    Object.fromEntries(
      Object.entries(map && typeof map === "object" ? (map as Record<string, unknown>) : {}).filter(
        (e): e is [string, string] => typeof e[1] === "string" && COLOR_VALUE.test(e[1]),
      ),
    );
  return { pages: clean(stored?.pages), maps: clean(stored?.maps) };
}

export function setColor(colors: ItemColors, kind: ColorKind, id: string, color: string | null): ItemColors {
  const map = { ...colors[kind] };
  if (color) map[id] = color;
  else delete map[id];
  return { ...colors, [kind]: map };
}

/** `colors` is kept in the settings row only when something was picked. */
export const colorsField = (colors: ItemColors): { colors?: ItemColors } =>
  Object.keys(colors.pages).length || Object.keys(colors.maps).length ? { colors } : {};
