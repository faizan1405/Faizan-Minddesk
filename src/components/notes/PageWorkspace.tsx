import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ChevronRight, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ancestors, pageTitle, usePageActions, usePages } from "@/lib/pages";
import { ErrorState, LoadingState } from "@/components/app/PageStates";
import { PageLink, PageTree, type Scope } from "./PageTree";
import { NoteMobileBar, NoteMobileSubpages, NotesMobileList } from "./NotesMobile";

export function useCreatePageNav(scope: Scope) {
  const navigate = useNavigate();
  const { createPage } = usePageActions();
  return {
    pending: createPage.isPending,
    create: (parentId: string | null) =>
      createPage.mutate(
        { parent_id: parentId, project_id: null },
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
        <div className="min-w-0 flex-1 truncate text-sm font-semibold">{title}</div>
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

      <div className="min-w-0 flex-1">
        {/* Phones browse notes as a direct list + full-screen editor; desktop keeps the tree. */}
        <div className="md:hidden">
          {!activeId ? (
            <NotesMobileList pages={pages} pending={pending} onCreate={() => create(null)} />
          ) : current ? (
            <div key={current.id} className="animate-in fade-in slide-in-from-right-2 duration-200 motion-reduce:animate-none">
              <NoteMobileBar pages={pages} current={current} pending={pending} onAddSub={() => create(current.id)} />
              {children}
              <NoteMobileSubpages pages={pages} current={current} pending={pending} onAddSub={() => create(current.id)} />
            </div>
          ) : children}
        </div>
        <div className="hidden md:block">
        <div className="flex min-h-11 items-center gap-1 border-b px-3 text-sm md:border-0 md:px-6 md:pt-3">
          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1 overflow-hidden text-muted-foreground">
            {current &&
              trail.map((a) => (
                <span key={a.id} className="flex min-w-0 items-center gap-1">
                  {a !== trail[0] && <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 sm:block" />}
                  <PageLink scope={scope} pageId={a.id} className="max-w-36 truncate hover:text-foreground">{pageTitle(a)}</PageLink>
                </span>
              ))}
            {current && trail.length > 0 && <ChevronRight className="h-3.5 w-3.5 shrink-0" />}
            {current && <span className="truncate text-foreground">{pageTitle(current)}</span>}
          </nav>
        </div>
        {children}
        </div>
      </div>
    </div>
  );
}
