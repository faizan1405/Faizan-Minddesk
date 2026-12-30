import { createFileRoute } from "@tanstack/react-router";
import { NotebookPen } from "lucide-react";

export const Route = createFileRoute("/_authenticated/notes/")({
  component: NotesHome,
});

/** Computers only (phones show the list here): nothing is open yet. */
function NotesHome() {
  return (
    <div className="flex h-[60vh] flex-col items-center justify-center gap-2 text-center text-muted-foreground">
      <NotebookPen className="h-6 w-6" aria-hidden />
      <p className="text-sm">Pick a note on the left, or make a new one.</p>
    </div>
  );
}
