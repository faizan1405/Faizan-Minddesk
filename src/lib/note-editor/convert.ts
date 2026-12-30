// Saved blocks <-> editor document. Bold is stored as **text**, everything else is plain text.
import type { Node as PMNode } from "prosemirror-model";
import { newBlockId, type Block } from "@/lib/page-content";
import { schema, type LineKind } from "./schema";

const BOLD = /\*\*(?=\S)([\s\S]*?\S)\*\*/g;

export function inlineNodes(text: string): PMNode[] {
  const out: PMNode[] = [];
  const push = (part: string, bold: boolean) => {
    const marks = bold ? [schema.marks["bold"]!.create()] : [];
    part.split("\n").forEach((piece, i) => {
      if (i) out.push(schema.nodes["hard_break"]!.create(null, null, marks));
      if (piece) out.push(schema.text(piece, marks));
    });
  };
  let last = 0;
  for (const m of text.matchAll(BOLD)) {
    push(text.slice(last, m.index), false);
    push(m[1]!, true);
    last = m.index + m[0].length;
  }
  push(text.slice(last), false);
  return out;
}

export function inlineText(node: PMNode): string {
  let out = "";
  let run = "";
  // Spaces stay outside the ** marks, otherwise the bold would be read back as plain asterisks.
  const closeRun = () => {
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(run)!;
    out += m[2] ? `${m[1]}**${m[2]}**${m[3]}` : run;
    run = "";
  };
  node.forEach((child) => {
    const piece = child.isText ? child.text! : "\n";
    if (child.marks.some((m) => m.type.name === "bold")) run += piece;
    else {
      closeRun();
      out += piece;
    }
  });
  closeRun();
  return out;
}

export function blockToNode(b: Block): PMNode {
  const base = { bid: b.id, indent: b.indent ?? 0 };
  if (b.type === "divider") return schema.nodes["divider"]!.create({ ...base, text: b.text });
  if (b.type === "image")
    return schema.nodes["image"]!.create({
      ...base,
      url: b.url ?? null,
      caption: b.caption ?? null,
      alt: b.alt ?? null,
      fileSize: b.fileSize ?? null,
      text: b.text,
    });
  if (b.type === "code")
    return schema.nodes["code"]!.create(
      { ...base, language: b.language ?? null },
      b.text ? schema.text(b.text) : null,
    );
  return schema.nodes["line"]!.create(
    {
      ...base,
      kind: b.type satisfies LineKind,
      checked: b.type === "check" && Boolean(b.checked),
      callout: b.type === "callout" ? (b.calloutType ?? "info") : null,
    },
    inlineNodes(b.text),
  );
}

export function blocksToDoc(blocks: Block[]): PMNode {
  const nodes = blocks.map(blockToNode);
  if (!nodes.length) nodes.push(schema.nodes["line"]!.create({ bid: newBlockId() }));
  return schema.nodes["doc"]!.create(null, nodes);
}

// Nodes never change once made, so each line is converted only once however long the note is.
const cache = new WeakMap<PMNode, Block>();

export function nodeToBlock(node: PMNode): Block {
  const hit = cache.get(node);
  if (hit) return hit;
  const a = node.attrs;
  const id = (a["bid"] as string | null) ?? newBlockId();
  const indent = a["indent"] ? { indent: a["indent"] as number } : {};
  let block: Block;
  switch (node.type.name) {
    case "divider":
      block = { id, type: "divider", text: a["text"] as string, ...indent };
      break;
    case "image":
      block = {
        id,
        type: "image",
        text: a["text"] as string,
        ...(a["url"] != null ? { url: a["url"] as string } : {}),
        ...(a["caption"] != null ? { caption: a["caption"] as string } : {}),
        ...(a["alt"] != null ? { alt: a["alt"] as string } : {}),
        ...(a["fileSize"] != null ? { fileSize: a["fileSize"] as number } : {}),
        ...indent,
      };
      break;
    case "code":
      block = {
        id,
        type: "code",
        text: node.textContent,
        ...(a["language"] != null ? { language: a["language"] as string } : {}),
        ...indent,
      };
      break;
    default: {
      const kind = a["kind"] as LineKind;
      block = {
        id,
        type: kind,
        text: inlineText(node),
        ...(kind === "check" ? { checked: Boolean(a["checked"]) } : {}),
        ...(kind === "callout"
          ? { calloutType: (a["callout"] ?? "info") as NonNullable<Block["calloutType"]> }
          : {}),
        ...indent,
      };
    }
  }
  cache.set(node, block);
  return block;
}

export function docToBlocks(doc: PMNode): Block[] {
  const blocks: Block[] = [];
  doc.forEach((node) => {
    // A picture that is still uploading has nothing to save yet.
    if (node.type.name === "image" && node.attrs["uploadId"] && !node.attrs["url"]) return;
    blocks.push(nodeToBlock(node));
  });
  return blocks;
}
