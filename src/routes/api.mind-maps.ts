import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

export const Route = createFileRoute("/api/mind-maps")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const api = await import("@/lib/server/api.server");
        return api.handle(async () => {
          const user = await api.requireUser(request);
          const rows = await api.db().mindMap.findMany({
            where: { userId: user.id, deletedAt: null }, select: api.mindMapMetaSelect, orderBy: { updatedAt: "desc" },
          });
          const { loadProfiles } = await import("@/lib/server/profiles.server");
          const second = new Set((await loadProfiles(user.id)).maps);
          return api.json(rows.map((r) => ({ ...api.mindMapMetaDto(r), profile: second.has(r.id) ? 2 : 1 })));
        });
      },
      // Create an empty map (one central topic) or, with `data`, an imported/duplicated map.
      POST: async ({ request }) => {
        const api = await import("@/lib/server/api.server");
        const { DocSchema, newDoc } = await import("@/lib/mindmap-doc");
        const Create = z.object({
          title: z.string().trim().min(1).max(200),
          data: DocSchema.optional(),
          profile: z.union([z.literal(1), z.literal(2)]).optional(),
        });
        return api.handle(async () => {
          const user = await api.requireUser(request);
          const b = Create.parse(await api.readJson(request));
          const doc = b.data ?? newDoc(b.title);
          const m = await api.db().mindMap.create({
            data: { userId: user.id, title: b.title, data: JSON.stringify(doc), nodeCount: doc.nodes.length, isLocked: false },
            select: api.mindMapMetaSelect,
          });
          if (b.profile === 2) {
            const { updateProfiles } = await import("@/lib/server/profiles.server");
            await updateProfiles(user.id, (s) => ({ ...s, maps: [...s.maps, m.id] }));
          }
          return api.json({ ...api.mindMapMetaDto(m), profile: b.profile ?? 1 }, { status: 201 });
        });
      },
    },
  },
});
