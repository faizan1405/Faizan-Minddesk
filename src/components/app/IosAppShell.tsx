import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  canShareFile, fetchLinkedFile, hasNewVersion, isFileLink, isIosApp, mimeForName, pullToRefreshAllowed,
  shareFile, trackKeyboard,
} from "@/lib/ios-app";

const PULL_TRIGGER = 70;
const PULL_MAX = 110;
const VERSION_CHECK_AFTER_MS = 10 * 60 * 1000;
const PASSIVE = { passive: true } as const;
const OPEN_LAYER = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';

function canStartPull(target: EventTarget | null, path: string): boolean {
  if (!pullToRefreshAllowed(path) || window.scrollY > 0 || document.querySelector(OPEN_LAYER)) return false;
  if (!(target instanceof Element) || !target.closest("main")) return false;
  if (target.closest('input, textarea, select, [contenteditable="true"], [role="slider"]')) return false;
  for (let el: Element | null = target; el && el !== document.body; el = el.parentElement) {
    if (el.scrollTop > 0) return false;
  }
  return true;
}

function offerFile(file: File) {
  toast(`${file.name} is ready`, {
    duration: 20_000,
    action: {
      label: "Open or share",
      onClick: () => void shareFile(file).catch(() => toast.error("Couldn't open the share menu.")),
    },
  });
}

/** Behaviour of the iPhone Home Screen app. Renders nothing anywhere else. */
export function IosAppShell() {
  const [active, setActive] = useState(false);
  useEffect(() => setActive(isIosApp()), []);
  return active ? <ActiveIosAppShell /> : null;
}

function ActiveIosAppShell() {
  const router = useRouter();
  const qc = useQueryClient();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  useEffect(() => trackKeyboard(), []);

  useEffect(() => {
    if (import.meta.env.PROD && "serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {});
    }
  }, []);

  // Load the code of the main tabs ahead of time, so switching tabs is instant.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const to of ["/tasks", "/habits", "/notes", "/calendar", "/plan"] as const) {
        void router.preloadRoute({ to }).catch(() => {});
      }
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [router]);

  // Exports open the iPhone share menu (Save to Files, WhatsApp, Mail) instead of a dead-end page.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const anchor = event.target instanceof Element ? event.target.closest("a") : null;
      if (!anchor || !isFileLink(anchor)) return;
      const name = anchor.download || "file.pdf";
      if (!canShareFile(new File(["x"], name, { type: mimeForName(name) }))) return;
      event.preventDefault();
      void (async () => {
        try {
          const file = await fetchLinkedFile(anchor);
          if (!canShareFile(file)) toast.error("iPhone can't share this file type. Please download it on a computer.");
          else if ((await shareFile(file)) === "needs-tap") offerFile(file);
        } catch (error) {
          toast.error(error instanceof Error ? error.message : "Couldn't open the file.");
        }
      })();
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // A Home Screen app can stay open for days and has no reload button.
  useEffect(() => {
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        hiddenAt = Date.now();
        return;
      }
      if (!hiddenAt || Date.now() - hiddenAt < VERSION_CHECK_AFTER_MS) return;
      void hasNewVersion()
        .then((isNew) => {
          if (!isNew) return;
          toast("A new version of MindDesk is ready", {
            id: "ios-new-version",
            duration: Infinity,
            action: { label: "Update", onClick: () => window.location.reload() },
          });
        })
        .catch(() => {});
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  // Pull down to refresh.
  useEffect(() => {
    let startX = 0;
    let startY = 0;
    let tracking = false;
    let distance = 0;
    const reset = () => {
      tracking = false;
      distance = 0;
      setPull(0);
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      tracking = !busy.current && event.touches.length === 1 && canStartPull(event.target, window.location.pathname);
      if (!touch || !tracking) return;
      startX = touch.clientX;
      startY = touch.clientY;
      distance = 0;
    };
    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!tracking || !touch) return;
      const dy = touch.clientY - startY;
      const dx = Math.abs(touch.clientX - startX);
      if (event.touches.length > 1 || window.scrollY > 0 || (distance === 0 && dx > Math.abs(dy))) {
        reset();
        return;
      }
      distance = dy > 8 ? Math.min(PULL_MAX, (dy - 8) * 0.5) : 0;
      setPull(distance);
    };
    const onEnd = () => {
      if (!tracking) return;
      const trigger = distance >= PULL_TRIGGER;
      reset();
      if (!trigger) return;
      busy.current = true;
      setRefreshing(true);
      void Promise.allSettled([
        qc.invalidateQueries({ refetchType: "active" }),
        new Promise((resolve) => window.setTimeout(resolve, 600)),
      ]).then(() => {
        busy.current = false;
        setRefreshing(false);
      });
    };
    document.addEventListener("touchstart", onStart, PASSIVE);
    document.addEventListener("touchmove", onMove, PASSIVE);
    document.addEventListener("touchend", onEnd, PASSIVE);
    document.addEventListener("touchcancel", reset, PASSIVE);
    return () => {
      document.removeEventListener("touchstart", onStart);
      document.removeEventListener("touchmove", onMove);
      document.removeEventListener("touchend", onEnd);
      document.removeEventListener("touchcancel", reset);
    };
  }, [qc]);

  const offset = refreshing ? PULL_TRIGGER : pull;
  return (
    <div
      className="ios-pull-refresh"
      data-refreshing={refreshing || undefined}
      data-ready={pull >= PULL_TRIGGER || undefined}
      role="status"
      aria-label={refreshing ? "Refreshing" : undefined}
      style={{ transform: `translate(-50%, ${offset - 48}px)`, opacity: Math.min(1, offset / 40) }}
    >
      <RefreshCw size={18} aria-hidden style={{ rotate: `${pull * 3}deg` }} />
    </div>
  );
}
