import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { api } from "@/lib/api-client";
import type { PageContent } from "@/lib/page-content";
import { getActiveProfile } from "@/lib/profile";
import type { Profile } from "@/lib/profiles";

export type PageMeta = {
  id: string;
  project_id: string | null;
  parent_id: string | null;
  title: string;
  position: number;
  is_pinned?: boolean | undefined;
  profile?: Profile | undefined;
  version: number;
  created_at: string;
  updated_at: string;
  // Present on the list endpoint.
  preview?: string | undefined;
  check_done?: number | undefined;
  check_total?: number | undefined;
  is_empty?: boolean | undefined;
};
export type PageFull = PageMeta & { content: PageContent };

export const pagesKey = ["pages"] as const;
export const pageKey = (id: string) => ["page", id] as const;

export const usePages = () =>
  useQuery({ queryKey: pagesKey, queryFn: () => api<PageMeta[]>("/api/pages") });
export const usePage = (id: string) =>
  useQuery({
    queryKey: pageKey(id),
    queryFn: () => api<PageFull>(`/api/pages/${id}`),
    staleTime: 0,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

export const pageTitle = (p: { title: string }) => p.title.trim() || "Untitled";

const fail = (msg: string) => (e: unknown) =>
  toast.error(msg, { description: e instanceof Error ? e.message : undefined });

export function usePageActions() {
  const qc = useQueryClient();
  const refreshPages = () => qc.invalidateQueries({ queryKey: pagesKey });

  const createPage = useMutation({
    mutationFn: (input: {
      parent_id?: string | null;
      project_id?: string | null;
      title?: string;
      content?: PageContent;
      profile?: Profile;
    }) => api<PageMeta>("/api/pages", { method: "POST", body: { profile: getActiveProfile(), ...input } }),
    onSuccess: (page) => {
      qc.setQueryData<PageMeta[]>(pagesKey, (old) => (old ? [...old, page] : old));
      refreshPages();
    },
    onError: fail("Couldn't create page"),
  });

  const renamePage = useMutation({
    mutationFn: ({ id, title }: { id: string; title: string }) =>
      api<PageMeta>(`/api/pages/${id}`, { method: "PATCH", body: { title } }),
    onSuccess: (page) => {
      setPageTitleInCache(qc, page.id, page.title);
    },
    onError: fail("Couldn't rename page"),
  });

  const togglePinPage = useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) =>
      api<PageMeta>(`/api/pages/${id}`, { method: "PATCH", body: { is_pinned: pinned } }),
    onSuccess: (page) => {
      setPagePinInCache(qc, page.id, Boolean(page.is_pinned));
      refreshPages();
      toast.success(page.is_pinned ? "Note pinned" : "Note unpinned");
    },
    onError: fail("Couldn't update note pin"),
  });

  const deletePage = useMutation({
    mutationFn: (id: string) => api(`/api/pages/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      refreshPages();
      toast.success("Note moved to Recycle Bin", { description: "You can restore it within 30 days from the Recycle Bin." });
    },
    onError: fail("Couldn't delete page"),
  });

  const movePage = useMutation({
    mutationFn: ({ id, parentId }: { id: string; parentId: string | null }) =>
      api<PageMeta>(`/api/pages/${id}`, { method: "PATCH", body: { parent_id: parentId } }),
    onSuccess: () => {
      refreshPages();
      toast.success("Note moved");
    },
    onError: fail("Couldn't move note"),
  });

  const moveToProfile = useMutation({
    mutationFn: ({ id, profile }: { id: string; profile: Profile }) =>
      api<PageMeta>(`/api/pages/${id}`, { method: "PATCH", body: { profile } }),
    onSuccess: (_page, { profile }) => {
      refreshPages();
      toast.success(`Moved to Profile ${profile}`);
    },
    onError: fail("Couldn't move note"),
  });

  return {
    moveToProfile,
    movePage,
    createPage,
    renamePage,
    togglePinPage,
    deletePage,
  };
}

export function setPageTitleInCache(
  qc: ReturnType<typeof useQueryClient>,
  id: string,
  title: string,
) {
  qc.setQueryData<PageMeta[]>(pagesKey, (old) =>
    old?.map((p) => (p.id === id ? { ...p, title } : p)),
  );
}

export function setPagePinInCache(
  qc: ReturnType<typeof useQueryClient>,
  id: string,
  isPinned: boolean,
) {
  qc.setQueryData<PageMeta[]>(pagesKey, (old) =>
    old?.map((p) => (p.id === id ? { ...p, is_pinned: isPinned } : p)),
  );
  qc.setQueryData<PageFull>(pageKey(id), (old) => (old ? { ...old, is_pinned: isPinned } : old));
}

/** All descendant ids of a page (for "delete" warnings). */
export function descendantCount(pages: PageMeta[], id: string): number {
  if (!Array.isArray(pages)) return 0;
  const kids = pages.filter((p) => p.parent_id === id);
  return kids.reduce((n, k) => n + 1 + descendantCount(pages, k.id), 0);
}

export function ancestors(pages: PageMeta[], id: string): PageMeta[] {
  if (!Array.isArray(pages)) return [];
  const out: PageMeta[] = [];
  let cur = pages.find((p) => p.id === id);
  const seen = new Set<string>();
  while (cur?.parent_id && !seen.has(cur.parent_id)) {
    seen.add(cur.parent_id);
    const parent = pages.find((p) => p.id === cur!.parent_id);
    if (!parent) break;
    out.unshift(parent);
    cur = parent;
  }
  return out;
}
