import { afterEach, describe, expect, it, vi } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import {
  IOS_APP_BOOT_SCRIPT, IOS_APP_CLASS, IOS_STARTUP_IMAGES, isFileLink, isIosApp, mimeForName, pullToRefreshAllowed, shareFile,
} from "@/lib/ios-app";
import { stableJson, versionOfOwnSave } from "@/lib/own-save";

const root = document.documentElement;
function boot(userAgent: string, standalone: boolean) {
  vi.stubGlobal("navigator", { userAgent, platform: "iPhone", maxTouchPoints: 5, standalone });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  new Function(IOS_APP_BOOT_SCRIPT)();
}

afterEach(() => {
  vi.unstubAllGlobals();
  root.className = "";
  document.getElementById("ios-app-theme-color")?.remove();
});

describe("iPhone Home Screen app", () => {
  it("turns on only when opened from the Home Screen", () => {
    boot("iPhone", false);
    expect(isIosApp()).toBe(false);
    boot("Android", true);
    expect(isIosApp()).toBe(false);
    boot("iPhone", true);
    expect(root.classList.contains(IOS_APP_CLASS)).toBe(true);
    expect(document.getElementById("ios-app-theme-color")?.getAttribute("content")).toBe("#100e0d");
  });

  it("has every opening image and icon on disk", () => {
    for (const { href } of IOS_STARTUP_IMAGES) expect(existsSync(`public${href}`), href).toBe(true);
    const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as { icons: { src: string }[] };
    for (const { src } of manifest.icons) expect(existsSync(`public${src}`), src).toBe(true);
  });

  it("never stores API answers or pages on the phone", () => {
    const sw = readFileSync("public/sw.js", "utf8");
    expect(sw).toContain('if (url.pathname.startsWith("/api/")) return;');
    expect(sw).toContain('includes("text/html")');
  });

  it("shares saved files but leaves ordinary links alone", () => {
    const link = (href: string, download?: string) => {
      const a = document.createElement("a");
      a.setAttribute("href", href);
      if (download) a.download = download;
      return a;
    };
    expect(isFileLink(link("blob:x", "note.pdf"))).toBe(true);
    expect(isFileLink(link("data:image/png;base64,x"))).toBe(true);
    expect(isFileLink(link("/notes/1"))).toBe(false);
    expect(isFileLink(link("https://example.com"))).toBe(false);
    expect(mimeForName("a.b.PDF")).toBe("application/pdf");
  });

  it("asks for a fresh tap when iOS refuses a late share", async () => {
    const refuse = (name: string) => () => Promise.reject(Object.assign(new Error(), { name }));
    const file = new File(["x"], "a.pdf");
    vi.stubGlobal("navigator", { share: refuse("NotAllowedError") });
    expect(await shareFile(file)).toBe("needs-tap");
    vi.stubGlobal("navigator", { share: refuse("AbortError") });
    expect(await shareFile(file)).toBe("done");
  });

  it("keeps pull-to-refresh out of editors, maps and the vault", () => {
    for (const p of ["/tasks", "/notes", "/habits", "/projects", "/projects/1"]) expect(pullToRefreshAllowed(p), p).toBe(true);
    for (const p of ["/vault", "/notes/1", "/mind-maps/1", "/projects/1/2", "/calendar"]) expect(pullToRefreshAllowed(p), p).toBe(false);
  });
});

describe("a save whose answer got lost", () => {
  const sent = { title: "A", blocks: [{ id: "1", type: "p", text: "hi" }] };
  const server = (text: string) =>
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ version: 7, title: "A", content: { blocks: [{ text, type: "p", id: "1" }] } }))));
  const pick = (p: { version: number; title: string; content: { blocks: object[] } }) => ({ title: p.title, blocks: p.content.blocks });

  it("is recognised as our own, whatever the key order", async () => {
    server("hi");
    expect(await versionOfOwnSave("/api/pages/1", sent, pick)).toBe(7);
    expect(stableJson({ b: 1, a: 2 })).toBe(stableJson({ a: 2, b: 1 }));
  });

  it("stays a conflict when another device changed the page", async () => {
    server("changed elsewhere");
    expect(await versionOfOwnSave("/api/pages/1", sent, pick)).toBeNull();
    expect(await versionOfOwnSave("/api/pages/1", null, pick)).toBeNull();
  });
});
