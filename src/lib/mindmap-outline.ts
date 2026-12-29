// The mind map as a list: every change to the order or nesting of topics, as pure functions.
// The order of topics in `doc.nodes` is their order in the list and on the map.
import {
  MAP_COLORS,
  branchIds,
  childrenMap,
  makeNode,
  rootOf,
  type MapDoc,
  type MapNode,
} from "@/lib/mindmap-doc";

const BRANCH_COLORS = MAP_COLORS.filter((c) => c !== "default" && c !== "gray");

/** Reorder the node list to match what is on screen (positions are not changed). */
export function visualOrder(doc: MapDoc): MapDoc {
  const root = rootOf(doc);
  const kids = childrenMap(doc.nodes);
  const out: MapNode[] = [];
  const walk = (n: MapNode) => {
    out.push(n);
    const list = [...(kids.get(n.id) ?? [])].sort((a, b) => {
      if (doc.layout === "down") return a.x - b.x;
      if (doc.layout === "radial" && n.id === root.id) {
        const side = Number(a.x < root.x) - Number(b.x < root.x);
        if (side) return side;
      }
      return a.y - b.y;
    });
    list.forEach(walk);
  };
  walk(root);
  return { ...doc, nodes: out };
}

export type Row = { node: MapNode; depth: number; hasKids: boolean };

/** Visible topics in list order. Main topics on the right of a two-sided map come first. */
export function outlineRows(doc: MapDoc): Row[] {
  const root = rootOf(doc);
  const kids = childrenMap(doc.nodes);
  const rows: Row[] = [];
  const walk = (node: MapNode, depth: number) => {
    let list = kids.get(node.id) ?? [];
    rows.push({ node, depth, hasKids: list.length > 0 });
    if (node.collapsed) return;
    if (doc.layout === "radial" && node.id === root.id)
      list = [...list.filter((k) => k.x >= root.x), ...list.filter((k) => k.x < root.x)];
    for (const k of list) walk(k, depth + 1);
  };
  walk(root, 0);
  return rows;
}

/** The next colour no other main topic is using, so every branch is easy to tell apart. */
function freshColor(doc: MapDoc, skipId = "") {
  const rootId = rootOf(doc).id;
  const used = doc.nodes
    .filter((n) => n.parentId === rootId && n.id !== skipId)
    .map((n) => n.color);
  return (
    BRANCH_COLORS.find((c) => !used.includes(c)) ??
    BRANCH_COLORS[used.length % BRANCH_COLORS.length]!
  );
}

/** Colour a topic together with everything inside it. */
export function paintBranch(doc: MapDoc, id: string, color: MapNode["color"]): MapDoc {
  const ids = new Set(branchIds(doc.nodes, id));
  return { ...doc, nodes: doc.nodes.map((n) => (ids.has(n.id) ? { ...n, color } : n)) };
}

const open = (nodes: MapNode[], id: string) =>
  nodes.map((n) => (n.id === id && n.collapsed ? { ...n, collapsed: false } : n));

/** New topic inside `parentId`, last in its list. A new main topic goes to the emptier side. */
export function addChildTopic(doc: MapDoc, parentId: string, title = "") {
  const parent = doc.nodes.find((n) => n.id === parentId)!;
  const root = rootOf(doc);
  const siblings = childrenMap(doc.nodes).get(parentId) ?? [];
  const main = parent.id === root.id;
  const right = siblings.filter((k) => k.x >= root.x).length;
  const node = makeNode({
    parentId,
    title,
    x: main ? root.x + (right <= siblings.length - right ? 1 : -1) : parent.x,
    y: parent.y,
    color: main ? freshColor(doc) : parent.color,
    size: main ? "m" : "s",
  });
  return { doc: { ...doc, nodes: [...open(doc.nodes, parentId), node] }, id: node.id };
}

/** New topic on the same level, right after `id` (on the central topic: a new main topic). */
export function addSiblingTopic(doc: MapDoc, id: string, title = "") {
  const ref = doc.nodes.find((n) => n.id === id)!;
  if (!ref.parentId) return addChildTopic(doc, id, title);
  const node = makeNode({
    parentId: ref.parentId,
    title,
    x: ref.x,
    y: ref.y,
    color: ref.parentId === rootOf(doc).id ? freshColor(doc) : ref.color,
    size: ref.size,
  });
  const nodes = [...doc.nodes];
  nodes.splice(nodes.indexOf(ref) + 1, 0, node);
  return { doc: { ...doc, nodes }, id: node.id };
}

/** Siblings of `node` in the order the list shows them. */
function siblingsOf(doc: MapDoc, node: MapNode) {
  return outlineRows({ ...doc, nodes: doc.nodes.map((n) => ({ ...n, collapsed: false })) })
    .map((r) => r.node)
    .filter((n) => n.parentId === node.parentId)
    .map((n) => doc.nodes.find((o) => o.id === n.id)!);
}

/** Put a topic (with its branch) inside another one, as its last sub-topic. */
export function moveInside(
  doc: MapDoc,
  id: string,
  parentId: string,
  side?: number,
): MapDoc | null {
  const node = doc.nodes.find((n) => n.id === id);
  const parent = doc.nodes.find((n) => n.id === parentId);
  if (!node?.parentId || !parent || branchIds(doc.nodes, id).includes(parentId)) return null;
  const nodes = open(doc.nodes, parentId).filter((n) => n.id !== id);
  nodes.push({ ...node, parentId, ...(side !== undefined ? { x: side } : {}) });
  const next = { ...doc, nodes };
  // A branch takes the colour of where it lands; a new main topic gets its own.
  if (parent.parentId) return paintBranch(next, id, parent.color);
  return node.parentId === parent.id ? next : paintBranch(next, id, freshColor(next, id));
}

/** Tab: become a sub-topic of the topic just above on the same level. */
export function indentTopic(doc: MapDoc, id: string): MapDoc | null {
  const node = doc.nodes.find((n) => n.id === id);
  if (!node?.parentId) return null;
  const list = siblingsOf(doc, node);
  const above = list[list.findIndex((n) => n.id === id) - 1];
  return above ? moveInside(doc, id, above.id) : null;
}

/** Shift+Tab: move one level out, placed right after the old parent. */
export function outdentTopic(doc: MapDoc, id: string): MapDoc | null {
  const node = doc.nodes.find((n) => n.id === id);
  const parent = doc.nodes.find((n) => n.id === node?.parentId);
  if (!node?.parentId || !parent?.parentId) return null;
  const nodes = doc.nodes.filter((n) => n.id !== id);
  nodes.splice(nodes.indexOf(parent) + 1, 0, { ...node, parentId: parent.parentId, x: parent.x });
  const next = { ...doc, nodes };
  return parent.parentId === rootOf(doc).id ? paintBranch(next, id, freshColor(next, id)) : next;
}

/** Move a topic up or down among the topics on its level. */
export function moveTopic(doc: MapDoc, id: string, dir: -1 | 1): MapDoc | null {
  const node = doc.nodes.find((n) => n.id === id);
  if (!node?.parentId) return null;
  const list = siblingsOf(doc, node);
  const other = list[list.findIndex((n) => n.id === id) + dir];
  if (!other) return null;
  const nodes = [...doc.nodes];
  const a = nodes.indexOf(node);
  const b = nodes.indexOf(other);
  // Swapping places also swaps sides, so a main topic can cross to the other side.
  nodes[a] = { ...other, x: node.x, y: node.y };
  nodes[b] = { ...node, x: other.x, y: other.y };
  return { ...doc, nodes };
}

export function removeTopic(doc: MapDoc, id: string): MapDoc | null {
  if (!doc.nodes.find((n) => n.id === id)?.parentId) return null;
  const gone = new Set(branchIds(doc.nodes, id));
  return {
    ...doc,
    nodes: doc.nodes.filter((n) => !gone.has(n.id)),
    links: doc.links.filter((l) => !gone.has(l.source) && !gone.has(l.target)),
  };
}

/**
 * Pasted lines as topics: the first fills `id` if it is empty, deeper indented lines become
 * sub-topics of the line above them.
 */
export function addLines(
  doc: MapDoc,
  id: string,
  lines: { text: string; indent?: number | undefined }[],
) {
  let next = doc;
  let last = id;
  const stack: { depth: number; id: string }[] = [];
  lines.forEach((line, i) => {
    const depth = line.indent ?? 0;
    const title = line.text.trim().slice(0, 300);
    const ref = next.nodes.find((n) => n.id === id)!;
    if (i === 0 && !ref.title) {
      next = { ...next, nodes: next.nodes.map((n) => (n.id === id ? { ...n, title } : n)) };
      stack.push({ depth, id });
      return;
    }
    while (stack.length && stack[stack.length - 1]!.depth > depth) stack.pop();
    const top = stack[stack.length - 1];
    const r = !top
      ? addSiblingTopic(next, last, title)
      : top.depth === depth
        ? addSiblingTopic(next, top.id, title)
        : addChildTopic(next, top.id, title);
    next = r.doc;
    last = r.id;
    if (top && top.depth === depth) stack.pop();
    stack.push({ depth, id: r.id });
  });
  return { doc: next, id: last };
}
