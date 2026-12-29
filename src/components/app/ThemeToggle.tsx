import { Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";
import { resolveTheme } from "@/lib/prefs-runtime";

/** One tap between dark and light, always visible in the header. */
export function ThemeToggle() {
  const theme = resolveTheme(useSettings().theme);
  const update = useUpdateSettings();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <Button
      variant="ghost"
      size="icon"
      className="ml-auto h-9 w-9 rounded-full"
      aria-label={`Switch to ${next} mode`}
      title={`Switch to ${next} mode`}
      onClick={() => update.mutate({ theme: next })}
    >
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </Button>
  );
}
