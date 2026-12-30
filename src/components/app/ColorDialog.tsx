import { useState } from "react";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cssColor, PALETTE } from "@/lib/item-colors";
import { cn } from "@/lib/utils";

export function ColorDialog({
  name,
  value,
  onPick,
  onClose,
}: {
  name: string;
  /** The colour shown now. */
  value: string;
  onPick: (color: string | null) => void;
  onClose: () => void;
}) {
  const [custom, setCustom] = useState(value.startsWith("#") ? value : "#7c4dcc");
  const choose = (color: string | null) => {
    onPick(color);
    onClose();
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-xs rounded-2xl">
        <DialogHeader>
          <DialogTitle>Colour</DialogTitle>
          <DialogDescription className="truncate">{name}</DialogDescription>
        </DialogHeader>
        <div role="group" aria-label="Colours" className="grid grid-cols-4 justify-items-center gap-3">
          {PALETTE.map((c) => (
            <button
              key={c.key}
              type="button"
              aria-label={c.label}
              aria-pressed={value === c.key}
              onClick={() => choose(c.key)}
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-full border-2 border-transparent text-white",
                value === c.key && "border-foreground",
              )}
              style={{ background: c.css }}
            >
              {value === c.key && <Check className="h-5 w-5" />}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-3 border-t pt-3">
          <input
            type="color"
            value={custom}
            onChange={(e) => setCustom(e.target.value)}
            aria-label="Your own colour"
            className="h-11 w-11 shrink-0 cursor-pointer rounded-full border bg-transparent p-1"
          />
          <Button type="button" variant="outline" className="h-10 flex-1 gap-2 rounded-full" onClick={() => choose(custom)}>
            <span className="h-3.5 w-3.5 rounded-full" style={{ background: cssColor(custom) }} aria-hidden />
            Use my colour
          </Button>
        </div>
        <Button type="button" variant="ghost" className="h-10 rounded-full text-muted-foreground" onClick={() => choose(null)}>
          Automatic
        </Button>
      </DialogContent>
    </Dialog>
  );
}
