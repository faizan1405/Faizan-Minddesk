import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const Create = z.object({
  title: z.string().max(300).optional(),
  parent_id: z.string().uuid().nullable().optional(),
  project_id: z.string().uuid().nullable().optional(),
  profile: z.union([z.literal(1), z.literal(2)]).optional(),
});

export const Route = createFileRoute("/api/pages")({
  server: {
    handlers: {
      // Metadata plus a text preview for all of the user's pages; full content is fetched per page.
      GET: async ({ request }) => {
        const api = await import("@/lib/server/api.server");
        return api.handle(async () => {
          const user = await api.requireUser(request);
          const rows = await api.db().page.findMany({
            where: { userId: user.id, deletedAt: null }, select: { ...api.pageMetaSelect, content: true },
            orderBy: [{ position: "asc" }, { createdAt: "asc" }],
          });
          const { loadProfiles } = await import("@/lib/server/profiles.server");
          const { pageProfile } = await import("@/lib/profiles");
          const second = new Set((await loadProfiles(user.id)).pages);
          const parentOf = new Map(rows.map((r) => [r.id, r.parentId]));
          return api.json(rows.map((r) => ({ ...api.pageMetaDto(r), profile: pageProfile(r.id, parentOf, second) })));
        });
      },
      POST: async ({ request }) => {
        const api = await import("@/lib/server/api.server");
        const { emptyContent, ContentSchema } = await import("@/lib/page-content");
        const CreateWithContent = Create.extend({
          content: ContentSchema.optional(),
        });
        return api.handle(async () => {
          const user = await api.requireUser(request);
          const b = CreateWithContent.parse(await api.readJson(request));
          const prisma = api.db();
          let projectId = b.project_id ?? null;
          if (b.parent_id) {
            const parent = await prisma.page.findFirst({ where: { id: b.parent_id, userId: user.id, deletedAt: null }, select: { projectId: true } });
            if (!parent) throw new api.ApiError(404, "Parent page not found");
            if (b.project_id !== undefined && parent.projectId !== projectId)
              throw new api.ApiError(400, "Parent page belongs to a different project");
            projectId = parent.projectId;
          }
          if (projectId) {
            const proj = await prisma.project.findFirst({ where: { id: projectId, userId: user.id, deletedAt: null } });
            if (!proj) throw new api.ApiError(404, "Project not found");
          }
          const page = await prisma.page.create({
            data: {
              userId: user.id, projectId, parentId: b.parent_id ?? null, title: b.title?.trim() ?? "",
              content: JSON.stringify(b.content ?? emptyContent()), position: Date.now(),
            },
          });
          const { currentPageProfile, updateProfiles } = await import("@/lib/server/profiles.server");
          // A sub-note goes where its parent is; a new top-level note where the user is working.
          if (!b.parent_id && b.profile === 2)
            await updateProfiles(user.id, (s) => ({ ...s, pages: [...s.pages, page.id] }));
          const profile = b.parent_id ? await currentPageProfile(user.id, page.id) : (b.profile ?? 1);
          return api.json({ ...api.pageMetaDto(page), profile }, { status: 201 });
        });
      },
    },
  },
});
