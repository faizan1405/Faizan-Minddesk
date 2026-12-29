/**
 * iPhone / iPad Home Screen app ("Add to Home Screen") support.
 * Everything here is inactive in ordinary browser tabs.
 */
export const IOS_APP_CLASS = "ios-app";
const THEME_META_ID = "ios-app-theme-color";
// sRGB values of --background, so the iPhone status bar blends into the app.
export const IOS_THEME_COLORS = { dark: "#100e0d", light: "#fbfaf8" } as const;

/** Runs in <head> before first paint, after the cached theme has been applied. */
export const IOS_APP_BOOT_SCRIPT = `(function(){try{
var n=navigator,d=document.documentElement;
var ios=/iPhone|iPad|iPod/.test(n.userAgent)||(n.platform==="MacIntel"&&n.maxTouchPoints>1);
if(!ios||!(n.standalone===true||matchMedia("(display-mode: standalone)").matches))return;
d.classList.add("${IOS_APP_CLASS}");
var m=document.createElement("meta");m.id="${THEME_META_ID}";m.name="theme-color";
m.content=d.classList.contains("light")?"${IOS_THEME_COLORS.light}":"${IOS_THEME_COLORS.dark}";
document.head.appendChild(m);
}catch(e){}})();`;

export function isIosApp(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains(IOS_APP_CLASS);
}

export function setIosThemeColor(theme: "dark" | "light"): void {
  document.getElementById(THEME_META_ID)?.setAttribute("content", IOS_THEME_COLORS[theme]);
}

const STARTUP_SCREENS = [
  [320, 568, 2], [375, 667, 2], [414, 736, 3], [375, 812, 3], [414, 896, 2], [414, 896, 3], [390, 844, 3],
  [393, 852, 3], [402, 874, 3], [420, 912, 3], [428, 926, 3], [430, 932, 3], [440, 956, 3],
] as const;

/** Opening screens. MindDesk is dark-first, so there is one dark image per iPhone size. */
export const IOS_STARTUP_IMAGES = STARTUP_SCREENS.map(([w, h, ratio]) => ({
  rel: "apple-touch-startup-image",
  href: `/ios/splash/${w}x${h}-${ratio}.png`,
  media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${ratio}) and (orientation: portrait)`,
}));

/** Publishes the visible area as CSS variables: the iPhone keyboard covers the page instead of resizing it. */
export function trackKeyboard(): () => void {
  const vv = window.visualViewport;
  if (!vv) return () => {};
  const root = document.documentElement;
  let wasOpen = false;
  const update = () => {
    if (vv.scale > 1.05) return;
    const open = window.innerHeight - vv.height > 120;
    root.style.setProperty("--ios-vt", `${open ? Math.max(0, Math.round(vv.offsetTop)) : 0}px`);
    root.style.setProperty("--ios-vh", `${Math.round(vv.height)}px`);
    root.style.setProperty("--ios-kb", `${open ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0}px`);
    root.classList.toggle("ios-keyboard", open);
    if (open && !wasOpen) {
      const field = document.activeElement;
      if (field instanceof HTMLElement && field.closest('[role="dialog"]')) {
        requestAnimationFrame(() => field.scrollIntoView({ block: "center" }));
      }
    }
    wasOpen = open;
  };
  update();
  vv.addEventListener("resize", update);
  vv.addEventListener("scroll", update);
  return () => {
    vv.removeEventListener("resize", update);
    vv.removeEventListener("scroll", update);
    root.classList.remove("ios-keyboard");
    for (const name of ["--ios-vt", "--ios-vh", "--ios-kb"]) root.style.removeProperty(name);
  };
}

/** Links that save a file. A Home Screen app has no tab bar, so an opened file can trap the user. */
export function isFileLink(anchor: HTMLAnchorElement): boolean {
  const raw = anchor.getAttribute("href") ?? "";
  return /^(blob|data):/.test(raw) || (raw !== "" && anchor.hasAttribute("download"));
}

const MIME_BY_EXTENSION: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp",
  svg: "image/svg+xml", json: "application/json", txt: "text/plain", csv: "text/csv",
};
export const mimeForName = (name: string) =>
  MIME_BY_EXTENSION[name.split(".").pop()?.toLowerCase() ?? ""] ?? "application/octet-stream";

export async function fetchLinkedFile(anchor: HTMLAnchorElement): Promise<File> {
  const name = anchor.download || "minddesk-file";
  const response = await fetch(anchor.href, { credentials: "same-origin" });
  if (!response.ok) throw new Error("The file could not be loaded. Please try again.");
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type || mimeForName(name) });
}

export function canShareFile(file: File): boolean {
  try {
    return typeof navigator.share === "function" && navigator.canShare?.({ files: [file] }) === true;
  } catch {
    return false;
  }
}

/** "needs-tap": iOS wants a fresh tap, because preparing the file took too long. */
export async function shareFile(file: File): Promise<"done" | "needs-tap"> {
  try {
    await navigator.share({ files: [file] });
    return "done";
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    if (name === "AbortError") return "done";
    if (name === "NotAllowedError") return "needs-tap";
    throw error;
  }
}

const ENTRY_ASSET = /\/assets\/index-[\w-]+\.js/;

/** True when the server already runs a newer build than this open app. */
export async function hasNewVersion(): Promise<boolean> {
  const running = ENTRY_ASSET.exec(document.documentElement.innerHTML)?.[0];
  if (!running) return false;
  const response = await fetch("/auth", { cache: "no-store" });
  if (!response.ok) return false;
  const latest = ENTRY_ASSET.exec(await response.text())?.[0];
  return Boolean(latest && latest !== running);
}

/** Pages where a pull-down belongs to the page itself: open editors, maps and the encrypted vault. */
export function pullToRefreshAllowed(path: string): boolean {
  return !/^\/(vault|auth|calendar|notes\/.+|mind-maps\/.+|projects\/[^/]+\/.+)/.test(path);
}
