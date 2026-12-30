import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";
import { selectAll } from "prosemirror-commands";
import { TextSelection } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { PageEditor } from "@/components/notes/PageEditor";
import type { NoteEditorElement } from "@/components/notes/NoteEditor";
import * as apiClient from "@/lib/api-client";
import { sliceFromText, textFromSlice } from "@/lib/note-editor/commands";
import { docToBlocks } from "@/lib/note-editor/convert";
import type { UploadedImage } from "@/lib/images-client";
import type { Block } from "@/lib/page-content";
import type { PageFull, PageMeta } from "@/lib/pages";

// jsdom has no layout; ProseMirror asks for it when it scrolls the caret into view.
const noRects = () => Object.assign([], { item: () => null }) as unknown as DOMRectList;
Object.assign(Text.prototype, { getClientRects: noRects });
Object.assign(Range.prototype, { getClientRects: noRects, getBoundingClientRect: () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 }) });

const navigate = vi.fn();
vi.mock("@tanstack/react-router", () => ({
  useNavigate: () => navigate,
  Link: ({ children }: { children: React.ReactNode }) => children,
}));

let upload: (value: UploadedImage) => void;
vi.mock("@/lib/images-client", async () => ({
  ...(await vi.importActual<typeof import("@/lib/images-client")>("@/lib/images-client")),
  uploadNoteImage: vi.fn(() => new Promise<UploadedImage>((resolve) => (upload = resolve))),
}));

let server: PageFull;
let calls: { method: string; path: string; body?: Record<string, unknown> }[];

const note = (blocks: Block[], title = "Plan"): PageFull => ({
  id: "n1", project_id: null, parent_id: null, title, position: 1, is_pinned: false, version: 1,
  created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z",
  content: { blocks },
});

beforeEach(() => {
  calls = [];
  server = note([{ id: "a", type: "p", text: "Hello world" }]);
  vi.spyOn(apiClient, "api").mockImplementation(async (path: string, init: { method?: string; body?: unknown } = {}) => {
    const method = init.method ?? "GET";
    const body = init.body as Record<string, unknown> | undefined;
    calls.push({ method, path, ...(body ? { body: structuredClone(body) } : {}) });
    const meta = (): PageMeta => { const { content: _c, ...m } = server; return m; };
    if (path === "/api/pages") return [meta()] as never;
    if (path === `/api/pages/${server.id}`) {
      if (method === "PATCH") {
        if (body!["content"]) {
          if (body!["base_version"] !== server.version) throw new apiClient.ApiRequestError(409, "changed");
          server = { ...server, content: body!["content"] as PageFull["content"], title: body!["title"] as string, version: server.version + 1 };
        } else server = { ...server, ...(body as Partial<PageFull>) };
        return meta() as never;
      }
      return (method === "GET" ? structuredClone(server) : { ok: true }) as never;
    }
    return {} as never;
  });
});
afterEach(() => vi.restoreAllMocks());

async function open() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={qc}>
      <PageEditor pageId="n1" />
    </QueryClientProvider>,
  );
  const surface = (await screen.findByRole("textbox", { name: "Note" })) as NoteEditorElement;
  return { ...view, qc, editor: surface.editorView! };
}

const caret = (editor: EditorView, pos: number) =>
  act(() => editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, pos))));
const press = (editor: EditorView, key: string, more: Record<string, unknown> = {}) =>
  act(() => void fireEvent.keyDown(editor.dom, { key, ...more }));
/** Typing as the browser reports it, so that "- " and "[] " turn into lists. */
const type = (editor: EditorView, text: string) =>
  act(() => {
    for (const ch of text) {
      const { from, to } = editor.state.selection;
      const handled = editor.someProp("handleTextInput", (f) => f(editor, from, to, ch, () => editor.state.tr));
      if (!handled) editor.dispatch(editor.state.tr.insertText(ch));
    }
  });
const lines = (editor: EditorView) => docToBlocks(editor.state.doc).map(({ id: _id, ...b }) => b);
const saved = () => calls.filter((c) => c.method === "PATCH" && c.body?.["content"]);
const waitSaved = () => waitFor(() => expect(saved().length).toBeGreaterThan(0), { timeout: 3000 });

describe("note editor", () => {
  it("does not save a note that was only opened", async () => {
    server = note([{ id: "a", type: "check", text: "**Old** line", checked: true }]);
    const { unmount } = await open();
    unmount();
    expect(saved()).toHaveLength(0);
  });

  it("selects the whole note with Ctrl+A, copies it as text and can clear it", async () => {
    server = note([
      { id: "a", type: "h2", text: "Sales" },
      { id: "b", type: "check", text: "Call Ravi", checked: true },
      { id: "c", type: "number", text: "Quote", indent: 1 },
      { id: "d", type: "bullet", text: "Follow up" },
    ]);
    const { editor } = await open();
    await caret(editor, 1);
    press(editor, "a", { ctrlKey: true, keyCode: 65 });
    expect(editor.state.selection.from).toBe(0);
    expect(editor.state.selection.to).toBe(editor.state.doc.content.size);
    expect(textFromSlice(editor.state.selection.content())).toBe("Sales\n☑ Call Ravi\n  a. Quote\n- Follow up");
    act(() => editor.dispatch(editor.state.tr.deleteSelection()));
    expect(lines(editor)).toEqual([expect.objectContaining({ text: "" })]);
  });

  it("makes a checklist by typing, adds lines with Enter and ticks them", async () => {
    server = note([{ id: "a", type: "p", text: "" }]);
    const { editor } = await open();
    await caret(editor, 1);
    type(editor, "[] milk");
    press(editor, "Enter");
    type(editor, "eggs");
    fireEvent.click(screen.getByRole("checkbox", { name: "milk" }));
    expect(lines(editor)).toEqual([
      { type: "check", text: "milk", checked: true },
      { type: "check", text: "eggs", checked: false },
    ]);
    await waitSaved();
    expect(screen.getByText("1 of 2 done")).toBeInTheDocument();
    const sent = saved().at(-1)!.body!["content"] as { blocks: Block[] };
    expect(new Set(sent.blocks.map((b) => b.id)).size).toBe(2);
  });

  it("numbers lines, leaves the list on an empty one, and indents with Tab", async () => {
    server = note([{ id: "a", type: "p", text: "" }]);
    const { editor } = await open();
    await caret(editor, 1);
    type(editor, "1. one");
    press(editor, "Enter");
    press(editor, "Tab");
    type(editor, "sub");
    press(editor, "Enter");
    press(editor, "Enter"); // empty: one step out
    press(editor, "Enter"); // empty again: leave the list
    type(editor, "after");
    expect(lines(editor)).toEqual([
      { type: "number", text: "one" },
      { type: "number", text: "sub", indent: 1 },
      { type: "p", text: "after" },
    ]);
  });

  it("keeps the tick with its text when Enter is pressed in front of it", async () => {
    server = note([{ id: "a", type: "check", text: "done", checked: true }]);
    const { editor } = await open();
    await caret(editor, 1);
    press(editor, "Enter");
    expect(lines(editor)).toEqual([
      { type: "check", text: "", checked: false },
      { type: "check", text: "done", checked: true },
    ]);
  });

  it("removes the list mark with Backspace and keeps the words; Ctrl+Z brings it back", async () => {
    server = note([{ id: "a", type: "bullet", text: "item" }]);
    const { editor } = await open();
    await caret(editor, 1);
    press(editor, "Backspace", { keyCode: 8 });
    expect(lines(editor)).toEqual([{ type: "p", text: "item" }]);
    press(editor, "z", { ctrlKey: true, keyCode: 90 });
    expect(lines(editor)).toEqual([{ type: "bullet", text: "item" }]);
  });

  it("turns several selected lines into a checklist and moves lines", async () => {
    server = note([{ id: "a", type: "p", text: "one" }, { id: "b", type: "p", text: "two" }]);
    const { editor } = await open();
    act(() => void selectAll(editor.state, editor.dispatch));
    fireEvent.click(screen.getByRole("button", { name: "Checklist" }));
    expect(lines(editor).map((b) => b.type)).toEqual(["check", "check"]);
    await caret(editor, 7);
    fireEvent.click(screen.getByRole("button", { name: "Move line up" }));
    expect(lines(editor).map((b) => b.text)).toEqual(["two", "one"]);
  });

  it("reads pasted text with bullets and ticks as separate lines", async () => {
    server = note([{ id: "a", type: "p", text: "" }]);
    const { editor } = await open();
    await caret(editor, 1);
    const slice = sliceFromText(editor.state, "- apples\n\n\n☑ bread\n2) tea\nplain")!;
    expect(slice.content.childCount).toBe(5);
    act(() => editor.dispatch(editor.state.tr.replaceWith(0, editor.state.doc.content.size, slice.content)));
    expect(lines(editor)).toEqual([
      { type: "bullet", text: "apples" },
      { type: "p", text: "" },
      { type: "check", text: "bread", checked: true },
      { type: "number", text: "tea" },
      { type: "p", text: "plain" },
    ]);
  });

  it("keeps what is typed while a picture uploads", async () => {
    const { editor } = await open();
    await caret(editor, 12);
    fireEvent.change(screen.getByLabelText("Upload image file"), {
      target: { files: [new File(["x"], "bill.png", { type: "image/png" })] },
    });
    expect(screen.getByText("Uploading image…")).toBeInTheDocument();
    type(editor, "typed meanwhile");
    await act(async () => upload({ id: "i", url: "/api/images/i", fileName: "bill.png", fileSize: 1, mimeType: "image/png" }));
    expect(lines(editor)).toEqual([
      { type: "p", text: "Hello world" },
      expect.objectContaining({ type: "image", url: "/api/images/i", alt: "bill.png" }),
      { type: "p", text: "typed meanwhile" },
    ]);
  });

  it("shows a conflict instead of overwriting, and loads the latest version on request", async () => {
    const { editor } = await open();
    server = { ...server, version: 2, content: { blocks: [{ id: "a", type: "p", text: "from the other phone" }] } };
    await caret(editor, 1);
    type(editor, "mine ");
    const load = await screen.findByRole("button", { name: "Load latest version" }, { timeout: 3000 });
    expect(server.content.blocks[0]!.text).toBe("from the other phone");
    fireEvent.click(load);
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Note" }).textContent).toBe("from the other phone"));
  });

  it("pins from the header without a conflict", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Pin note" }));
    await waitFor(() => expect(server.is_pinned).toBe(true));
    expect(screen.getByRole("button", { name: "Unpin note" })).toBeInTheDocument();
  });

  it("moves a note left completely blank to the Recycle Bin when you leave it", async () => {
    server = note([{ id: "a", type: "p", text: "" }], "");
    const { unmount } = await open();
    await waitFor(() => expect(calls.some((c) => c.path === "/api/pages")).toBe(true));
    unmount();
    await waitFor(() => expect(calls.some((c) => c.method === "DELETE")).toBe(true));
  });

  it("keeps a note that has any text", async () => {
    server = note([{ id: "a", type: "p", text: "x" }], "");
    const { unmount } = await open();
    await waitFor(() => expect(calls.some((c) => c.path === "/api/pages")).toBe(true));
    unmount();
    await new Promise((r) => setTimeout(r, 50));
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });
});
