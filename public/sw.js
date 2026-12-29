/*
 * MindDesk: service worker for the iPhone Home Screen app.
 * Registered only by src/components/app/IosAppShell.tsx, never in ordinary browser tabs.
 *
 * It stores app code, fonts and the offline page. It must never store /api/ responses or page
 * HTML: tasks, notes and vault data stay on the server, and every launch gets the newest version.
 */
const VERSION = "v1";
const SHELL = `md-shell-${VERSION}`;
const ASSETS = "md-assets";
const MAX_ASSETS = 220;
const OFFLINE_URL = "/offline.html";
const SHELL_FILES = [OFFLINE_URL, "/ios/icon-192.png", "/logo.png", "/logo-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith("md-") && key !== SHELL && key !== ASSETS) await caches.delete(key);
      }
      await self.registration.navigationPreload?.enable();
      await self.clients.claim();
    })(),
  );
});

// A missing file can be answered with an HTML page, which must not be stored as code.
const storable = (response) =>
  response.ok && !(response.headers.get("content-type") || "").includes("text/html");

async function store(cache, request, response) {
  await cache.put(request, response).catch(() => {});
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ASSETS)).map((k) => cache.delete(k)));
}

/** For files whose name changes with their content. */
async function cacheFirst(event) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(event.request);
  if (hit) return hit;
  const response = await fetch(event.request);
  if (storable(response)) event.waitUntil(store(cache, event.request, response.clone()));
  return response;
}

/** Answers at once from the phone and refreshes the copy in the background. */
async function staleWhileRevalidate(event) {
  const cache = await caches.open(ASSETS);
  const hit = await cache.match(event.request);
  // Loaded with CORS, because an opaque response hides whether it is an error.
  const fresh = fetch(event.request.url, { mode: "cors", credentials: "omit" }).then(async (r) => {
    if (storable(r)) await store(cache, event.request, r.clone());
    return r;
  });
  if (!hit) return fresh.catch(() => fetch(event.request));
  event.waitUntil(fresh.catch(() => {}));
  return hit;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  if (url.origin === self.location.origin) {
    if (url.pathname.startsWith("/api/")) return;
    if (request.mode === "navigate") {
      event.respondWith(
        (async () => {
          try {
            return (await event.preloadResponse) || (await fetch(request));
          } catch {
            return (await caches.match(OFFLINE_URL)) || Response.error();
          }
        })(),
      );
    } else if (url.pathname.startsWith("/assets/")) {
      event.respondWith(cacheFirst(event));
    } else if (SHELL_FILES.includes(url.pathname)) {
      event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
    }
    return;
  }

  if (url.hostname === "fonts.gstatic.com") event.respondWith(cacheFirst(event));
  else if (url.hostname === "fonts.googleapis.com") event.respondWith(staleWhileRevalidate(event));
});
