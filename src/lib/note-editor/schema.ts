// The note editor's document: a flat list of lines, so one selection can span the whole note.
// It maps 1:1 onto the saved blocks (see convert.ts); the storage format is unchanged.
import { Schema } from "prosemirror-model";

export type LineKind = "p" | "h1" | "h2" | "h3" | "bullet" | "number" | "check" | "callout";

export const isListKind = (k: LineKind) => k === "bullet" || k === "number" || k === "check";

const BASE = { indent: { default: 0 }, bid: { default: null } };

/** Pasted HTML: which kind of line an element becomes. */
const tag = (name: string, attrs: Record<string, unknown>) => ({ tag: name, getAttrs: () => attrs });

export const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    line: {
      group: "block",
      content: "inline*",
      attrs: {
        kind: { default: "p" },
        checked: { default: false },
        callout: { default: null },
        ...BASE,
      },
      parseDOM: [
        {
          tag: "div[data-kind]",
          getAttrs: (el) => ({
            kind: el.getAttribute("data-kind"),
            checked: el.getAttribute("data-checked") === "true",
            indent: Number(el.getAttribute("data-indent") ?? 0),
            callout: el.getAttribute("data-callout"),
          }),
          contentElement: (el: Node) =>
            (el as HTMLElement).querySelector<HTMLElement>(".nl-text") ?? (el as HTMLElement),
        },
        {
          tag: "li",
          getAttrs: (el) => ({
            kind: el.parentElement?.tagName === "OL" ? "number" : "bullet",
          }),
        },
        tag("h1", { kind: "h1" }),
        tag("h2", { kind: "h2" }),
        tag("h3", { kind: "h3" }),
        tag("p", { kind: "p" }),
      ],
      toDOM: (n) => [
        "div",
        {
          "data-kind": n.attrs["kind"] as string,
          "data-indent": String(n.attrs["indent"]),
          "data-checked": String(n.attrs["checked"]),
          ...(n.attrs["callout"] ? { "data-callout": n.attrs["callout"] as string } : {}),
        },
        0,
      ],
    },
    code: {
      group: "block",
      content: "text*",
      marks: "",
      code: true,
      defining: true,
      attrs: { language: { default: null }, ...BASE },
      parseDOM: [{ tag: "pre", preserveWhitespace: "full" }],
      toDOM: () => ["pre", ["code", 0]],
    },
    divider: {
      group: "block",
      atom: true,
      attrs: { text: { default: "" }, ...BASE },
      parseDOM: [{ tag: "hr" }],
      toDOM: () => ["hr"],
    },
    image: {
      group: "block",
      atom: true,
      draggable: true,
      attrs: {
        url: { default: null },
        caption: { default: null },
        alt: { default: null },
        fileSize: { default: null },
        text: { default: "" },
        uploadId: { default: null },
        ...BASE,
      },
      // Only images copied inside MindDesk come back; pictures on web pages are not stored.
      parseDOM: [
        {
          tag: "img[data-note-image]",
          getAttrs: (el) => ({
            url: el.getAttribute("src"),
            caption: el.getAttribute("data-caption"),
            alt: el.getAttribute("alt"),
            text: el.getAttribute("data-caption") ?? "",
          }),
        },
      ],
      toDOM: (n) => [
        "img",
        {
          "data-note-image": "",
          src: (n.attrs["url"] as string | null) ?? "",
          alt: (n.attrs["alt"] as string | null) ?? "",
          "data-caption": (n.attrs["caption"] as string | null) ?? "",
        },
      ],
    },
    text: { group: "inline" },
    hard_break: {
      group: "inline",
      inline: true,
      selectable: false,
      linebreakReplacement: true,
      parseDOM: [{ tag: "br" }],
      toDOM: () => ["br"],
    },
  },
  marks: {
    bold: {
      parseDOM: [
        { tag: "strong" },
        // Google Docs wraps everything in <b style="font-weight:normal">.
        { tag: "b", getAttrs: (el) => el.style.fontWeight !== "normal" && null },
        { style: "font-weight", getAttrs: (v) => /^(bold|bolder|[6-9]\d{2})$/.test(v) && null },
      ],
      toDOM: () => ["strong", 0],
    },
  },
});
