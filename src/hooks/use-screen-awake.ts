import { useEffect } from "react";
import { isIosApp } from "@/lib/ios-app";

/** Keeps the iPhone screen on while `on` is true (Home Screen app, iOS 18.4+). Does nothing elsewhere. */
export function useScreenAwake(on: boolean) {
  useEffect(() => {
    if (!on || !isIosApp() || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let ended = false;
    const request = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const next = await navigator.wakeLock.request("screen");
        if (ended) void next.release();
        else lock = next;
      } catch { /* refused, e.g. in Low Power Mode */ }
    };
    void request();
    document.addEventListener("visibilitychange", request); // iOS drops the lock in the background
    return () => {
      ended = true;
      document.removeEventListener("visibilitychange", request);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
