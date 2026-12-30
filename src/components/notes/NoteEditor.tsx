// The note body: one editable surface, so selecting, copying and deleting work across lines.
import { useCallback, useEffect, useRef, useState } from "react";
import { selectAll } from "prosemirror-commands";
import { history, redo, redoDepth, undo, undoDepth } from "prosemirror-history";
import { EditorState, Selection, type Command } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import "prosemirror-view/style/prosemirror.css";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { uploadNoteImage, validateImageFile } from "@/lib/images-client";
import { newBlockId, type Block } from "@/lib/page-content";
import { blocksToDoc, docToBlocks } from "@/lib/note-editor/convert";
import {
  activeKind, changeIndent, insertDivider, linePlugin, moveLines, noteInputRules, noteKeymaps,
  setKind, sliceFromText, textFromSlice, toggleBold,
} from "@/lib/note-editor/commands";
import { schema, type LineKind } from "@/lib/note-editor/schema";
import { ImageView, LineView } from "@/lib/note-editor/views";
import { EditorToolbar } from "./EditorToolbar";

export type NoteEditorElement = HTMLElement & { editorView?: EditorView };

type Props = {
  initialBlocks: Block[];
  onChange: (blocks: Block[]) => void;
  /** Bump it to put the cursor at the start of the note (Enter in the title). */
  focusSignal?: number;
};

type Bar = { kind: LineKind | undefined; bold: boolean; canUndo: boolean; canRedo: boolean };

function barState(state: EditorState): Bar {
  const bold = schema.marks["bold"]!;
  const { from, to, empty, $from } = state.selection;
  return {
    kind: activeKind(state),
    bold: empty
      ? Boolean(bold.isInSet(state.storedMarks ?? $from.marks()))
      : state.doc.rangeHasMark(from, to, bold),
    canUndo: undoDepth(state) > 0,
    canRedo: redoDepth(state) > 0,
  };
}

export function NoteEditor({ initialBlocks, onChange, focusSignal = 0 }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const changed = useRef(onChange);
  changed.current = onChange;
  const first = useRef(initialBlocks);
  const fileInput = useRef<HTMLInputElement>(null);
  const replaceAt = useRef<number | null>(null);
  const [bar, setBar] = useState<Bar>({ kind: undefined, bold: false, canUndo: false, canRedo: false });
  const [zoom, setZoom] = useState<{ url: string; caption: string | null; alt: string | null } | null>(null);

  const findUpload = (view: EditorView, uploadId: string) => {
    let found: number | null = null;
    view.state.doc.forEach((node, pos) => {
      if (node.attrs["uploadId"] === uploadId) found = pos;
    });
    return found as number | null;
  };

  /** Puts a placeholder where the picture goes, then fills it in when the upload finishes. */
  const upload = useCallback(async (file: File, replacePos?: number) => {
    const view = viewRef.current;
    if (!view) return;
    try {
      validateImageFile(file);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Invalid image file.");
      return;
    }
    const uploadId = newBlockId();
    if (replacePos !== undefined) {
      view.dispatch(view.state.tr.setNodeAttribute(replacePos, "uploadId", uploadId));
    } else {
      const { $to } = view.state.selection;
      const image = schema.nodes["image"]!.create({ uploadId, bid: newBlockId() });
      const line = schema.nodes["line"]!.create({ bid: newBlockId() });
      const tr = view.state.tr;
      let at: number;
      if ($to.depth === 1 && $to.parent.type.name === "line" && !$to.parent.content.size) {
        at = $to.before();
        tr.replaceWith(at, at + $to.parent.nodeSize, [image, line]);
      } else {
        at = $to.depth ? $to.after(1) : view.state.selection.to;
        tr.insert(at, [image, line]);
      }
      tr.setSelection(Selection.near(tr.doc.resolve(at + image.nodeSize + 1)));
      view.dispatch(tr.scrollIntoView());
    }

    const finish = (attrs: Record<string, unknown> | null) => {
      const current = viewRef.current;
      if (!current) return;
      const pos = findUpload(current, uploadId);
      if (pos === null) return;
      const node = current.state.doc.nodeAt(pos)!;
      const tr =
        attrs === null && !node.attrs["url"]
          ? current.state.tr.delete(pos, pos + node.nodeSize)
          : current.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...attrs, uploadId: null });
      current.dispatch(tr.setMeta("addToHistory", false));
    };

    try {
      const done = await uploadNoteImage(file);
      finish({ url: done.url, fileSize: done.fileSize, alt: file.name, text: file.name });
    } catch (err) {
      finish(null);
      toast.error(err instanceof Error ? err.message : "Failed to upload image.");
    }
  }, []);

  useEffect(() => {
    const imagesIn = (list: FileList | null | undefined) =>
      Array.from(list ?? []).filter((f) => f.type.startsWith("image/"));
    const addImages = (files: File[]) => {
      for (const f of files) void upload(f);
      return true;
    };

    const view: EditorView = new EditorView(
      { mount: document.createElement("div") },
      {
        state: EditorState.create({
          doc: blocksToDoc(first.current),
          plugins: [
            noteInputRules(),
            ...noteKeymaps(),
            history({ depth: 300 }),
            linePlugin("Write something…  “[] ” for a checklist, “1. ” for numbers"),
          ],
        }),
        attributes: {
          class: "note-doc",
          role: "textbox",
          "aria-multiline": "true",
          "aria-label": "Note",
          autocapitalize: "sentences",
          spellcheck: "true",
        },
        nodeViews: {
          line: (node, v, getPos, decorations) => new LineView(node, v, getPos, decorations),
          image: (node, v, getPos) =>
            new ImageView(node, v, getPos, {
              open: setZoom,
              replace: (pos) => {
                replaceAt.current = pos;
                fileInput.current?.click();
              },
            }),
        },
        clipboardTextSerializer: textFromSlice,
        handlePaste(v, event) {
          const data = event.clipboardData;
          if (!data) return false;
          const files = imagesIn(data.files);
          const html = data.getData("text/html");
          if (files.length && !html) return addImages(files);
          // Copied from MindDesk, or a web page with real lists and headings: keep its shape.
          if (/data-pm-slice|<li[\s>]|<h[1-3][\s>]/i.test(html)) return false;
          const { selection } = v.state;
          if (selection.$from.parent.type.name === "code") return false;
          const slice = sliceFromText(v.state, data.getData("text/plain"));
          if (!slice) return false;
          const { $from, empty } = selection;
          const tr = v.state.tr;
          if (empty && $from.depth === 1 && $from.parent.type.name === "line" && !$from.parent.content.size) {
            const at = $from.before();
            tr.replaceWith(at, at + $from.parent.nodeSize, slice.content);
            tr.setSelection(Selection.near(tr.doc.resolve(at + slice.content.size - 1), -1));
          } else tr.replaceSelection(slice);
          v.dispatch(tr.scrollIntoView().setMeta("paste", true));
          return true;
        },
        handleDrop(_v, event) {
          const files = imagesIn((event as DragEvent).dataTransfer?.files);
          if (!files.length) return false;
          event.preventDefault();
          return addImages(files);
        },
        // Keeps the line being typed clear of the header and the phone toolbar.
        scrollThreshold: { top: 70, bottom: 90, left: 0, right: 0 },
        scrollMargin: { top: 70, bottom: 90, left: 0, right: 0 },
        dispatchTransaction(tr) {
          const state = view.state.apply(tr);
          view.updateState(state);
          if (tr.docChanged) changed.current(docToBlocks(state.doc));
          setBar((old) => {
            const next = barState(state);
            return (Object.keys(next) as (keyof Bar)[]).every((k) => old[k] === next[k]) ? old : next;
          });
        },
      },
    );
    (view.dom as NoteEditorElement).editorView = view;
    host.current!.appendChild(view.dom);
    viewRef.current = view;
    setBar(barState(view.state));

    // Ctrl+A right after opening a note selects the note, not the whole app.
    const onSelectAll = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "a") return;
      if (document.activeElement && document.activeElement !== document.body) return;
      e.preventDefault();
      view.focus();
      selectAll(view.state, view.dispatch);
    };
    window.addEventListener("keydown", onSelectAll);

    return () => {
      window.removeEventListener("keydown", onSelectAll);
      viewRef.current = null;
      view.destroy();
      view.dom.remove();
    };
  }, [upload]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view || !focusSignal) return;
    view.focus();
    view.dispatch(view.state.tr.setSelection(Selection.atStart(view.state.doc)));
  }, [focusSignal]);

  const run = (command: Command) => {
    const view = viewRef.current;
    if (!view) return;
    command(view.state, view.dispatch, view);
    view.focus();
  };

  return (
    <div className="note-editor">
      <EditorToolbar
        {...bar}
        onUndo={() => run(undo)}
        onRedo={() => run(redo)}
        onKind={(kind) => run(setKind(kind))}
        onIndent={(delta) => run(changeIndent(delta))}
        onMove={(dir) => run(moveLines(dir))}
        onBold={() => run(toggleBold)}
        onDivider={() => run(insertDivider())}
        onImage={() => {
          replaceAt.current = null;
          fileInput.current?.click();
        }}
      />
      <div ref={host} />
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-label="Upload image file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          const pos = replaceAt.current;
          if (file) void upload(file, pos ?? undefined);
          e.target.value = "";
        }}
      />
      <Dialog open={Boolean(zoom)} onOpenChange={(open) => !open && setZoom(null)}>
        <DialogContent className="max-w-[min(96vw,1000px)] p-3">
          <DialogTitle className="sr-only">Image preview</DialogTitle>
          <DialogDescription className="sr-only">Full size view of the note image</DialogDescription>
          {zoom && (
            <img
              src={zoom.url}
              alt={zoom.alt || zoom.caption || "Note attachment"}
              className="max-h-[82vh] w-full object-contain"
            />
          )}
          {zoom?.caption && <p className="text-center text-sm text-muted-foreground">{zoom.caption}</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
