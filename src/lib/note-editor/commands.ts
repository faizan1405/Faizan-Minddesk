// What the keys and toolbar buttons do to the note.
import { baseKeymap, chainCommands, exitCode, newlineInCode, toggleMark } from "prosemirror-commands";
import { redo, undo } from "prosemirror-history";
import { InputRule, inputRules } from "prosemirror-inputrules";
import { keymap } from "prosemirror-keymap";
import { Fragment, Slice, type Node as PMNode, type ResolvedPos } from "prosemirror-model";
import { Plugin, Selection, TextSelection, type Command, type EditorState } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";
import { newBlockId, type Block } from "@/lib/page-content";
import { MAX_INDENT, numberLabels, parseLine } from "@/lib/note-text";
import { blockToNode } from "./convert";
import { isListKind, schema, type LineKind } from "./schema";

const LINE = schema.nodes["line"]!;
const CODE = schema.nodes["code"]!;
const DIVIDER = schema.nodes["divider"]!;
const BOLD = schema.marks["bold"]!;

const isLine = (n: PMNode) => n.type === LINE;

/** The top-level blocks touched by the selection, with their positions. */
function selectedBlocks(state: EditorState): { node: PMNode; pos: number; index: number }[] {
  const { from, to } = state.selection;
  const out: { node: PMNode; pos: number; index: number }[] = [];
  state.doc.forEach((node, pos, index) => {
    const end = pos + node.nodeSize;
    // A selection that stops at the very start of a line does not include that line.
    const touches = from < end && (to > pos + 1 || from === to || node.isAtom);
    if (touches && to > pos) out.push({ node, pos, index });
  });
  return out;
}

export function activeKind(state: EditorState): LineKind | undefined {
  const first = selectedBlocks(state).find((b) => isLine(b.node));
  return first?.node.attrs["kind"] as LineKind | undefined;
}

/** Turn the selected lines into `kind`; if they all are already, back into plain text. */
export function setKind(kind: LineKind): Command {
  return (state, dispatch) => {
    const lines = selectedBlocks(state).filter((b) => isLine(b.node));
    if (!lines.length) return false;
    const next: LineKind = lines.every((b) => b.node.attrs["kind"] === kind) ? "p" : kind;
    if (dispatch) {
      const tr = state.tr;
      for (const { node, pos } of lines)
        tr.setNodeMarkup(pos, undefined, {
          ...node.attrs,
          kind: next,
          checked: false,
          callout: null,
          indent: next.startsWith("h") ? 0 : node.attrs["indent"],
        });
      dispatch(tr);
    }
    return true;
  };
}

export function changeIndent(delta: 1 | -1): Command {
  return (state, dispatch) => {
    const blocks = selectedBlocks(state).filter((b) => isLine(b.node));
    if (!blocks.length) return false;
    const tr = state.tr;
    for (const { node, pos } of blocks) {
      const indent = Math.min(MAX_INDENT, Math.max(0, (node.attrs["indent"] as number) + delta));
      if (indent !== node.attrs["indent"]) tr.setNodeAttribute(pos, "indent", indent);
    }
    if (tr.docChanged) dispatch?.(tr);
    return true;
  };
}

/** Move the selected lines one place up or down. */
export function moveLines(dir: -1 | 1): Command {
  return (state, dispatch) => {
    const blocks = selectedBlocks(state);
    if (!blocks.length) return false;
    const first = blocks[0]!;
    const last = blocks[blocks.length - 1]!;
    const otherIndex = dir < 0 ? first.index - 1 : last.index + 1;
    if (otherIndex < 0 || otherIndex >= state.doc.childCount) return false;
    const other = state.doc.child(otherIndex);
    const start = first.pos;
    const end = last.pos + last.node.nodeSize;
    if (dispatch) {
      const tr = state.tr;
      if (dir < 0) {
        tr.delete(start - other.nodeSize, start);
        tr.insert(end - other.nodeSize, other);
      } else {
        tr.delete(end, end + other.nodeSize);
        tr.insert(start, other);
      }
      dispatch(tr.scrollIntoView());
    }
    return true;
  };
}

function lineAt($pos: ResolvedPos): PMNode | null {
  return $pos.depth === 1 && $pos.parent.type === LINE ? $pos.parent : null;
}

/** Enter: a new line of the same list; on an empty list line, step out of the list. */
const enter: Command = (state, dispatch) => {
  const line = lineAt(state.selection.$from);
  if (!line) return false;
  const kind = line.attrs["kind"] as LineKind;
  const keeps = isListKind(kind) || kind === "callout";

  if (state.selection.empty && line.content.size === 0 && (keeps || line.attrs["indent"])) {
    const pos = state.selection.$from.before();
    const tr = state.tr;
    if (line.attrs["indent"]) tr.setNodeAttribute(pos, "indent", line.attrs["indent"] - 1);
    else tr.setNodeMarkup(pos, undefined, { ...line.attrs, kind: "p", checked: false, callout: null });
    dispatch?.(tr.scrollIntoView());
    return true;
  }

  const tr = state.tr;
  if (!state.selection.empty) tr.deleteSelection();
  const $from = tr.selection.$from;
  const current = lineAt($from);
  if (!current) {
    dispatch?.(tr);
    return true;
  }
  const next = {
    ...current.attrs,
    kind: keeps ? kind : "p",
    checked: false,
    callout: keeps ? current.attrs["callout"] : null,
    bid: newBlockId(),
  };
  if ($from.parentOffset === 0 && current.content.size > 0) {
    // Enter at the start opens an empty line above; the text keeps its tick and heading.
    tr.insert($from.before(), LINE.create(next));
  } else {
    tr.split($from.pos, 1, [{ type: LINE, attrs: next }]);
  }
  dispatch?.(tr.scrollIntoView());
  return true;
};

/** Backspace at the start of a line first removes the indent, then the list mark, then joins. */
const backspace: Command = (state, dispatch) => {
  const { $from, empty } = state.selection;
  const line = lineAt($from);
  if (!empty || !line || $from.parentOffset !== 0) return false;
  const pos = $from.before();
  if (line.attrs["indent"]) {
    dispatch?.(state.tr.setNodeAttribute(pos, "indent", line.attrs["indent"] - 1));
    return true;
  }
  if (line.attrs["kind"] !== "p") {
    dispatch?.(
      state.tr.setNodeMarkup(pos, undefined, { ...line.attrs, kind: "p", checked: false, callout: null }),
    );
    return true;
  }
  return false;
};

const softBreak: Command = (state, dispatch) => {
  if (!lineAt(state.selection.$from)) return false;
  dispatch?.(state.tr.replaceSelectionWith(schema.nodes["hard_break"]!.create()).scrollIntoView());
  return true;
};

const tab =
  (delta: 1 | -1): Command =>
  (state, dispatch, view) => {
    if (state.selection.$from.parent.type === CODE) {
      if (delta > 0) dispatch?.(state.tr.insertText("  "));
      return true;
    }
    const kind = activeKind(state);
    return kind && isListKind(kind) ? changeIndent(delta)(state, dispatch, view) : false;
  };

export function insertDivider(): Command {
  return (state, dispatch) => {
    const { $from } = state.selection;
    const line = lineAt($from);
    const divider = DIVIDER.create({ bid: newBlockId() });
    const after = LINE.create({ bid: newBlockId() });
    const tr = state.tr;
    if (line && line.content.size === 0) {
      const pos = $from.before();
      tr.replaceWith(pos, pos + line.nodeSize, [divider, after]);
      tr.setSelection(TextSelection.create(tr.doc, pos + divider.nodeSize + 1));
    } else {
      const pos = $from.depth ? $from.after(1) : state.selection.to;
      tr.insert(pos, [divider, after]);
      tr.setSelection(TextSelection.create(tr.doc, pos + divider.nodeSize + 1));
    }
    dispatch?.(tr.scrollIntoView());
    return true;
  };
}

export const toggleBold = toggleMark(BOLD);

export const noteKeymaps = () => [
  keymap({
    Enter: chainCommands(newlineInCode, enter, baseKeymap["Enter"]!),
    "Shift-Enter": chainCommands(newlineInCode, softBreak),
    "Mod-Enter": chainCommands(exitCode, enter),
    Backspace: chainCommands(backspace, baseKeymap["Backspace"]!),
    Tab: tab(1),
    "Shift-Tab": tab(-1),
    "Mod-b": toggleBold,
    "Mod-z": undo,
    "Mod-y": redo,
    "Shift-Mod-z": redo,
  }),
  keymap(baseKeymap),
];

/** Type "- ", "1. ", "[] ", "# " or "---" at the start of a line. */
export function noteInputRules() {
  const toKind = (regex: RegExp, attrs: (m: RegExpMatchArray) => Record<string, unknown>) =>
    new InputRule(regex, (state, match, start, end) => {
      const line = lineAt(state.doc.resolve(start));
      const from = line?.attrs["kind"];
      if (!line || (from !== "p" && from !== "bullet")) return null;
      const pos = state.doc.resolve(start).before();
      const tr = state.tr.delete(start, end);
      tr.setNodeMarkup(pos, undefined, { ...line.attrs, checked: false, ...attrs(match) });
      return tr;
    });
  return inputRules({
    rules: [
      toKind(/^[-*]\s$/, () => ({ kind: "bullet" })),
      toKind(/^\d{1,3}[.)]\s$/, () => ({ kind: "number" })),
      toKind(/^\[( |x|X)?\]\s$/, (m) => ({ kind: "check", checked: m[1]?.toLowerCase() === "x" })),
      toKind(/^(#{1,3})\s$/, (m) => ({ kind: `h${m[1]!.length}`, indent: 0 })),
      new InputRule(/^---$/, (state, _m, start, end) => {
        const $start = state.doc.resolve(start);
        const line = lineAt($start);
        if (!line || line.attrs["kind"] !== "p" || line.content.size !== end - start) return null;
        const pos = $start.before();
        const divider = DIVIDER.create({ bid: newBlockId() });
        const tr = state.tr.replaceWith(pos, pos + line.nodeSize, [
          divider,
          LINE.create({ bid: newBlockId() }),
        ]);
        return tr.setSelection(Selection.near(tr.doc.resolve(pos + divider.nodeSize + 1)));
      }),
      new InputRule(/\*\*([^*\s](?:[^*]*[^*\s])?)\*\*$/, (state, match, start, end) => {
        if (state.doc.resolve(start).parent.type !== LINE) return null;
        // The last "*" is not in the note yet: drop the other one, then the two in front.
        const tr = state.tr.delete(end - 1, end);
        tr.delete(start, start + 2);
        const to = start + match[1]!.length;
        return tr.addMark(start, to, BOLD.create()).removeStoredMark(BOLD);
      }),
    ],
  });
}

/** Plain text from elsewhere (WhatsApp, a document) as lines, keeping bullets and checkboxes. */
export function sliceFromText(state: EditorState, text: string): Slice | null {
  const rows = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "").split("\n");
  const current = lineAt(state.selection.$from);
  // One line is ordinary text, unless it brings its own bullet or checkbox to an empty line.
  if (rows.length < 2 && (current?.content.size !== 0 || parseLine(rows[0]!).type === "p")) return null;
  const nodes: PMNode[] = [];
  let blank = false;
  for (const row of rows) {
    if (!row.trim()) {
      // Several empty rows in a row become one.
      if (!blank && nodes.length) nodes.push(LINE.create({ bid: newBlockId() }));
      blank = true;
      continue;
    }
    blank = false;
    const parsed: Block = { id: newBlockId(), ...parseLine(row) };
    // Plain pasted lines join the list they are pasted into.
    if (parsed.type === "p" && current && isListKind(current.attrs["kind"] as LineKind)) {
      parsed.type = current.attrs["kind"] as Block["type"];
      if (current.attrs["indent"]) parsed.indent = current.attrs["indent"] as number;
    }
    nodes.push(blockToNode(parsed));
  }
  return nodes.length ? new Slice(Fragment.from(nodes), 1, 1) : null;
}

/** Copying puts readable text on the clipboard: "- ", "1. ", ☐ and ☑. */
export function textFromSlice(slice: Slice): string {
  const top: PMNode[] = [];
  slice.content.forEach((n) => top.push(n));
  const inlineOnly = top.every((n) => n.isInline);
  const plain = (n: PMNode) => n.textBetween(0, n.content.size, "", "\n");
  if (inlineOnly) return slice.content.textBetween(0, slice.content.size, "", "\n");
  if (top.length === 1 && slice.openStart > 0 && slice.openEnd > 0) return plain(top[0]!);
  const labels = numberLabels(
    top.map((n, i) => ({
      id: String(i),
      type: (n.type === LINE ? n.attrs["kind"] : "p") as Block["type"],
      text: "",
      indent: n.attrs["indent"] as number,
    })),
  );
  return top
    .map((n, i) => {
      if (n.type === DIVIDER) return "---";
      if (n.type.name === "image") return (n.attrs["caption"] as string | null) ?? "";
      if (n.type !== LINE) return plain(n);
      const kind = n.attrs["kind"] as LineKind;
      const pad = "  ".repeat(n.attrs["indent"] as number);
      const mark =
        kind === "bullet" ? "- "
        : kind === "number" ? `${labels.get(String(i))} `
        : kind === "check" ? (n.attrs["checked"] ? "☑ " : "☐ ")
        : "";
      return pad + mark + plain(n);
    })
    .join("\n");
}

/** Numbers for numbered lines, a hint on the empty line being written, and unique line ids. */
export function linePlugin(placeholder: string) {
  return new Plugin({
    props: {
      decorations(state) {
        const { doc, selection } = state;
        const rows: Block[] = [];
        doc.forEach((n, _pos, i) =>
          rows.push({
            id: String(i),
            type: (n.type === LINE ? n.attrs["kind"] : "p") as Block["type"],
            text: "",
            indent: n.attrs["indent"] as number,
          }),
        );
        const labels = numberLabels(rows);
        const emptyNote = doc.childCount === 1 && isLine(doc.firstChild!) && !doc.firstChild!.content.size;
        const decorations: Decoration[] = [];
        doc.forEach((node, pos, i) => {
          if (!isLine(node)) return;
          const label = labels.get(String(i)) ?? "";
          let hint = "";
          if (!node.content.size) {
            const kind = node.attrs["kind"] as LineKind;
            const cursorHere = selection.empty && selection.from === pos + 1;
            if (emptyNote && kind === "p") hint = placeholder;
            else if (cursorHere && isListKind(kind)) hint = "List item";
            else if (cursorHere && kind.startsWith("h")) hint = "Heading";
          }
          // Read by LineView, which draws them.
          if (label || hint)
            decorations.push(Decoration.node(pos, pos + node.nodeSize, {}, { label, hint }));
        });
        return DecorationSet.create(doc, decorations);
      },
    },
    // A split or pasted line copies its id (every line gets its own), and there is
    // always a line to type on below a picture, divider or code box.
    appendTransaction(transactions, _old, state) {
      if (!transactions.some((t) => t.docChanged)) return null;
      const seen = new Set<string>();
      const tr = state.tr;
      state.doc.forEach((node, pos) => {
        const id = node.attrs["bid"] as string | null;
        if (id && !seen.has(id)) seen.add(id);
        else {
          const fresh = newBlockId();
          seen.add(fresh);
          tr.setNodeAttribute(pos, "bid", fresh);
        }
      });
      if (state.doc.lastChild && !isLine(state.doc.lastChild))
        tr.insert(tr.doc.content.size, LINE.create({ bid: newBlockId() }));
      return tr.docChanged ? tr : null;
    },
  });
}
