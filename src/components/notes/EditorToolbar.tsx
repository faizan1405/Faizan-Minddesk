import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Heading,
  Image as ImageIcon,
  IndentDecrease,
  IndentIncrease,
  List,
  ListChecks,
  ListOrdered,
  Minus,
  Redo2,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { toolbarBottom, useKeyboard } from "@/hooks/use-keyboard";
import type { BlockType } from "@/lib/page-content";
import { cn } from "@/lib/utils";

export type ToolbarProps = {
  activeType: BlockType | undefined;
  hasActive: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onType: (t: BlockType) => void;
  onIndent: (delta: 1 | -1) => void;
  onMove: (dir: "up" | "down") => void;
  onDelete: () => void;
  onBold: () => void;
  onImage: () => void;
  onDivider: () => void;
};

/**
 * One-tap formatting. Computers: sticks to the top of the note.
 * Phones: sits just above the keyboard so it is always within reach of the thumb.
 */
export function EditorToolbar(p: ToolbarProps) {
  const isMobile = useIsMobile();
  const keyboard = useKeyboard();
  const bar = (
    <div
      role="toolbar"
      aria-label="Formatting"
      className={cn(
        "flex items-center gap-0.5",
        isMobile
          ? "fixed inset-x-0 z-40 overflow-x-auto border-t bg-background/97 px-1.5 py-1 backdrop-blur"
          : "sticky top-14 z-10 -mx-1 mb-5 flex-wrap rounded-2xl border border-border/80 bg-background/95 p-1.5 backdrop-blur-md",
      )}
      style={isMobile ? { bottom: toolbarBottom(keyboard) } : undefined}
    >
      <Btn
        icon={ListChecks}
        text="Checklist"
        label="Checklist"
        on={p.activeType === "check"}
        onClick={() => p.onType("check")}
      />
      <Btn
        icon={ListOrdered}
        text="Numbers"
        label="Numbered list"
        on={p.activeType === "number"}
        onClick={() => p.onType("number")}
      />
      <Btn
        icon={List}
        text="Bullets"
        label="Bulleted list"
        on={p.activeType === "bullet"}
        onClick={() => p.onType("bullet")}
      />
      <Btn
        icon={Heading}
        text="Heading"
        iconOnlyOnDesktop
        label="Heading"
        on={p.activeType === "h2"}
        onClick={() => p.onType("h2")}
      />
      <Sep />
      {/* Undo comes early so it stays on screen on a narrow phone. */}
      <Btn icon={Undo2} label="Undo" disabled={!p.canUndo} onClick={p.onUndo} />
      <Btn
        icon={IndentDecrease}
        label="Outdent"
        disabled={!p.hasActive}
        onClick={() => p.onIndent(-1)}
      />
      <Btn
        icon={IndentIncrease}
        label="Indent"
        disabled={!p.hasActive}
        onClick={() => p.onIndent(1)}
      />
      <Btn
        icon={ArrowUp}
        label="Move line up"
        disabled={!p.hasActive}
        onClick={() => p.onMove("up")}
      />
      <Btn
        icon={ArrowDown}
        label="Move line down"
        disabled={!p.hasActive}
        onClick={() => p.onMove("down")}
      />
      <Btn icon={Trash2} label="Delete line" disabled={!p.hasActive} onClick={p.onDelete} />
      <Btn icon={Redo2} label="Redo" disabled={!p.canRedo} onClick={p.onRedo} />
      <Sep />
      <Btn icon={Bold} label="Bold" onClick={p.onBold} />
      <Btn icon={ImageIcon} label="Add Image" onClick={p.onImage} />
      <Btn icon={Minus} label="Insert Divider" onClick={p.onDivider} />
    </div>
  );
  return isMobile ? createPortal(bar, document.body) : bar;
}

const Sep = () => <span className="mx-0.5 h-5 w-px shrink-0 bg-border/70" aria-hidden />;

function Btn({
  icon: Icon,
  label,
  text,
  iconOnlyOnDesktop,
  on,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  text?: string;
  iconOnlyOnDesktop?: boolean;
  on?: boolean;
  disabled?: boolean | undefined;
  onClick: () => void;
}): ReactNode {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={on}
      disabled={disabled}
      // Keeps the cursor (and the phone keyboard) on the line being edited.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-muted-foreground transition-colors md:h-9 md:min-w-8 md:flex-row md:gap-1.5",
        "hover:bg-accent hover:text-foreground active:scale-95 disabled:pointer-events-none disabled:opacity-35",
        on && "bg-primary/15 text-primary hover:text-primary",
      )}
    >
      <Icon className="h-4 w-4" />
      {text && (
        <span
          className={cn(
            "text-[10px] font-medium leading-none md:text-xs",
            iconOnlyOnDesktop && "md:hidden",
          )}
        >
          {text}
        </span>
      )}
    </button>
  );
}
