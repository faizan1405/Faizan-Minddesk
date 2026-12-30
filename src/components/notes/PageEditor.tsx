import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { AlertCircle, ArrowLeft, Check, ChevronRight, FileText, Loader2, Pin } from "lucide-react";
import { toast } from "sonner";
import { api, ApiRequestError } from "@/lib/api-client";
import {
  ancestors,
  pageTitle,
  pagesKey,
  setPageTitleInCache,
  usePage,
  usePageActions,
  usePages,
  type PageFull,
  type PageMeta,
} from "@/lib/pages";
import type { Block } from "@/lib/page-content";
import { isEmptyContent, summarizeBlocks } from "@/lib/note-text";
import { hasNotesInside, isBlankTitle, removeIfStillEmpty } from "@/lib/empty-notes";
import { NoteEditor } from "./NoteEditor";
import { NoteMenu } from "./NoteMenu";
import { ColorDialog } from "@/components/app/ColorDialog";
import { cssColor } from "@/lib/item-colors";
import { useItemColors } from "@/lib/use-item-colors";
import { ErrorState, LoadingState } from "@/components/app/PageStates";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { isIosApp } from "@/lib/ios-app";
import { versionOfOwnSave } from "@/lib/own-save";

type Status = "saved" | "dirty" | "saving" | "error" | "conflict";
const DEBOUNCE_MS = 800;

export function PageEditor({ pageId }: { pageId: string }) {
  const [reloadCounter, setReloadCounter] = useState(0);
  const [isReloading, setIsReloading] = useState(false);
  const q = usePage(pageId);
  const lastReportedErrorRef = useRef<unknown>(null);

  const handleReload = useCallback(async () => {
    if (isReloading) return;
    setIsReloading(true);
    try {
      const res = await q.refetch();
      if (res.isSuccess && res.data) {
        setReloadCounter((c) => c + 1);
        toast.success("Loaded latest version");
      } else if (res.error) {
        lastReportedErrorRef.current = res.error;
        toast.error(`Could not reload latest version: ${res.error.message}`);
      }
    } catch (err) {
      lastReportedErrorRef.current = err;
      const msg = err instanceof Error ? err.message : "Failed to reload";
      toast.error(`Could not reload latest version: ${msg}`);
    } finally {
      setIsReloading(false);
    }
  }, [isReloading, q]);

  useEffect(() => {
    if (q.error && q.data && q.error !== lastReportedErrorRef.current) {
      lastReportedErrorRef.current = q.error;
      toast.error(`Failed to refresh note: ${q.error.message}`);
    } else if (!q.error) {
      lastReportedErrorRef.current = null;
    }
  }, [q.error, q.data]);

  // Only show full ErrorState or LoadingState when there is no usable cached note data
  if (q.isPending && !q.data) return <LoadingState />;
  if (q.error && !q.data)
    return <ErrorState message={q.error.message} onRetry={() => q.refetch()} />;
  if (!q.data) return <LoadingState />;

  // Remount per pageId or explicit user reload, but never on metadata query updates like pin/unpin
  return (
    <LoadedEditor
      key={`${pageId}:${reloadCounter}`}
      page={q.data}
      onReload={handleReload}
      isReloading={isReloading}
    />
  );
}

function LoadedEditor({
  page,
  onReload,
  isReloading,
}: {
  page: PageFull;
  onReload: () => void | Promise<void>;
  isReloading?: boolean;
}) {
  const qc = useQueryClient();
  const { togglePinPage } = usePageActions();
  const pagesQ = usePages();
  const pages = (pagesQ.data ?? []).filter((p) => p.project_id === null);
  const colors = useItemColors("pages");
  const [painting, setPainting] = useState(false);
  const color = colors.colorOf(page.id, new Map(pages.map((p) => [p.id, p.parent_id ?? null])));
  const meta: PageMeta = pages.find((p) => p.id === page.id) ?? page;

  const [isPinned, setIsPinned] = useState(Boolean(page.is_pinned));
  useEffect(() => {
    setIsPinned(Boolean(meta.is_pinned));
  }, [meta.is_pinned]);

  const [title, setTitle] = useState(page.title);
  const [blocks, setBlocks] = useState<Block[]>(page.content.blocks);
  const [status, setStatus] = useState<Status>("saved");
  const [focusFirst, setFocusFirst] = useState(0);
  const deleted = useRef(false);

  // Latest state lives in refs so the save loop always sends the newest edit,
  // and only one request is in flight at a time (no out-of-order overwrites).
  const latest = useRef({ title: page.title, blocks: page.content.blocks });
  const version = useRef(page.version);
  const dirty = useRef(false);
  const inFlight = useRef(false);
  const blocked = useRef(false);
  // Last save whose answer never arrived (e.g. the phone app was closed mid-save).
  const unanswered = useRef<{ title: string; blocks: Block[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current || !dirty.current || blocked.current) return;
    inFlight.current = true;
    dirty.current = false;
    setStatus("saving");
    const snapshot = latest.current;
    let errored = false;
    try {
      const res = await api<PageMeta>(`/api/pages/${page.id}`, {
        method: "PATCH",
        body: {
          title: snapshot.title,
          content: { blocks: snapshot.blocks },
          base_version: version.current,
        },
      });
      version.current = res.version;
      unanswered.current = null;
      setPageTitleInCache(qc, page.id, res.title);
      // Keep the notes list (preview, checklist progress, search) in step without reloading it.
      qc.setQueryData<PageMeta[]>(pagesKey, (old) =>
        old?.map((p) =>
          p.id === page.id
            ? { ...p, ...summarizeBlocks(snapshot.blocks), version: res.version, updated_at: res.updated_at }
            : p,
        ),
      );
      setStatus(dirty.current ? "dirty" : "saved");
    } catch (e) {
      dirty.current = true;
      errored = true;
      if (e instanceof ApiRequestError && e.status === 409) {
        // Our own unanswered save may be what moved the version on; then nothing is in conflict.
        const ownVersion = await versionOfOwnSave<PageFull>(
          `/api/pages/${page.id}`,
          unanswered.current,
          (p) => ({ title: p.title, blocks: p.content.blocks }),
        );
        unanswered.current = null;
        if (ownVersion !== null) {
          version.current = ownVersion;
          errored = false;
        } else {
          blocked.current = true;
          setStatus("conflict");
        }
      } else {
        if (!(e instanceof ApiRequestError)) unanswered.current = snapshot;
        // iPhone often fails the first request after waking up, so try again without a tap.
        if (isIosApp() && !(e instanceof ApiRequestError))
          timer.current = setTimeout(() => void flushRef.current(), 4000);
        setStatus("error");
      }
    } finally {
      inFlight.current = false;
    }
    // Edits made while this request was in flight are sent next.
    if (dirty.current && !blocked.current && !errored)
      timer.current = setTimeout(() => void flushRef.current(), DEBOUNCE_MS);
  }, [page.id, qc]);
  const flushRef = useRef(flush);
  flushRef.current = flush;

  const schedule = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), DEBOUNCE_MS);
  }, [flush]);

  function edit(next: { title?: string; blocks?: Block[] }) {
    latest.current = { ...latest.current, ...next };
    if (next.title !== undefined) {
      setTitle(next.title);
      setPageTitleInCache(qc, page.id, next.title);
    }
    if (next.blocks !== undefined) setBlocks(next.blocks);
    dirty.current = true;
    if (!blocked.current) {
      setStatus("dirty");
      schedule();
    }
  }

  // Save pending changes when leaving the page or the tab.
  useEffect(() => {
    const onHide = () => {
      // On hide: save now. On return: retry a save that the phone cut off (does nothing when all is saved).
      void flush();
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirty.current || inFlight.current) {
        void flush();
        e.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("beforeunload", onUnload);
      void flush();
    };
  }, [flush]);

  // Leaving a note that was never filled in removes it (it goes to the Recycle Bin).
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      setTimeout(() => {
        const list = qc.getQueryData<PageMeta[]>(pagesKey) ?? [];
        const self = list.find((p) => p.id === page.id);
        const stillOpen = window.location.pathname.endsWith(`/${page.id}`);
        if (alive.current || stillOpen || deleted.current || blocked.current || !self || self.is_pinned) return;
        const now = latest.current;
        if (!isBlankTitle(now.title) || !isEmptyContent(now.blocks) || hasNotesInside(list, page.id)) return;
        void removeIfStillEmpty(page.id).then((gone) => {
          if (gone) void qc.invalidateQueries({ queryKey: pagesKey });
        });
      }, 0);
    };
  }, [page.id, qc]);

  const navigate = useNavigate();
  const trail = ancestors(pages, page.id);
  const parent = trail[trail.length - 1];
  const inside = pages.filter((p) => p.parent_id === page.id).sort((a, b) => a.position - b.position);
  const leave = () => {
    deleted.current = true;
    if (parent) void navigate({ to: "/notes/$pageId", params: { pageId: parent.id } });
    else void navigate({ to: "/notes" });
  };
  const currentDoc = async () => {
    if (dirty.current) await flush();
    return latest.current;
  };

  return (
    <div className="mx-auto w-full max-w-[720px] px-4 pb-24 pt-3 md:px-8">
      <div data-note-actions className="mb-2 flex min-h-10 items-center gap-1">
        <Button
          variant="ghost"
          className="-ml-2 h-9 shrink-0 gap-1 px-2 md:hidden"
          aria-label={parent ? `Back to ${pageTitle(parent)}` : "Back to Notes"}
          onClick={() =>
            parent ? navigate({ to: "/notes/$pageId", params: { pageId: parent.id } }) : navigate({ to: "/notes" })
          }
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="max-w-[9rem] truncate text-sm">{parent ? pageTitle(parent) : "Notes"}</span>
        </Button>
        <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 overflow-hidden text-sm text-muted-foreground md:flex">
          {trail.map((a) => (
            <span key={a.id} className="flex min-w-0 items-center gap-1">
              <Link to="/notes/$pageId" params={{ pageId: a.id }} className="max-w-36 truncate hover:text-foreground">
                {pageTitle(a)}
              </Link>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            </span>
          ))}
        </nav>
        <span className="flex-1" />
        <SaveStatus
          status={status}
          onRetry={() => {
            setStatus("dirty");
            void flush();
          }}
        />
        <button type="button" onClick={() => setPainting(true)} aria-label="Note colour" title="Note colour"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg hover:bg-accent">
          <span className="h-4 w-4 rounded-full" style={{ background: cssColor(color) }} aria-hidden />
        </button>
        {painting && (
          <ColorDialog name={title.trim() || "Untitled"} value={color}
            onPick={(c) => colors.pick(page.id, c)} onClose={() => setPainting(false)} />
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("h-9 w-9 shrink-0", isPinned ? "text-amber-500 hover:text-amber-500" : "text-muted-foreground")}
          title={isPinned ? "Unpin note" : "Pin note"}
          aria-label={isPinned ? "Unpin note" : "Pin note"}
          onClick={() => {
            const next = !isPinned;
            setIsPinned(next);
            togglePinPage.mutate({ id: page.id, pinned: next }, { onError: () => setIsPinned(!next) });
          }}
        >
          <Pin className={cn("h-4 w-4", isPinned && "rotate-45 fill-amber-500/30")} />
        </Button>
        <NoteMenu
          page={{ ...meta, title, is_pinned: isPinned }}
          pages={pages}
          isOpen
          getDoc={currentDoc}
          onColour={() => setPainting(true)}
          onDeleted={leave}
          onMovedProfile={() => navigate({ to: "/notes" })}
        />
      </div>
      {status === "conflict" && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
          <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
          <span className="flex-1">
            This page was changed on another device. Your latest edits here were not saved.
          </span>
          <Button size="sm" variant="outline" onClick={onReload} disabled={isReloading}>
            {isReloading ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin text-primary" />
                Loading…
              </>
            ) : (
              "Load latest version"
            )}
          </Button>
        </div>
      )}
      <span className="mb-3 block h-1 w-12 rounded-full" style={{ background: cssColor(color) }} aria-hidden />
      <textarea
        ref={(el) => {
          if (el) {
            el.style.height = "0px";
            el.style.height = `${el.scrollHeight}px`;
          }
        }}
        value={title}
        rows={1}
        maxLength={300}
        placeholder="Untitled"
        aria-label="Page title"
        onChange={(e) => edit({ title: e.target.value.replace(/\n/g, "") })}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            setFocusFirst((n) => n + 1);
          }
        }}
        className="mb-2 block w-full resize-none overflow-hidden bg-transparent text-2xl font-semibold leading-tight tracking-tight outline-none placeholder:text-muted-foreground/50 md:text-3xl"
      />
      <ChecklistProgress blocks={blocks} />
      <NoteEditor
        initialBlocks={page.content.blocks}
        onChange={(next) => edit({ blocks: next })}
        focusSignal={focusFirst}
      />
      {inside.length > 0 && (
        <section aria-label="Inside this note" className="mt-4 border-t pt-3">
          <h2 className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Inside this note</h2>
          <ul>
            {inside.map((p) => (
              <li key={p.id}>
                <Link to="/notes/$pageId" params={{ pageId: p.id }}
                  className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm hover:bg-accent">
                  <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{pageTitle(p)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function ChecklistProgress({ blocks }: { blocks: Block[] }) {
  const { check_done: done, check_total: total } = summarizeBlocks(blocks);
  if (!total) return null;
  return (
    <div className="mb-4 flex items-center gap-3 text-xs text-muted-foreground">
      <div role="progressbar" aria-label="Checklist progress" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}
        className="h-1.5 w-40 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${(done / total) * 100}%` }} />
      </div>
      <span className="tabular-nums">{done} of {total} done</span>
    </div>
  );
}

function SaveStatus({ status, onRetry }: { status: Status; onRetry: () => void }) {
  if (status === "saving" || status === "dirty")
    return (
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
        <Loader2 className="h-3 w-3 animate-spin" /> Saving…
      </span>
    );
  if (status === "error")
    return (
      <span className="flex items-center gap-2 text-xs text-destructive" aria-live="polite">
        <AlertCircle className="h-3.5 w-3.5" /> Not saved
        <button className="font-medium underline underline-offset-2" onClick={onRetry}>
          Retry
        </button>
      </span>
    );
  if (status === "conflict") return null;
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground" aria-live="polite">
      <Check className="h-3 w-3" /> Saved
    </span>
  );
}
