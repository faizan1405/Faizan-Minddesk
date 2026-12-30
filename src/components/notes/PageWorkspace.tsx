import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ancestors, pagesKey, usePageActions, usePages, type PageMeta } from "@/lib/pages";
import { ErrorState, LoadingState } from "@/components/app/PageStates";
import { inProfile, setActiveProfile, useProfile } from "@/lib/profile";
import { removeIfStillEmpty, staleEmptyNotes } from "@/lib/empty-notes";
import { newBlockId } from "@/lib/page-content";
import { cn } from "@/lib/utils";
import { NotesList } from "./NotesList";

export function useCreatePageNav() {
  const navigate = useNavigate();
  const { createPage } = usePageActions();
  return {
    pending: createPage.isPending,
    create: (parentId: string | null, kind: "note" | "checklist" = "note") =>
      createPage.mutate(
        {
          parent_id: parentId,
          project_id: null,
          ...(kind === "checklist"
            ? { content: { blocks: [{ id: newBlockId(), type: "check" as const, text: "", checked: false }] } }
            : {}),
        },
        { onSuccess: (p) => navigate({ to: "/notes/$pageId", params: { pageId: p.id } }) },
      ),
  };
}

const cleaned = new WeakSet<QueryClient>();

/** Once per visit: notes left completely blank go to the Recycle Bin. */
function useEmptyNoteCleanup(pages: PageMeta[] | undefined, activeId: string | undefined) {
  const qc = useQueryClient();
  const open = useRef(activeId);
  open.current = activeId;
  useEffect(() => {
    if (!pages || cleaned.has(qc)) return;
    cleaned.add(qc);
    const candidates = staleEmptyNotes(pages, Date.now()).filter((p) => p.id !== open.current);
    if (!candidates.length) return;
    void (async () => {
      let removed = 0;
      for (const p of candidates) if (p.id !== open.current && (await removeIfStillEmpty(p.id))) removed += 1;
      if (!removed) return;
      await qc.invalidateQueries({ queryKey: pagesKey });
      toast.info(`${removed} empty note${removed === 1 ? "" : "s"} moved to Recycle Bin`);
    })();
  }, [pages, qc]);
}

export function PageWorkspace({ activeId, children }: { activeId: string | undefined; children: ReactNode }) {
  const pagesQ = usePages();
  const navigate = useNavigate();
  const { create, pending } = useCreatePageNav();
  const profile = useProfile();
  useEmptyNoteCleanup(pagesQ.data, activeId);

  // Opening a note of the other profile (a link, the Recycle Bin) switches to that profile.
  const followed = useRef<string | undefined>(undefined);
  const openNote = pagesQ.data?.find((p) => p.id === activeId);
  useEffect(() => {
    if (!openNote || followed.current === openNote.id) return;
    followed.current = openNote.id;
    setActiveProfile(openNote.profile ?? 1);
  }, [openNote]);

  if (pagesQ.isPending) return <LoadingState />;
  if (pagesQ.error && !pagesQ.data)
    return <ErrorState message={pagesQ.error.message} onRetry={() => pagesQ.refetch()} />;

  // Pages that belonged to the removed Projects feature stay in the database but are not listed.
  const pages = (pagesQ.data ?? []).filter((p) => p.project_id === null).filter(inProfile(profile));
  const onDeleted = (id: string) => {
    if (activeId && (id === activeId || ancestors(pages, activeId).some((a) => a.id === id)))
      void navigate({ to: "/notes" });
  };

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)]">
      {/* Phones show either the list or one note. */}
      <aside
        className={cn(
          "min-w-0 md:sticky md:top-14 md:block md:h-[calc(100vh-3.5rem)] md:w-72 md:shrink-0 md:border-r lg:w-80",
          activeId ? "hidden" : "w-full",
        )}
      >
        <NotesList pages={pages} activeId={activeId} pending={pending}
          onCreate={(kind) => create(null, kind)} onDeleted={onDeleted} />
      </aside>
      {/* The open note is mounted once: two copies would each keep their own unsaved state. */}
      <div className={cn("min-w-0 flex-1", !activeId && "hidden md:block")}>{children}</div>
    </div>
  );
}
