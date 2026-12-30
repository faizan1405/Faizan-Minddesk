// How a line (with its checkbox) and a picture are drawn inside the editor.
import type { Node as PMNode } from "prosemirror-model";
import type { Decoration, EditorView, NodeView } from "prosemirror-view";

type GetPos = () => number | undefined;

function el<K extends keyof HTMLElementTagNameMap>(
  name: K,
  className: string,
  attrs: Record<string, string> = {},
) {
  const node = document.createElement(name);
  node.className = className;
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  return node;
}

export class LineView implements NodeView {
  dom = el("div", "nl");
  contentDOM = el("div", "nl-text");
  private box = el("button", "nl-check", {
    type: "button",
    role: "checkbox",
    contenteditable: "false",
  });

  constructor(
    private node: PMNode,
    view: EditorView,
    getPos: GetPos,
    decorations: readonly Decoration[] = [],
  ) {
    this.box.addEventListener("mousedown", (e) => e.preventDefault());
    this.box.addEventListener("click", () => {
      const pos = getPos();
      if (pos === undefined) return;
      view.dispatch(view.state.tr.setNodeAttribute(pos, "checked", !this.node.attrs["checked"]));
    });
    this.dom.append(this.box, this.contentDOM);
    this.paint(decorations);
  }

  private paint(decorations: readonly Decoration[]) {
    const { kind, checked, indent, callout } = this.node.attrs;
    // The number ("2.") and the hint on an empty line are worked out for the whole note.
    const extra = (name: string) =>
      decorations.map((d) => (d.spec as Record<string, string>)[name]).find(Boolean);
    const label = extra("label");
    const hint = extra("hint");
    if (label) this.dom.dataset["label"] = label;
    else delete this.dom.dataset["label"];
    if (hint) this.contentDOM.dataset["hint"] = hint;
    else delete this.contentDOM.dataset["hint"];
    this.dom.dataset["kind"] = kind as string;
    this.dom.dataset["indent"] = String(indent);
    this.dom.dataset["checked"] = String(Boolean(checked));
    if (callout) this.dom.dataset["callout"] = callout as string;
    else delete this.dom.dataset["callout"];
    this.box.hidden = kind !== "check";
    this.box.setAttribute("aria-checked", String(Boolean(checked)));
    this.box.setAttribute("aria-label", this.node.textContent || "Checklist item");
  }

  update(node: PMNode, decorations: readonly Decoration[]) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.paint(decorations);
    return true;
  }

  ignoreMutation(m: MutationRecord | { type: "selection"; target: globalThis.Node }) {
    return m.type !== "selection" && !this.contentDOM.contains(m.target);
  }
}

export type ImageActions = {
  open: (image: { url: string; caption: string | null; alt: string | null }) => void;
  replace: (pos: number) => void;
};

export class ImageView implements NodeView {
  dom = el("figure", "nl-image", { contenteditable: "false" });
  private img = el("img", "nl-image-img", { loading: "lazy" });
  private caption = el("input", "nl-image-caption", {
    placeholder: "Add a caption…",
    "aria-label": "Image caption",
    maxlength: "1000",
  });
  private status = el("p", "nl-image-status");
  private bar = el("div", "nl-image-bar");

  constructor(
    private node: PMNode,
    view: EditorView,
    getPos: GetPos,
    actions: ImageActions,
  ) {
    const button = (label: string, onClick: (pos: number) => void) => {
      const b = el("button", "nl-image-btn", { type: "button" });
      b.textContent = label;
      b.addEventListener("click", () => {
        const pos = getPos();
        if (pos !== undefined) onClick(pos);
      });
      return b;
    };
    const open = () => {
      const { url, caption, alt } = this.node.attrs;
      if (url) actions.open({ url, caption, alt });
    };
    this.img.addEventListener("click", open);
    this.status.addEventListener("click", () => {
      const pos = getPos();
      if (pos !== undefined && !this.node.attrs["uploadId"] && !this.node.attrs["url"]) actions.replace(pos);
    });
    this.bar.append(
      button("View", open),
      button("Replace", (pos) => actions.replace(pos)),
      button("Remove", (pos) => view.dispatch(view.state.tr.delete(pos, pos + this.node.nodeSize))),
    );
    this.caption.addEventListener("input", () => {
      const pos = getPos();
      if (pos === undefined) return;
      const value = this.caption.value;
      view.dispatch(
        view.state.tr.setNodeMarkup(pos, undefined, { ...this.node.attrs, caption: value, text: value }),
      );
    });
    this.dom.append(this.img, this.status, this.bar, this.caption);
    this.paint();
  }

  private paint() {
    const { url, caption, alt, uploadId } = this.node.attrs;
    this.img.hidden = !url;
    if (url && this.img.getAttribute("src") !== url) this.img.setAttribute("src", url as string);
    this.img.alt = (alt || caption || "Note attachment") as string;
    this.status.hidden = Boolean(url) && !uploadId;
    this.status.textContent = uploadId ? "Uploading image…" : "Tap to choose an image";
    this.bar.hidden = !url || Boolean(uploadId);
    this.caption.hidden = !url;
    if (this.caption.value !== ((caption as string | null) ?? ""))
      this.caption.value = (caption as string | null) ?? "";
  }

  update(node: PMNode) {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.paint();
    return true;
  }

  // Typing in the caption and tapping the buttons belong to the picture, not to the note.
  stopEvent(e: Event) {
    return e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement;
  }

  ignoreMutation() {
    return true;
  }
}
