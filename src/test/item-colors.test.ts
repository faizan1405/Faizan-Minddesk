import { beforeEach, describe, expect, it, vi } from "vitest";
import { autoColor, itemColor, readColors, setColor, PALETTE } from "@/lib/item-colors";

const store: { data: string | null } = { data: null };

vi.mock("@/lib/server/api.server", () => {
  const userSettings = {
    findUnique: async () => (store.data === null ? null : { data: store.data }),
    upsert: async (args: { update: { data: string } }) => {
      store.data = args.update.data;
    },
  };
  return {
    handle: (fn: () => Promise<Response>) => fn(),
    requireUser: async () => ({ id: "u1" }),
    readJson: (request: Request) => request.json(),
    json: (body: unknown) => Response.json(body),
    db: () => ({ userSettings, $transaction: (fn: (tx: unknown) => unknown) => fn({ userSettings }) }),
  };
});

type Handler = (args: { request: Request }) => Promise<Response>;

async function call(route: "colors" | "settings", body: unknown): Promise<unknown> {
  const mod = route === "colors" ? await import("@/routes/api.colors") : await import("@/routes/api.settings");
  const handlers = (mod.Route.options as unknown as { server: { handlers: Record<string, Handler> } }).server.handlers;
  const res = await handlers["PUT"]!({
    request: new Request("http://test.local/api", { method: "PUT", body: JSON.stringify(body) }),
  });
  return res.json();
}

describe("item colours", () => {
  it("gives a stable automatic colour and lets sub-notes follow their parent", () => {
    expect(autoColor("abc")).toBe(autoColor("abc"));
    expect(PALETTE.map((c) => c.key)).toContain(autoColor("abc"));
    const parents = new Map<string, string | null>([["child", "parent"], ["parent", null]]);
    expect(itemColor("child", {}, parents)).toBe(autoColor("parent"));
    expect(itemColor("child", { parent: "pink" }, parents)).toBe("pink");
    expect(itemColor("child", { parent: "pink", child: "#112233" }, parents)).toBe("#112233");
  });

  it("ignores anything that is not a colour and removes a colour on reset", () => {
    const colors = readColors(JSON.stringify({ colors: { pages: { a: "pink", b: "url(x)" } } }));
    expect(colors).toEqual({ pages: { a: "pink" }, maps: {} });
    expect(setColor(colors, "pages", "a", null).pages).toEqual({});
  });
});

describe("saving colours keeps the rest of the settings row", () => {
  beforeEach(() => {
    store.data = JSON.stringify({ theme: "light", accent: "violet", profile2: { pages: ["p2"], maps: [] } });
  });

  it("keeps theme and profiles when a colour is saved, and colours when the theme changes", async () => {
    await call("colors", { kind: "maps", id: "m1", color: "green" });
    expect(JSON.parse(store.data!)).toMatchObject({
      theme: "light",
      accent: "violet",
      profile2: { pages: ["p2"] },
      colors: { maps: { m1: "green" } },
    });

    await call("settings", { theme: "dark" });
    expect(JSON.parse(store.data!)).toMatchObject({
      theme: "dark",
      profile2: { pages: ["p2"] },
      colors: { maps: { m1: "green" } },
    });
  });
});
