// Browser-side appearance: applies the signed-in user's theme and accent to <html>.
// The authoritative copy lives on the server (user_settings).
import type { Settings } from "@/lib/settings-shared";
import { setIosThemeColor } from "@/lib/ios-app";

/** Cached appearance — only to avoid a wrong-theme flash before the server answers. */
export const APPEARANCE_CACHE_KEY = "md_appearance";

export function resolveTheme(theme: Settings["theme"]): "dark" | "light" {
  if (theme !== "system") return theme;
  return typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function applyAppearance(a: Settings) {
  const el = document.documentElement;
  const t = resolveTheme(a.theme);
  el.classList.toggle("dark", t === "dark");
  el.classList.toggle("light", t === "light");
  el.style.colorScheme = t;
  setIosThemeColor(t);
  el.dataset["accent"] = a.accent;
  try {
    localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify({ theme: a.theme, accent: a.accent }));
  } catch { /* storage unavailable */ }
}

/** Inline script for <head>: applies the cached appearance before first paint. */
export const APPEARANCE_BOOT_SCRIPT = `(function(){try{var a=JSON.parse(localStorage.getItem(${JSON.stringify(APPEARANCE_CACHE_KEY)})||"null");if(!a)return;var e=document.documentElement;var t=a.theme==="system"?(matchMedia("(prefers-color-scheme: light)").matches?"light":"dark"):a.theme;e.classList.toggle("dark",t==="dark");e.classList.toggle("light",t==="light");e.style.colorScheme=t;e.dataset.accent=a.accent;}catch(x){}})();`;
