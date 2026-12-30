// Which profile is open on this device.
import { useSyncExternalStore } from "react";
import type { Profile } from "@/lib/profiles";

const KEY = "minddesk.profile";
const listeners = new Set<() => void>();
// Used when the browser refuses storage (private mode).
let fallback: Profile = 1;

export function getActiveProfile(): Profile {
  try {
    const value = window.localStorage.getItem(KEY);
    if (value) return value === "2" ? 2 : 1;
  } catch {
    // storage blocked
  }
  return fallback;
}

export function setActiveProfile(profile: Profile) {
  fallback = profile;
  try {
    window.localStorage.setItem(KEY, String(profile));
  } catch {
    // storage blocked: remembered until the page is closed
  }
  listeners.forEach((l) => l());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useProfile = () => useSyncExternalStore(subscribe, getActiveProfile, () => 1 as Profile);

export const inProfile = (profile: Profile) => (item: { profile?: Profile | undefined }) =>
  (item.profile ?? 1) === profile;
