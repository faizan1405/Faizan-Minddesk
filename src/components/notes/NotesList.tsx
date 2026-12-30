// The list of notes: search, pinned notes on their own, then everything else.
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ChevronRight, ListChecks, Pin, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ProfileSwitcher } from "@/components/app/ProfileSwitcher";
import { ColorDialog } from "@/components/app/ColorDialog";
import { cssColor } from "@/lib/item-colors";
import { useItemColors } from "@/lib/use-item-colors";
import { ancestors, pageTitle, type PageMeta } from "@/lib/pages";
import { cn } from "@/lib/utils";
import { NoteMenu } from "./NoteMenu";

const fmtDate = (iso: string) => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) });
};

/** The part of the note worth showing: around the search match, else its beginning. */
function snippet(text: string, query: string) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  return at > 30 ? `…${text.slice(at - 30, at + 90)}` : text.slice(0, 120);
}

const byEdited = (a: PageMeta, b: PageMeta) => b.updated_at.localeCompare(a.updated_at);

export function NotesList({
  pages,
  activeId,
  pending,
  onCreate,
  onDeleted,
}: {
  /** Notes of the open profile. */
  pages: PageMeta[];
  activeId: string | undefined;
  pending: boolean;
  onCreate: (kind: "note" | "checklist") => void;
  onDeleted: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const colors = useItemColors("pages");
  const [painting, setPainting] = useState<PageMeta | null>(null);
  const parentOf = useMemo(() => new Map(pages.map((p) => [p.id, p.parent_id ?? null])), [pages]);
  const term = query.trim().toLowerCase();

  // Keep the branch holding the open note expanded.
  useEffect(() => {
    if (!activeId) return;
    const ids = ancestors(pages, activeId).map((p) => p.id);
    if (ids.some((id) => !open.has(id))) setOpen((s) => new Set([...s, ...ids]));
    // Only when another note is opened: collapsing by hand must stick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, pages.length]);

  const { pinned, roots, kids } = useMemo(() => {
    const known = new Set(pages.map((p) => p.id));
    const kids = new Map<string, PageMeta[]>();
    for (const p of pages) {
      if (p.parent_id && known.has(p.parent_id)) kids.set(p.parent_id, [...(kids.get(p.parent_id) ?? []), p]);
    }
    kids.forEach((list) => list.sort((a, b) => a.position - b.position));
    const pinned = pages.filter((p) => p.is_pinned).sort(byEdited);
    const roots = pages
      // A note whose parent is gone still has to be reachable.
      .filter((p) => !p.parent_id || !known.has(p.parent_id))
      // A pinned note is not listed twice, unless it holds other notes.
      .filter((p) => !p.is_pinned || kids.has(p.id))
      .sort(byEdited);
    return { pinned, roots, kids };
  }, [pages]);

  const results = term
    ? pages.filter((p) => `${pageTitle(p)} ${p.preview ?? ""}`.toLowerCase().includes(term)).sort(byEdited)
    : [];

  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const row = (p: PageMeta, opts: { depth?: number; flat?: boolean; context?: string | undefined } = {}) => {
    const { depth = 0, flat = false, context } = opts;
    const children = flat ? undefined : kids.get(p.id);
    const isOpen = open.has(p.id);
    const total = p.check_total ?? 0;
    const color = colors.colorOf(p.id, parentOf);
    return (
      <li key={p.id} className="mt-1">
        <div
          data-note-row
          data-active={p.id === activeId}
          className="tint-row group flex items-center rounded-lg pr-1 transition-colors"
          style={{ "--c": cssColor(color), marginLeft: depth * 16 } as CSSProperties}
        >
          <button type="button" onClick={() => setPainting(p)} aria-label={`Colour of ${pageTitle(p)}`} title="Change colour"
            className="flex h-12 w-12 shrink-0 items-center justify-center">
            <span className="tint-tile flex h-8 w-8 items-center justify-center rounded-lg text-sm font-semibold uppercase" aria-hidden>
              {Array.from(pageTitle(p))[0]}
            </span>
          </button>
          <Link to="/notes/$pageId" params={{ pageId: p.id }} className="min-w-0 flex-1 py-2 pr-1"
            aria-current={p.id === activeId ? "page" : undefined}>
            {context && <span className="block truncate text-[11px] text-muted-foreground">{context}</span>}
            <span className={cn("block truncate text-sm font-medium", !p.title.trim() && "text-muted-foreground")}>
              {pageTitle(p)}
            </span>
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              {total > 0 && (
                <span className="flex shrink-0 items-center gap-1 tabular-nums text-primary">
                  <ListChecks className="h-3 w-3" aria-hidden />{p.check_done}/{total}
                </span>
              )}
              <span className="truncate">{(p.preview && snippet(p.preview, term)) || fmtDate(p.updated_at)}</span>
              {children && <span className="ml-auto shrink-0">{children.length} inside</span>}
            </span>
          </Link>
          {children && (
            <button type="button" onClick={() => toggle(p.id)} aria-expanded={isOpen}
              aria-label={isOpen ? `Hide notes inside ${pageTitle(p)}` : `Show notes inside ${pageTitle(p)}`}
              className="flex h-11 w-8 shrink-0 items-center justify-center text-muted-foreground hover:text-foreground">
              <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen && "rotate-90")} />
            </button>
          )}
          <NoteMenu page={p} pages={pages} isOpen={false} onDeleted={() => onDeleted(p.id)}
            onMovedProfile={() => onDeleted(p.id)} onColour={() => setPainting(p)}
            className="md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100 md:data-[state=open]:opacity-100" />
        </div>
        {children && isOpen && <ul>{children.map((c) => row(c, { depth: depth + 1 }))}</ul>}
      </li>
    );
  };

  const heading = (icon: ReactNode, text: string) => (
    <h2 className="flex items-center gap-1.5 px-3 pb-1 pt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {icon}
      {text}
    </h2>
  );

  return (
    <div className="flex h-full flex-col">
      {painting && (
        <ColorDialog name={pageTitle(painting)} value={colors.colorOf(painting.id, parentOf)}
          onPick={(c) => colors.pick(painting.id, c)} onClose={() => setPainting(null)} />
      )}
      <div className="space-y-2 px-3 pb-1 pt-4">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold tracking-tight">Notes</h1>
          <ProfileSwitcher />
        </div>
        <div className="flex gap-2">
          <Button className="h-10 flex-1 gap-1.5 rounded-lg" disabled={pending} onClick={() => onCreate("note")}>
            <Plus className="h-4 w-4" /> New note
          </Button>
          <Button variant="outline" className="h-10 gap-1.5 rounded-lg px-3" disabled={pending}
            aria-label="New checklist" title="New checklist" onClick={() => onCreate("checklist")}>
            <ListChecks className="h-4 w-4 text-primary" /> Checklist
          </Button>
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search notes"
            aria-label="Search notes" className="h-10 rounded-lg pl-9 pr-10" />
          {query && (
            <button type="button" aria-label="Clear search" onClick={() => setQuery("")}
              className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 pb-28 md:pb-6">
        {term ? (
          results.length ? (
            <ul className="pt-2">
              {results.map((p) =>
                row(p, { flat: true, context: ancestors(pages, p.id).map(pageTitle).join(" › ") || undefined }),
              )}
            </ul>
          ) : (
            <p className="py-10 text-center text-sm text-muted-foreground">No notes match “{query.trim()}”.</p>
          )
        ) : pages.length === 0 ? (
          <p className="px-4 py-12 text-center text-sm text-muted-foreground">No notes yet. Write one or start a checklist.</p>
        ) : (
          <>
            {pinned.length > 0 && (
              <section aria-label="Pinned notes">
                {heading(<Pin className="h-3 w-3 rotate-45" aria-hidden />, "Pinned")}
                <ul>{pinned.map((p) => row(p, { flat: true }))}</ul>
              </section>
            )}
            {roots.length > 0 && (
              <section aria-label="All notes">
                {pinned.length > 0 && heading(null, "All notes")}
                <ul className={cn(!pinned.length && "pt-2")}>{roots.map((p) => row(p))}</ul>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}
