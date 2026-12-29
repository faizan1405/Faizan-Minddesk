import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Row of big labelled buttons acting on the selected topic (used by the map and the list). */
export function TopicBar({
  children,
  className,
  label,
}: {
  children: ReactNode;
  className?: string;
  label: string;
}) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={cn(
        "flex items-center justify-around gap-0.5 overflow-x-auto bg-popover/97 p-1 backdrop-blur",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function TopicButton({
  label,
  text,
  onClick,
  disabled,
  tone,
  children,
}: {
  label: string;
  /** Short caption under the icon. */
  text: string;
  onClick: () => void;
  disabled?: boolean | undefined;
  tone?: "primary" | "danger";
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      // Keeps the cursor (and the phone keyboard) in the topic being edited.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "flex h-12 min-w-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 text-[11px] leading-none text-muted-foreground transition-colors",
        "hover:bg-accent hover:text-foreground active:scale-95 disabled:pointer-events-none disabled:opacity-35",
        tone === "primary" && "bg-primary/15 text-primary hover:bg-primary/25 hover:text-primary",
        tone === "danger" && "hover:text-destructive",
      )}
    >
      {children}
      <span className="whitespace-nowrap">{text}</span>
    </button>
  );
}
