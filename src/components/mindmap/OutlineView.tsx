import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  CornerDownRight,
  IndentDecrease,
  IndentIncrease,
  Plus,
  Trash2,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { toolbarBottom, useKeyboard } from "@/hooks/use-keyboard";
import type { MapDoc } from "@/lib/mindmap-doc";
import {
  addChildTopic,
  addLines,
  addSiblingTopic,
  indentTopic,
  moveTopic,
  outdentTopic,
  outlineRows,
  removeTopic,
} from "@/lib/mindmap-outline";
import { blocksFromText } from "@/lib/note-text";
import { cn } from "@/lib/utils";
import { TopicBar, TopicButton } from "./TopicBar";
import { colorVar } from "./parts";

/** The mind map written like a list: Enter adds a topic, Tab puts it inside the one above. */
export function OutlineView({
  doc,
  selectedId,
  readOnly,
  visible,
  actionBar,
  onSelect,
  onChange,
  onTitle,
  onToggle,
  onUndo,
  onRedo,
}: {
  doc: MapDoc;
  selectedId: string | null;
  readOnly: boolean;
  visible: boolean;
  /** Off when the map beside the list already shows its own buttons. */
  actionBar: boolean;
  onSelect: (id: string) => void;
  onChange: (next: MapDoc) => void;
  onTitle: (id: string, title: string) => void;
  onToggle: (id: string) => void;
  onUndo: () => void;
  onRedo: () => void;
}) {
  const rows = outlineRows(doc);
  const refs = useRef(new Map<string, HTMLTextAreaElement>());
  const [focusId, setFocusId] = useState<string | null>(null);
  const [active, setActive] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const keyboard = useKeyboard();
  const current = rows.find((r) => r.node.id === (active ?? selectedId));
  const id = current?.node.id;

  useLayoutEffect(() => {
    if (!focusId) return;
    const el = refs.current.get(focusId);
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
    setFocusId(null);
  }, [focusId, doc]);

  // A brand new map opens ready to type.
  useEffect(() => {
    if (!readOnly && visible && doc.nodes.length === 1) refs.current.get(doc.nodes[0]!.id)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const apply = (next: MapDoc | null, focus?: string) => {
    if (!next || readOnly) return;
    onChange(next);
    if (focus) setFocusId(focus);
  };
  const add = (kind: "same" | "inside", ref = id ?? rows[0]!.node.id) => {
    if (readOnly) return;
    const r = kind === "same" ? addSiblingTopic(doc, ref) : addChildTopic(doc, ref);
    onSelect(r.id);
    apply(r.doc, r.id);
  };
  const remove = (ref: string) => {
    const i = rows.findIndex((r) => r.node.id === ref);
    const previous = rows[i - 1]?.node.id;
    const next = removeTopic(doc, ref);
    if (!next) return;
    if (previous) onSelect(previous);
    apply(next, previous);
  };
  const focusRow = (i: number) => rows[i] && refs.current.get(rows[i]!.node.id)?.focus();

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>, i: number) {
    const { node, hasKids } = rows[i]!;
    const el = e.currentTarget;
    const mod = e.metaKey || e.ctrlKey;
    if (mod && (e.key.toLowerCase() === "z" || e.key.toLowerCase() === "y")) {
      e.preventDefault();
      if (e.key.toLowerCase() === "y" || e.shiftKey) onRedo();
      else onUndo();
    } else if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      // Enter on an empty new topic steps one level out, like a list.
      if (!node.title && !hasKids && rows[i]!.depth > 1) apply(outdentTopic(doc, node.id), node.id);
      else add("same", node.id);
    } else if (e.key === "Tab") {
      e.preventDefault();
      apply(e.shiftKey ? outdentTopic(doc, node.id) : indentTopic(doc, node.id), node.id);
    } else if (e.key === "Backspace" && !node.title && !hasKids) {
      e.preventDefault();
      remove(node.id);
    } else if (e.key === "ArrowUp" && el.selectionStart === 0) {
      e.preventDefault();
      focusRow(i - 1);
    } else if (e.key === "ArrowDown" && el.selectionStart === el.value.length) {
      e.preventDefault();
      focusRow(i + 1);
    } else if (e.key === "Escape") {
      el.blur();
    }
  }

  function onPaste(e: React.ClipboardEvent, ref: string) {
    const text = e.clipboardData.getData("text/plain");
    if (readOnly || !text.trim().includes("\n")) return;
    const lines = blocksFromText(text);
    if (!lines.length) return;
    e.preventDefault();
    const r = addLines(doc, ref, lines);
    apply(r.doc, r.id);
  }

  const bar = !readOnly && (
    <TopicBar label="Topic actions" className="border-t">
      <TopicButton label="Add topic" text="Topic" tone="primary" onClick={() => add("same")}>
        <Plus className="h-4 w-4" />
      </TopicButton>
      <TopicButton
        label="Add sub-topic"
        text="Sub-topic"
        tone="primary"
        onClick={() => add("inside")}
      >
        <CornerDownRight className="h-4 w-4" />
      </TopicButton>
      <TopicButton
        label="Move left"
        text="Left"
        disabled={!id}
        onClick={() => id && apply(outdentTopic(doc, id), id)}
      >
        <IndentDecrease className="h-4 w-4" />
      </TopicButton>
      <TopicButton
        label="Move right"
        text="Right"
        disabled={!id}
        onClick={() => id && apply(indentTopic(doc, id), id)}
      >
        <IndentIncrease className="h-4 w-4" />
      </TopicButton>
      <TopicButton
        label="Move up"
        text="Up"
        disabled={!id}
        onClick={() => id && apply(moveTopic(doc, id, -1), id)}
      >
        <ArrowUp className="h-4 w-4" />
      </TopicButton>
      <TopicButton
        label="Move down"
        text="Down"
        disabled={!id}
        onClick={() => id && apply(moveTopic(doc, id, 1), id)}
      >
        <ArrowDown className="h-4 w-4" />
      </TopicButton>
      <TopicButton
        label="Delete topic"
        text="Delete"
        tone="danger"
        disabled={!current?.node.parentId}
        onClick={() => id && remove(id)}
      >
        <Trash2 className="h-4 w-4" />
      </TopicButton>
    </TopicBar>
  );

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-24 pt-3">
        <ul aria-label="Topics">
          {rows.map(({ node, depth, hasKids }, i) => (
            <li
              key={node.id}
              className={cn(
                "flex items-start gap-1 rounded-lg pr-1",
                node.id === selectedId && "bg-accent/60",
              )}
              style={{ paddingLeft: Math.min(depth, 8) * 20 }}
            >
              <button
                type="button"
                aria-label={node.collapsed ? "Expand" : "Collapse"}
                onClick={() => onToggle(node.id)}
                disabled={!hasKids || !node.parentId || readOnly}
                className="flex h-10 w-7 shrink-0 items-center justify-center text-muted-foreground"
              >
                {hasKids && node.parentId ? (
                  <ChevronRight
                    className={cn("h-4 w-4 transition-transform", !node.collapsed && "rotate-90")}
                  />
                ) : (
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{
                      background:
                        node.color === "default" ? "var(--primary)" : colorVar(node.color),
                    }}
                  />
                )}
              </button>
              <textarea
                ref={(el) => {
                  if (el) refs.current.set(node.id, el);
                  else refs.current.delete(node.id);
                }}
                value={node.title}
                rows={1}
                maxLength={300}
                readOnly={readOnly}
                aria-label={depth === 0 ? "Central topic" : `Topic, level ${depth}`}
                placeholder={depth === 0 ? "Central idea" : "Type a topic…"}
                onChange={(e) => onTitle(node.id, e.target.value.replace(/\n/g, " "))}
                onFocus={() => {
                  setActive(node.id);
                  onSelect(node.id);
                }}
                onKeyDown={(e) => onKeyDown(e, i)}
                onPaste={(e) => onPaste(e, node.id)}
                className={cn(
                  "field-sizing-content min-h-10 w-full min-w-0 resize-none bg-transparent py-2 text-base leading-6 outline-none placeholder:text-muted-foreground/50",
                  depth === 0 && "text-lg font-semibold",
                  depth === 1 && "font-medium",
                )}
              />
              {node.collapsed && (
                <span className="self-center text-xs text-muted-foreground">
                  +{childCount(doc, node.id)}
                </span>
              )}
            </li>
          ))}
        </ul>
        {!readOnly && (
          <button
            type="button"
            onClick={() => add("inside", rows[0]!.node.id)}
            className="mt-2 flex h-11 w-full items-center gap-2 rounded-lg border border-dashed px-3 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <Plus className="h-4 w-4" /> Add main topic
          </button>
        )}
        {!isMobile && !readOnly && (
          <p className="mt-3 px-2 text-xs text-muted-foreground">
            Enter: new topic · Tab: move inside · Shift+Tab: move out
          </p>
        )}
      </div>
      {visible &&
        actionBar &&
        bar &&
        (isMobile
          ? createPortal(
              <div className="fixed inset-x-0 z-40" style={{ bottom: toolbarBottom(keyboard) }}>
                {bar}
              </div>,
              document.body,
            )
          : bar)}
    </div>
  );
}

function childCount(doc: MapDoc, id: string) {
  return doc.nodes.filter((n) => n.parentId === id).length;
}
