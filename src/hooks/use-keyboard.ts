import { useEffect, useState } from "react";

const isField = (el: Element | null) =>
  el instanceof HTMLElement &&
  (el.isContentEditable ||
    el.tagName === "TEXTAREA" ||
    (el.tagName === "INPUT" &&
      !["checkbox", "radio", "button", "submit", "range", "file"].includes(
        (el as HTMLInputElement).type,
      )));

/**
 * For toolbars pinned to the bottom of a phone screen: whether a text field has focus
 * (the bottom navigation hides then) and how much of the screen the keyboard covers.
 */
export function useKeyboard() {
  const [state, setState] = useState({ typing: false, inset: 0 });
  useEffect(() => {
    const vv = window.visualViewport;
    const read = () => {
      const typing = isField(document.activeElement);
      const inset =
        typing && vv ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      setState((s) => (s.typing === typing && s.inset === inset ? s : { typing, inset }));
    };
    const later = () => setTimeout(read, 0);
    document.addEventListener("focusin", read);
    document.addEventListener("focusout", later);
    vv?.addEventListener("resize", read);
    vv?.addEventListener("scroll", read);
    read();
    return () => {
      document.removeEventListener("focusin", read);
      document.removeEventListener("focusout", later);
      vv?.removeEventListener("resize", read);
      vv?.removeEventListener("scroll", read);
    };
  }, []);
  return state;
}

/** CSS `bottom` for a phone toolbar: above the keyboard while typing, above the tab bar otherwise. */
export const toolbarBottom = ({ typing, inset }: { typing: boolean; inset: number }) =>
  typing
    ? `max(${inset}px, env(safe-area-inset-bottom))`
    : "var(--ios-nav, calc(4rem + env(safe-area-inset-bottom)))";
