import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { ChevronRight, LayoutList, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ancestors, pageTitle, usePageActions, usePages } from "@/lib/pages";
import { ErrorState, LoadingState } from "@/components/app/PageStates";
import { PageLink, PageTree, type Scope } from "./PageTree";
import { NoteMobileBar, NoteMobileSubpages } from "./NotesMobile";
import { newBlockId } from "@/lib/page-content";

export function useCreatePageNav(scope: Scope) {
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

export function PageWorkspace({
  scope, title, activeId, children,
}: { scope: Scope; title: string; activeId: string | undefined; children: ReactNode }) {
  const pagesQ = usePages();
  const navigate = useNavigate();
  const { create, pending } = useCreatePageNav(scope);

  if (pagesQ.isPending) return <LoadingState />;
  if (pagesQ.error) return <ErrorState message={pagesQ.error.message} onRetry={() => pagesQ.refetch()} />;

  // Pages that belonged to the removed Projects feature stay in the database but are not listed.
  const pages = pagesQ.data.filter((p) => p.project_id === null);
  const trail = activeId ? ancestors(pages, activeId) : [];
  const current = pages.find((p) => p.id === activeId);
  const onDeleted = (id: string) => {
    if (activeId && (id === activeId || trail.some((a) => a.id === id))) {
      navigate({ to: "/notes" });
    }
  };

  const tree = (
    <>
      <div className="mb-2 flex items-center gap-2 px-2">
        <Link to="/notes" className="flex min-w-0 flex-1 items-center gap-1.5 truncate text-sm font-semibold hover:text-primary" title="All notes">
          <LayoutList className="h-4 w-4 shrink-0 text-muted-foreground" /> All {title.toLowerCase()}
        </Link>
        <Button size="icon" variant="ghost" className="h-8 w-8 rounded-full" aria-label="New page"
          title="New page" disabled={pending} onClick={() => { create(null); }}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      {pages.length === 0 ? (
        <p className="px-3 py-4 text-sm text-muted-foreground">No pages yet.</p>
      ) : (
        <PageTree scope={scope} pages={pages} activeId={activeId} onDeleted={onDeleted}
          onCreate={(pid) => { create(pid); }} />
      )}
    </>
  );

  return (
    <div className="flex min-h-[calc(100vh-3.5rem)]">
      <aside className="sticky top-14 hidden h-[calc(100vh-3.5rem)] w-48 shrink-0 overflow-y-auto border-r px-2 py-4 md:block lg:w-64">
        {tree}
      </aside>

      {/* The open note is mounted once: two copies would each keep their own unsaved state. */}
      <div className="min-w-0 flex-1">
        {current && (
          <>
            <NoteMobileBar key={current.id} pages={pages} current={current} pending={pending} onAddSub={() => create(current.id)} />
            <div className="hidden min-h-11 items-center gap-1 px-6 pt-3 text-sm md:flex">
              <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 overflow-hidden text-muted-foreground">
                {trail.map((a) => (
                  <span key={a.id} className="flex min-w-0 items-center gap-1">
                    {a !== trail[0] && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                    <PageLink scope={scope} pageId={a.id} className="max-w-36 truncate hover:text-foreground">{pageTitle(a)}</PageLink>
                  </span>
                ))}
                {trail.length > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
                <span className="truncate text-foreground">{pageTitle(current)}</span>
              </nav>
            </div>
          </>
        )}
        {children}
        {current && <NoteMobileSubpages pages={pages} current={current} pending={pending} onAddSub={() => create(current.id)} />}
      </div>
    </div>
  );
}
