// Pure helpers for note text: list summaries, list numbering and turning pasted text into lines.
import { newBlockId, type Block } from "@/lib/page-content";

export const MAX_INDENT = 4;
export const isListType = (t: Block["type"]) => t === "bullet" || t === "number" || t === "check";

export type NoteSummary = { preview: string; check_done: number; check_total: number; is_empty: boolean };

/** Nothing written and no picture or divider: an untouched note. */
export const isEmptyContent = (blocks: Block[]) =>
  blocks.every((b) => (b.type === "image" ? !b.url : b.type !== "divider" && !b.text.trim()));
const PREVIEW_CHARS = 4000;

/** What the notes list shows and searches: the note's text and checklist progress. */
export function summarizeBlocks(blocks: Block[]): NoteSummary {
  let done = 0;
  let total = 0;
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === "check" && b.text.trim()) {
      total += 1;
      if (b.checked) done += 1;
    }
    const t = (b.type === "image" ? (b.caption ?? "") : b.text).replace(/\*\*/g, "").trim();
    if (t) parts.push(t);
  }
  return {
    preview: parts.join(" · ").slice(0, PREVIEW_CHARS),
    check_done: done,
    check_total: total,
    is_empty: isEmptyContent(blocks),
  };
}

const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const ROMAN = [
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
  "xi",
  "xii",
  "xiii",
  "xiv",
  "xv",
];

/** Label ("1.", "a.", "i.") for every numbered line; sub-lists count separately. */
export function numberLabels(blocks: Block[]): Map<string, string> {
  const labels = new Map<string, string>();
  const counters: number[] = [];
  for (const b of blocks) {
    const level = b.indent ?? 0;
    if (b.type !== "number") {
      // A non-numbered line ends numbered lists at its level and deeper.
      counters.length = Math.min(counters.length, level);
      continue;
    }
    counters.length = level + 1;
    const n = (counters[level] ?? 0) + 1;
    counters[level] = n;
    const style = level % 3;
    const label =
      style === 1 ? LETTERS[(n - 1) % 26]! : style === 2 ? (ROMAN[n - 1] ?? String(n)) : String(n);
    labels.set(b.id, `${label}.`);
  }
  return labels;
}

/** One typed or pasted line → block type, text and depth ("- ", "1. ", "[ ] ", "# "). */
export function parseLine(line: string): Omit<Block, "id"> {
  const lead = /^[ \t]*/.exec(line)![0];
  const spaces = lead.replace(/\t/g, "  ").length;
  const indent = Math.min(MAX_INDENT, Math.floor(spaces / 2));
  const rest = line.slice(lead.length);
  const depth = indent ? { indent } : {};
  let m = /^(?:[-*•]\s+)?\[( |x|X)?\]\s+(.*)$/.exec(rest);
  if (m) return { type: "check", text: m[2]!, checked: m[1]?.toLowerCase() === "x", ...depth };
  m = /^[☐☑✅]\s*(.*)$/u.exec(rest);
  if (m) return { type: "check", text: m[1]!, checked: !rest.startsWith("☐"), ...depth };
  m = /^\d{1,3}[.)]\s+(.*)$/.exec(rest);
  if (m) return { type: "number", text: m[1]!, ...depth };
  m = /^[-*•]\s+(.*)$/.exec(rest);
  if (m) return { type: "bullet", text: m[1]!, ...depth };
  m = /^(#{1,3})\s+(.*)$/.exec(rest);
  if (m) return { type: `h${m[1]!.length}` as "h1" | "h2" | "h3", text: m[2]! };
  return { type: "p", text: rest, ...depth };
}

/** Multi-line pasted text as one block per non-empty line. */
export function blocksFromText(text: string): Block[] {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((l) => l.trim())
    .map((l) => ({ id: newBlockId(), ...parseLine(l) }));
}
