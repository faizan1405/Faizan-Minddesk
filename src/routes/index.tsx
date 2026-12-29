import { createFileRoute, Navigate } from "@tanstack/react-router";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useSettingsQuery } from "@/hooks/use-settings";
import type { Settings } from "@/lib/settings-shared";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "MindDesk" },
      { name: "description", content: "Habits, notes and mind maps in MindDesk." },
      { property: "og:title", content: "MindDesk" },
      { property: "og:description", content: "Habits, notes and mind maps in MindDesk." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: StartPage,
});

const TARGET = {
  habits: "/habits", notes: "/notes", "mind-maps": "/mind-maps",
} as const satisfies Record<Settings["start_page"], string>;

/** Opening the app at "/" goes to the start page chosen in Settings; direct links are never redirected. */
function StartPage() {
  const { user, loading } = useAuth();
  const settings = useSettingsQuery(!!user);
  if (loading || (user && settings.isPending)) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  return <Navigate to={TARGET[settings.data?.start_page ?? "habits"]} replace />;
}
