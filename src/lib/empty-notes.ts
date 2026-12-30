// Blank notes (no title, nothing written, nothing inside them) are moved to the Recycle Bin.
import { api } from "@/lib/api-client";
import { isEmptyContent } from "@/lib/note-text";
import type { PageFull, PageMeta } from "@/lib/pages";

/** A note this fresh may still be getting its first words on another device. */
const QUIET_MS = 10 * 60 * 1000;

export const isBlankTitle = (title: string) => ["", "untitled"].includes(title.trim().toLowerCase());

export const hasNotesInside = (pages: PageMeta[], id: string) => pages.some((p) => p.parent_id === id);

export const staleEmptyNotes = (pages: PageMeta[], now: number) =>
  pages.filter(
    (p) =>
      p.is_empty &&
      !p.is_pinned &&
      p.project_id === null &&
      isBlankTitle(p.title) &&
      !hasNotesInside(pages, p.id) &&
      now - new Date(p.updated_at).getTime() > QUIET_MS,
  );

/** Checks the saved note once more before removing it. Recycle Bin, so it can be restored. */
export async function removeIfStillEmpty(id: string): Promise<boolean> {
  try {
    const page = await api<PageFull>(`/api/pages/${id}`);
    if (page.is_pinned || !isBlankTitle(page.title) || !isEmptyContent(page.content.blocks)) return false;
    await api(`/api/pages/${id}`, { method: "DELETE" });
    return true;
  } catch {
    return false;
  }
}
