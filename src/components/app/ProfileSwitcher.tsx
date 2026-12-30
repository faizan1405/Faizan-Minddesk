import { useNavigate, useRouterState } from "@tanstack/react-router";
import { setActiveProfile, useProfile } from "@/lib/profile";
import type { Profile } from "@/lib/profiles";
import { cn } from "@/lib/utils";

/** Profile 1 / Profile 2: two separate sets of notes and mind maps. */
export function ProfileSwitcher({ className }: { className?: string }) {
  const profile = useProfile();
  const path = useRouterState({ select: (r) => r.location.pathname });
  const navigate = useNavigate();
  const choose = (next: Profile) => {
    if (next === profile) return;
    // The open note or map belongs to the old profile: go back to its list first.
    if (path.startsWith("/notes/")) void navigate({ to: "/notes" });
    else if (path.startsWith("/mind-maps/")) void navigate({ to: "/mind-maps" });
    setActiveProfile(next);
  };
  return (
    <div role="group" aria-label="Profile" className={cn("flex rounded-lg border bg-muted/40 p-0.5", className)}>
      {([1, 2] as const).map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={p === profile}
          onClick={() => choose(p)}
          className={cn(
            "min-h-8 flex-1 whitespace-nowrap rounded-md px-2.5 text-xs font-medium transition-colors",
            p === profile ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          Profile {p}
        </button>
      ))}
    </div>
  );
}
