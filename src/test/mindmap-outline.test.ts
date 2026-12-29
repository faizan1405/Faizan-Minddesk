import { describe, expect, it } from "vitest";
import { DocSchema, newDoc, rootOf, tidy, estimateSize } from "@/lib/mindmap-doc";
import {
  addChildTopic,
  addLines,
  addSiblingTopic,
  indentTopic,
  moveInside,
  moveTopic,
  outdentTopic,
  outlineRows,
  removeTopic,
} from "@/lib/mindmap-outline";
import { blocksFromText, numberLabels, summarizeBlocks } from "@/lib/note-text";

const titles = (doc: ReturnType<typeof newDoc>) =>
  outlineRows(doc).map((r) => `${r.depth}:${r.node.title}`);

function sample() {
  let doc = newDoc("Plan");
  const root = rootOf(doc).id;
  const a = addChildTopic(doc, root, "A");
  const b = addSiblingTopic(a.doc, a.id, "B");
  const c = addSiblingTopic(b.doc, b.id, "C");
  doc = tidy(c.doc, estimateSize);
  return { doc, root, a: a.id, b: b.id, c: c.id };
}

describe("mind map list operations", () => {
  it("gives every main topic its own colour", () => {
    const { doc, a, b, c } = sample();
    const colors = [a, b, c].map((id) => doc.nodes.find((n) => n.id === id)!.color);
    expect(new Set(colors).size).toBe(3);
  });

  it("indents and outdents without losing topics", () => {
    const { doc, a, b } = sample();
    const inside = indentTopic(doc, b)!;
    expect(inside.nodes.find((n) => n.id === b)!.parentId).toBe(a);
    const out = outdentTopic(inside, b)!;
    expect(out.nodes).toHaveLength(doc.nodes.length);
    expect(out.nodes.find((n) => n.id === b)!.parentId).toBe(rootOf(doc).id);
    expect(DocSchema.safeParse(tidy(out, estimateSize)).success).toBe(true);
  });

  it("refuses to move a topic inside its own branch or move the centre", () => {
    const { doc, root, a, b } = sample();
    const inside = indentTopic(doc, b)!;
    expect(moveInside(inside, a, b)).toBeNull();
    expect(moveInside(doc, root, a)).toBeNull();
    expect(removeTopic(doc, root)).toBeNull();
  });

  it("removes a topic with everything inside it", () => {
    const { doc, a, b } = sample();
    const next = removeTopic(indentTopic(doc, b)!, a)!;
    expect(titles(next)).toEqual(["0:Plan", "1:C"]);
  });

  it("reorders topics on the same level", () => {
    const { doc, b } = sample();
    const before = titles(doc);
    const after = titles(tidy(moveTopic(doc, b, -1)!, estimateSize));
    expect(after).not.toEqual(before);
    expect([...after].sort()).toEqual([...before].sort());
  });

  it("turns pasted indented lines into topics and sub-topics", () => {
    const doc = newDoc("Plan");
    const first = addChildTopic(doc, rootOf(doc).id);
    const next = addLines(first.doc, first.id, [
      { text: "one" },
      { text: "two", indent: 1 },
      { text: "three" },
    ]).doc;
    expect(titles(next)).toEqual(["0:Plan", "1:one", "2:two", "1:three"]);
  });
});

describe("note text helpers", () => {
  it("reads lists from pasted text and summarizes them", () => {
    const blocks = blocksFromText("1. Call\n2. Send\n[x] Done\n[ ] Pending");
    expect(blocks.map((b) => b.type)).toEqual(["number", "number", "check", "check"]);
    expect([...numberLabels(blocks).values()]).toEqual(["1.", "2."]);
    const s = summarizeBlocks(blocks);
    expect([s.check_done, s.check_total]).toEqual([1, 2]);
    expect(s.preview).toContain("Pending");
  });
});
