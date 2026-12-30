import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FileText, FolderUp } from "lucide-react";
import { ancestors, pageTitle, usePageActions, type PageMeta } from "@/lib/pages";

/** Organise notes: put one inside another, or bring it back to the top level. */
export function MoveNoteDialog({
  page,
  pages,
  open,
  onOpenChange,
}: {
  page: PageMeta;
  pages: PageMeta[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { movePage } = usePageActions();
  // A note can't go inside itself or one of its own subpages.
  const targets = pages.filter(
    (p) =>
      p.id !== page.id &&
      p.id !== page.parent_id &&
      (p.profile ?? 1) === (page.profile ?? 1) &&
      !ancestors(pages, p.id).some((a) => a.id === page.id),
  );
  const move = (parentId: string | null) => {
    movePage.mutate({ id: page.id, parentId });
    onOpenChange(false);
  };
  const row =
    "flex min-h-11 w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm hover:bg-accent";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Move “{pageTitle(page)}”</DialogTitle>
          <DialogDescription>Choose the note it should sit inside.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[50vh] overflow-y-auto">
          {page.parent_id && (
            <button type="button" className={row} onClick={() => move(null)}>
              <FolderUp className="h-4 w-4 shrink-0 text-primary" /> Top level
            </button>
          )}
          {targets.map((p) => {
            const trail = ancestors(pages, p.id).map(pageTitle).join(" › ");
            return (
              <button type="button" key={p.id} className={row} onClick={() => move(p.id)}>
                <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate">{pageTitle(p)}</span>
                  {trail && (
                    <span className="block truncate text-xs text-muted-foreground">{trail}</span>
                  )}
                </span>
              </button>
            );
          })}
          {!page.parent_id && targets.length === 0 && (
            <p className="px-3 py-4 text-sm text-muted-foreground">Create another note first.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
