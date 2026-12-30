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
  Undo2,
  type LucideIcon,
} from "lucide-react";
import { useIsMobile } from "@/hooks/use-mobile";
import { toolbarBottom, useKeyboard } from "@/hooks/use-keyboard";
import type { LineKind } from "@/lib/note-editor/schema";
import { cn } from "@/lib/utils";

export type ToolbarProps = {
  kind: LineKind | undefined;
  bold: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onKind: (kind: LineKind) => void;
  onIndent: (delta: 1 | -1) => void;
  onMove: (dir: 1 | -1) => void;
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
  const noLine = p.kind === undefined;
  const bar = (
    <div
      role="toolbar"
      aria-label="Formatting"
      className={cn(
        "flex items-center gap-0.5",
        isMobile
          ? "fixed inset-x-0 z-40 overflow-x-auto border-t bg-background/97 px-1.5 py-1 backdrop-blur"
          : "sticky top-14 z-10 -mx-2 mb-4 flex-wrap border-b border-border/60 bg-background/95 px-1 py-1.5 backdrop-blur",
      )}
      style={isMobile ? { bottom: toolbarBottom(keyboard) } : undefined}
    >
      <Btn icon={ListChecks} label="Checklist" text="Checklist" on={p.kind === "check"} onClick={() => p.onKind("check")} />
      <Btn icon={ListOrdered} label="Numbered list" text="Numbers" on={p.kind === "number"} onClick={() => p.onKind("number")} />
      <Btn icon={List} label="Bulleted list" text="Bullets" on={p.kind === "bullet"} onClick={() => p.onKind("bullet")} />
      <Btn icon={Heading} label="Heading" on={p.kind === "h2"} onClick={() => p.onKind("h2")} />
      <Btn icon={Bold} label="Bold" on={p.bold} onClick={p.onBold} />
      <Sep />
      {/* Undo comes early so it stays on screen on a narrow phone. */}
      <Btn icon={Undo2} label="Undo" disabled={!p.canUndo} onClick={p.onUndo} />
      <Btn icon={Redo2} label="Redo" disabled={!p.canRedo} onClick={p.onRedo} />
      <Sep />
      <Btn icon={IndentDecrease} label="Outdent" disabled={noLine} onClick={() => p.onIndent(-1)} />
      <Btn icon={IndentIncrease} label="Indent" disabled={noLine} onClick={() => p.onIndent(1)} />
      <Btn icon={ArrowUp} label="Move line up" onClick={() => p.onMove(-1)} />
      <Btn icon={ArrowDown} label="Move line down" onClick={() => p.onMove(1)} />
      <Sep />
      <Btn icon={ImageIcon} label="Add Image" onClick={p.onImage} />
      <Btn icon={Minus} label="Insert Divider" onClick={p.onDivider} />
    </div>
  );
  return isMobile ? createPortal(bar, document.body) : bar;
}

const Sep = () => <span className="mx-1 h-5 w-px shrink-0 bg-border/70" aria-hidden />;

function Btn({
  icon: Icon,
  label,
  text,
  on,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  text?: string;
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
        "flex h-11 min-w-11 shrink-0 flex-col items-center justify-center gap-0.5 rounded-lg px-1.5 text-muted-foreground transition-colors md:h-8 md:min-w-8 md:flex-row",
        "hover:bg-accent hover:text-foreground active:scale-95 disabled:pointer-events-none disabled:opacity-35",
        on && "bg-primary/15 text-primary hover:text-primary",
      )}
    >
      <Icon className="h-4 w-4" />
      {text && <span className="text-[10px] font-medium leading-none md:hidden">{text}</span>}
    </button>
  );
}
