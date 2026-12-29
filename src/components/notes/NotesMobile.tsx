import { useMemo, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ArrowLeft, FileDown, FileText, FolderInput, Layers, ListChecks, MoreHorizontal, Pencil, Pin, PinOff, Plus, Search, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TextPromptDialog } from "@/components/app/TextPromptDialog";
import { ConfirmDialog } from "@/components/app/ConfirmDialog";
import { ancestors, descendantCount, pageTitle, usePageActions, type PageFull, type PageMeta } from "@/lib/pages";
import { api } from "@/lib/api-client";
import { exportNoteToPdf } from "@/lib/pdf-export-notes";
import { MoveNoteDialog } from "./MoveNoteDialog";
import { cn } from "@/lib/utils";

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
};

/** The part of the note worth showing: around the search match, else its beginning. */
function snippet(text: string, query: string) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  return at > 30 ? `…${text.slice(at - 30, at + 130)}` : text.slice(0, 160);
}

function NoteCard({ page, pages, context, query = "" }: { page: PageMeta; pages: PageMeta[]; context?: string | undefined; query?: string }) {
  const [moving, setMoving] = useState(false);
  const total = page.check_total ?? 0;
  const done = page.check_done ?? 0;
  const kids = pages.filter((p) => p.parent_id === page.id).length;
  const date = fmtDate(page.updated_at);
  const { togglePinPage, deletePage, renamePage } = usePageActions();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const desc = descendantCount(pages, page.id);

  return (
    <>
      <div className="group relative flex min-h-[60px] items-center gap-3 rounded-xl border bg-card px-3.5 py-3 outline-none transition-[transform,background-color] duration-150 hover:bg-accent/50 focus-within:ring-2 focus-within:ring-ring motion-reduce:transition-none">
        <Link
          to="/notes/$pageId"
          params={{ pageId: page.id }}
          className="flex min-w-0 flex-1 items-center gap-3 outline-none"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <FileText className="h-4 w-4" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            {context && <span className="block truncate text-[11px] text-muted-foreground">{context}</span>}
            <span className="flex items-center gap-1.5 min-w-0">
              <span className={cn("block truncate text-[15px] font-medium", !page.title.trim() && "text-muted-foreground")}>
                {pageTitle(page)}
              </span>
              {page.is_pinned && (
                <Pin className="h-3.5 w-3.5 shrink-0 rotate-45 fill-primary/20 text-primary" aria-label="Pinned" />
              )}
            </span>
            {page.preview && (
              <span className="mt-0.5 line-clamp-2 break-words text-xs text-muted-foreground">{snippet(page.preview, query)}</span>
            )}
            <span className="mt-1 flex items-center gap-2.5 text-xs text-muted-foreground">
              {total > 0 && (
                <span className="flex items-center gap-1 font-medium tabular-nums text-primary">
                  <ListChecks className="h-3 w-3" aria-hidden />{done}/{total}
                </span>
              )}
              {date && <span>Edited {date}</span>}
              {kids > 0 && (
                <span className="flex items-center gap-1"><Layers className="h-3 w-3" aria-hidden />{kids} subpage{kids === 1 ? "" : "s"}</span>
              )}
            </span>
          </span>
        </Link>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Note options"
              onClick={(e) => e.stopPropagation()}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground active:scale-95"
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={() => togglePinPage.mutate({ id: page.id, pinned: !page.is_pinned })}>
              {page.is_pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
              <span>{page.is_pinned ? "Unpin note" : "Pin note"}</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setRenaming(true)}>
              <Pencil className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>Rename</span>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setMoving(true)}>
              <FolderInput className="mr-2 h-4 w-4 text-muted-foreground" />
              <span>Move to…</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(true)}>
              <Trash2 className="mr-2 h-4 w-4" />
              <span>Delete note</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <MoveNoteDialog page={page} pages={pages} open={moving} onOpenChange={setMoving} />
      <TextPromptDialog open={renaming} onOpenChange={setRenaming} title="Rename note" initial={page.title}
        placeholder="Untitled" onSubmit={(v) => renamePage.mutateAsync({ id: page.id, title: v })} />
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete "${pageTitle(page)}"?`}
        description={desc ? `This note and its ${desc} subpage${desc === 1 ? "" : "s"} will be moved to the Recycle Bin. You can restore them within 30 days.` : "This note will be moved to the Recycle Bin. You can restore it within 30 days."}
        confirmLabel="Move to Recycle Bin"
        onConfirm={() => deletePage.mutate(page.id)} />
    </>
  );
}

const byEdited = (a: PageMeta, b: PageMeta) => b.updated_at.localeCompare(a.updated_at);

/** The Notes home on phones and computers: search, pinned notes, then the latest ones. */
export function NotesList({
  pages,
  onCreate,
  pending,
}: {
  pages: PageMeta[];
  onCreate: (kind: "note" | "checklist") => void;
  pending: boolean;
}) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase();
  const { pinned, others, top } = useMemo(() => {
    const top = pages.filter((p) => p.parent_id === null).sort(byEdited);
    return { top, pinned: pages.filter((p) => p.is_pinned).sort(byEdited), others: top.filter((p) => !p.is_pinned) };
  }, [pages]);
  const results = useMemo(
    () =>
      term
        ? pages.filter((p) => `${pageTitle(p)} ${p.preview ?? ""}`.toLowerCase().includes(term)).sort(byEdited)
        : [],
    [pages, term],
  );
  const section = (title: string | null, list: PageMeta[]) =>
    list.length > 0 && (
      <section className="mt-4">
        {title && <h2 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>}
        <ul className="space-y-2">
          {list.map((p) => (
            <li key={p.id}>
              <NoteCard page={p} pages={pages} query={term}
                context={ancestors(pages, p.id).map(pageTitle).join(" › ") || undefined} />
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-28 pt-5 animate-in fade-in duration-200 motion-reduce:animate-none md:px-6">
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">My Notes</h1>
      <div className="grid grid-cols-2 gap-2 sm:flex">
        <Button className="h-11 gap-1.5 rounded-xl px-5" disabled={pending} onClick={() => onCreate("note")}>
          <Plus className="h-4 w-4" /> New note
        </Button>
        <Button variant="outline" className="h-11 gap-1.5 rounded-xl px-5" disabled={pending} onClick={() => onCreate("checklist")}>
          <ListChecks className="h-4 w-4 text-primary" /> New checklist
        </Button>
      </div>
      {top.length === 0 ? (
        <div className="mt-16 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border bg-card">
            <FileText className="h-5 w-5 text-primary" />
          </div>
          <p className="text-lg font-semibold">No notes yet</p>
          <p className="mt-1 text-sm text-muted-foreground">Write a note or start a checklist.</p>
        </div>
      ) : (
        <>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search in all notes"
              aria-label="Search notes" className="h-11 rounded-xl pl-9 pr-10" />
            {q && (
              <button type="button" aria-label="Clear search" onClick={() => setQ("")}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground">
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          {term ? (
            results.length ? (
              section(null, results)
            ) : (
              <p className="py-10 text-center text-sm text-muted-foreground">No notes match “{q.trim()}”.</p>
            )
          ) : (
            <>
              {section("Pinned", pinned)}
              {section(pinned.length ? "Notes" : null, others)}
            </>
          )}
        </>
      )}
    </div>
  );
}

/** Phone top bar for an open note: back, parent trail, actions. */
export function NoteMobileBar({
  pages, current, onAddSub, pending,
}: { pages: PageMeta[]; current: PageMeta; onAddSub: () => void; pending: boolean }) {
  const navigate = useNavigate();
  const { renamePage, deletePage, togglePinPage } = usePageActions();
  const [renaming, setRenaming] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const trail = ancestors(pages, current.id);
  const parent = trail[trail.length - 1];
  const desc = descendantCount(pages, current.id);
  const goBack = () =>
    parent ? navigate({ to: "/notes/$pageId", params: { pageId: parent.id } }) : navigate({ to: "/notes" });

  const [moving, setMoving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const handleExportPdf = async () => {
    if (exporting) return;
    setExporting(true);
    const toastId = toast.loading("Exporting note to PDF...");
    try {
      const fullPage = await api<PageFull>(`/api/pages/${current.id}`);
      await exportNoteToPdf({
        title: fullPage.title,
        blocks: fullPage.content.blocks,
      });
      toast.success("Note PDF downloaded successfully", { id: toastId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to export PDF";
      toast.error(`Export failed: ${msg}`, { id: toastId });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="sticky top-14 z-10 flex h-12 items-center gap-1 border-b bg-background/95 px-2 backdrop-blur md:hidden">
      <Button variant="ghost" className="h-10 shrink-0 gap-1 px-2" onClick={goBack}
        aria-label={parent ? `Back to ${pageTitle(parent)}` : "Back to Notes"}>
        <ArrowLeft className="h-4 w-4" />
        <span className="max-w-[9rem] truncate text-sm">{parent ? pageTitle(parent) : "Notes"}</span>
      </Button>
      <nav aria-label="Breadcrumb" className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
        {trail.length > 1 && trail.slice(0, -1).map(pageTitle).join(" › ")}
      </nav>
      <Button
        variant={current.is_pinned ? "secondary" : "ghost"}
        size="icon"
        className="h-10 w-10 shrink-0"
        aria-label={current.is_pinned ? "Unpin note" : "Pin note"}
        title={current.is_pinned ? "Unpin note" : "Pin note"}
        onClick={() => togglePinPage.mutate({ id: current.id, pinned: !current.is_pinned })}
      >
        {current.is_pinned ? (
          <Pin className="h-4 w-4 fill-primary/20 rotate-45 text-primary" />
        ) : (
          <Pin className="h-4 w-4 text-muted-foreground" />
        )}
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-10 w-10 shrink-0" aria-label="Note actions">
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem onSelect={() => togglePinPage.mutate({ id: current.id, pinned: !current.is_pinned })}>
            {current.is_pinned ? <PinOff className="mr-2 h-4 w-4" /> : <Pin className="mr-2 h-4 w-4" />}
            <span>{current.is_pinned ? "Unpin note" : "Pin note"}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setRenaming(true)}>Rename</DropdownMenuItem>
          <DropdownMenuItem disabled={pending} onSelect={onAddSub}>Add subpage</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setMoving(true)}>Move to…</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem disabled={exporting} onSelect={handleExportPdf}>
            <FileDown className="mr-2 h-4 w-4 text-primary" />
            <span>Export as PDF</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={() => setDeleting(true)}>
            <Trash2 className="mr-2 h-4 w-4" />
            <span>Delete note</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <MoveNoteDialog page={current} pages={pages} open={moving} onOpenChange={setMoving} />
      <TextPromptDialog open={renaming} onOpenChange={setRenaming} title="Rename note" initial={current.title}
        placeholder="Untitled" onSubmit={(v) => renamePage.mutateAsync({ id: current.id, title: v })} />
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title={`Delete "${pageTitle(current)}"?`}
        description={desc ? `This note and its ${desc} subpage${desc === 1 ? "" : "s"} will be moved to the Recycle Bin. You can restore them within 30 days.` : "This note will be moved to the Recycle Bin. You can restore it within 30 days."}
        confirmLabel="Move to Recycle Bin"
        onConfirm={() => deletePage.mutate(current.id, { onSuccess: goBack })} />
    </div>
  );
}

/** Phone subpages section shown under the editor. */
export function NoteMobileSubpages({
  pages, current, onAddSub, pending,
}: { pages: PageMeta[]; current: PageMeta; onAddSub: () => void; pending: boolean }) {
  const kids = useMemo(() => {
    const list = pages.filter((p) => p.parent_id === current.id);
    return [...list].sort((a, b) => {
      const aPin = a.is_pinned ? 1 : 0;
      const bPin = b.is_pinned ? 1 : 0;
      if (aPin !== bPin) return bPin - aPin;
      return 0;
    });
  }, [pages, current.id]);
  return (
    <section className="mx-auto w-full max-w-[720px] px-5 pb-40 md:hidden">
      <div className="mb-2 flex items-center justify-between border-t pt-4">
        <h2 className="text-sm font-semibold text-muted-foreground">Subpages{kids.length ? ` · ${kids.length}` : ""}</h2>
        <Button variant="ghost" size="sm" className="h-10 gap-1" disabled={pending} onClick={onAddSub}>
          <Plus className="h-4 w-4" /> Add subpage
        </Button>
      </div>
      {kids.length > 0 && (
        <ul className="space-y-2">
          {kids.map((k) => <li key={k.id}><NoteCard page={k} pages={pages} /></li>)}
        </ul>
      )}
    </section>
  );
}
