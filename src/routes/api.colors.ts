import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/colors")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const api = await import("@/lib/server/api.server");
        const { readColors } = await import("@/lib/item-colors");
        return api.handle(async () => {
          const user = await api.requireUser(request);
          const row = await api.db().userSettings.findUnique({ where: { userId: user.id } });
          return api.json(readColors(row?.data));
        });
      },
      // One colour at a time; null goes back to the automatic one.
      PUT: async ({ request }) => {
        const api = await import("@/lib/server/api.server");
        const { z } = await import("zod");
        const { COLOR_VALUE, colorsField, readColors, setColor } = await import("@/lib/item-colors");
        const { readProfileStore, withProfileStore } = await import("@/lib/profiles");
        const { parseSettings } = await import("@/lib/settings-shared");
        return api.handle(async () => {
          const user = await api.requireUser(request);
          const b = z
            .object({
              kind: z.enum(["pages", "maps"]),
              id: z.string().min(1).max(64),
              color: z.string().regex(COLOR_VALUE).nullable(),
            })
            .parse(await api.readJson(request));
          const next = await api.db().$transaction(async (tx) => {
            const row = await tx.userSettings.findUnique({ where: { userId: user.id } });
            const colors = setColor(readColors(row?.data), b.kind, b.id, b.color);
            // Theme and profiles live in the same row: keep them.
            const data = withProfileStore(
              { ...parseSettings(row?.data ?? {}), ...colorsField(colors) },
              readProfileStore(row?.data),
            );
            await tx.userSettings.upsert({ where: { userId: user.id }, create: { userId: user.id, data }, update: { data } });
            return colors;
          });
          return api.json(next);
        });
      },
    },
  },
});
