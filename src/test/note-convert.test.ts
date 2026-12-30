import { describe, expect, it } from "vitest";
import { blocksToDoc, docToBlocks } from "@/lib/note-editor/convert";
import { isEmptyContent } from "@/lib/note-text";
import { pageProfile, readProfileStore, withProfileStore } from "@/lib/profiles";
import { parseSettings } from "@/lib/settings-shared";
import type { Block } from "@/lib/page-content";

/** Every kind of line a saved note can hold. */
const saved: Block[] = [
  { id: "1", type: "h1", text: "Heading **bold**" },
  { id: "2", type: "h2", text: "Two" },
  { id: "3", type: "h3", text: "Three" },
  { id: "4", type: "p", text: "first\nsecond **bo\nld** ** not bold ** a*b **x" },
  { id: "5", type: "p", text: "" },
  { id: "6", type: "p", text: "  keeps   spaces  ", indent: 2 },
  { id: "7", type: "bullet", text: "bullet", indent: 1 },
  { id: "8", type: "number", text: "number" },
  { id: "9", type: "check", text: "done", checked: true },
  { id: "10", type: "check", text: "open", checked: false, indent: 4 },
  { id: "11", type: "callout", text: "tip", calloutType: "tip" },
  { id: "12", type: "code", text: "a\n  b **not bold**", language: "ts" },
  { id: "13", type: "divider", text: "" },
  { id: "14", type: "image", text: "pic", url: "/api/images/x", caption: "pic", alt: "a.png", fileSize: 12 },
  { id: "15", type: "image", text: "" },
  { id: "16", type: "p", text: "हिन्दी ✅ <b>not html</b>" },
];

describe("saved notes and the editor", () => {
  it("gives back exactly what was saved", () => {
    expect(docToBlocks(blocksToDoc(saved))).toEqual(saved);
  });

  it("starts an empty note with one line to type on", () => {
    expect(docToBlocks(blocksToDoc([]))).toMatchObject([{ type: "p", text: "" }]);
  });

  it("knows a blank note from one with something in it", () => {
    expect(isEmptyContent([{ id: "a", type: "check", text: "  " }, { id: "b", type: "image", text: "" }])).toBe(true);
    expect(isEmptyContent([{ id: "a", type: "image", text: "", url: "/x" }])).toBe(false);
    expect(isEmptyContent([{ id: "a", type: "divider", text: "" }])).toBe(false);
  });
});

describe("profiles", () => {
  it("keeps the Profile 2 list beside the preferences", () => {
    const data = withProfileStore({ theme: "light", accent: "blue" }, { pages: ["a"], maps: ["m"] });
    expect(readProfileStore(data)).toEqual({ pages: ["a"], maps: ["m"] });
    expect(parseSettings(data)).toEqual({ theme: "light", accent: "blue" });
    expect(readProfileStore("not json")).toEqual({ pages: [], maps: [] });
  });

  it("puts sub-notes in the profile of the note they sit inside", () => {
    const parentOf = new Map<string, string | null>([["root", null], ["child", "root"], ["other", null]]);
    expect(pageProfile("child", parentOf, new Set(["root"]))).toBe(2);
    expect(pageProfile("other", parentOf, new Set(["root"]))).toBe(1);
    // The parent is in the Recycle Bin, so only its id is known.
    expect(pageProfile("child", new Map([["child", "gone"]]), new Set(["gone"]))).toBe(2);
  });
});
