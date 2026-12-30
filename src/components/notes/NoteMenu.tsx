// Everything that can be done with one note, behind a single "⋯" button.
import { useState, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftRight, FileDown, FolderInput, MoreHorizontal, Network, Palette, Pencil, Pin, PinOff, Plus, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { TextPromptDialog } from "@/components/app/TextPromptDialog";
import { api } from "@/lib/api-client";
import type { MindMapMeta } from "@/lib/mindmaps";
import { pageContentToMindMap } from "@/lib/mindmap-bridge";
import type { Block } from "@/lib/page-content";
import { exportNoteToPdf } from "@/lib/pdf-export-notes";
import { descendantCount, pageTitle, usePageActions, type PageFull, type PageMeta } from "@/lib/pages";
import { setActiveProfile } from "@/lib/profile";
import { cn } from "@/lib/utils";
import { MoveNoteDialog } from "./MoveNoteDialog";

type Doc = { title: string; blocks: Block[] };

export function NoteMenu({
  page,
  pages,
  isOpen = false,
  getDoc,
  onDeleted,
  onMovedProfile,
  onColour,
  className,
}: {
  page: PageMeta;
  pages: PageMeta[];
  /** The note is open in the editor, which has its own title box. */
  isOpen?: boolean;
  /** The editor's own copy of the note, newer than the server's. */
  getDoc?: () => Promise<Doc>;
  onDeleted?: () => void;
  onMovedProfile?: () => void;
  onColour?: () => void;
  className?: string;
}) {
  const navigate = useNavigate();
  const { togglePinPage, deletePage, renamePage, createPage, moveToProfile } = usePageActions();
  const [dialog, setDialog] = useState<"rename" | "move" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const profile = page.profile ?? 1;
  const other = profile === 1 ? 2 : 1;
  const inside = descendantCount(pages, page.id);

  const load = async (): Promise<Doc> => {
    if (getDoc) return getDoc();
    const full = await api<PageFull>(`/api/pages/${page.id}`);
    return { title: full.title, blocks: full.content.blocks };
  };

  const run = async (doing: string, failed: string, work: (toastId: string | number) => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    const toastId = toast.loading(doing);
    try {
      await work(toastId);
    } catch (err) {
      toast.error(`${failed}: ${err instanceof Error ? err.message : "please try again"}`, { id: toastId });
    } finally {
      setBusy(false);
    }
  };

  const exportPdf = () =>
    run("Exporting note to PDF...", "Export failed", async (id) => {
      await exportNoteToPdf(await load());
      toast.success("Note PDF downloaded successfully", { id });
    });

  const visualize = () =>
    run("Converting note to Mind Map...", "Visualization failed", async (id) => {
      const doc = await load();
      const map = await api<MindMapMeta>("/api/mind-maps", {
        method: "POST",
        body: {
          title: doc.title.trim() || "Untitled Note",
          data: pageContentToMindMap(doc.title, { blocks: doc.blocks }).doc,
          profile,
        },
      });
      toast.success("Note visualized as Mind Map", { id });
      setActiveProfile(profile);
      void navigate({ to: "/mind-maps/$mapId", params: { mapId: map.id } });
    });

  const item = (label: string, icon: ReactNode, onSelect: () => void, destructive = false) => (
    <DropdownMenuItem
      onSelect={onSelect}
      className={cn("gap-2", destructive && "text-destructive focus:text-destructive")}
    >
      {icon}
      <span>{label}</span>
    </DropdownMenuItem>
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={isOpen ? "Note actions" : `Actions for ${pageTitle(page)}`}
            className={cn(
              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground",
              className,
            )}
          >
            <MoreHorizontal className="h-4 w-4" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-52">
          {item(page.is_pinned ? "Unpin note" : "Pin note",
            page.is_pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />,
            () => togglePinPage.mutate({ id: page.id, pinned: !page.is_pinned }))}
          {item("Add sub-note", <Plus className="h-4 w-4" />, () =>
            createPage.mutate(
              { parent_id: page.id, project_id: null },
              { onSuccess: (p) => void navigate({ to: "/notes/$pageId", params: { pageId: p.id } }) },
            ))}
          {onColour && item("Colour…", <Palette className="h-4 w-4" />, onColour)}
          {!isOpen && item("Rename", <Pencil className="h-4 w-4" />, () => setDialog("rename"))}
          {item("Move inside…", <FolderInput className="h-4 w-4" />, () => setDialog("move"))}
          {item(`Move to Profile ${other}`, <ArrowLeftRight className="h-4 w-4" />, () =>
            moveToProfile.mutate({ id: page.id, profile: other }, { onSuccess: () => onMovedProfile?.() }))}
          <DropdownMenuSeparator />
          {item("Visualize as Mind Map", <Network className="h-4 w-4" />, () => void visualize())}
          {item("Export as PDF", <FileDown className="h-4 w-4" />, () => void exportPdf())}
          <DropdownMenuSeparator />
          {item("Delete note", <Trash2 className="h-4 w-4" />, () => setDialog("delete"), true)}
        </DropdownMenuContent>
      </DropdownMenu>
      {dialog === "move" && (
        <MoveNoteDialog page={page} pages={pages} open onOpenChange={(open) => !open && setDialog(null)} />
      )}
      {dialog === "rename" && (
        <TextPromptDialog open onOpenChange={(open) => !open && setDialog(null)} title="Rename note"
          initial={page.title} placeholder="Untitled"
          onSubmit={(v) => renamePage.mutateAsync({ id: page.id, title: v })} />
      )}
      {dialog === "delete" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setDialog(null)}
          title={`Delete "${pageTitle(page)}"?`}
          description={
            inside > 0
              ? `This note and its ${inside} sub-note${inside === 1 ? "" : "s"} will be moved to the Recycle Bin. You can restore them within 30 days.`
              : "This note will be moved to the Recycle Bin. You can restore it within 30 days."
          }
          confirmLabel="Move to Recycle Bin"
          onConfirm={() => deletePage.mutate(page.id, { onSuccess: () => onDeleted?.() })}
          confirmDisabled={deletePage.isPending}
        />
      )}
    </>
  );
}
