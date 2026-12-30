// DEVELOPMENT-ONLY in-memory API used by Preview Mode (see src/lib/api-client.ts).
// Never imported by production builds. Data lives in memory and resets on page reload.
// It starts empty.
import { DocSchema, newDoc } from "@/lib/mindmap-doc";
import { emptyContent, parseContent } from "@/lib/page-content";
import { summarizeBlocks } from "@/lib/note-text";
import { DisplayName, SettingsPatch, parseSettings, type Settings } from "@/lib/settings-shared";
import { pageProfile, type Profile } from "@/lib/profiles";
import { setColor, type ColorKind, type ItemColors } from "@/lib/item-colors";

type Res = { status: number; data: unknown };
type Row = Record<string, unknown> & { id: string };

const now = () => new Date().toISOString();
const uid = () => crypto.randomUUID();
const ok = (data: unknown, status = 200): Res => ({ status, data });
const err = (status: number, error: string): Res => ({ status, data: { error } });

const PREVIEW_USER: {
  id: string;
  email: string;
  display_name: string | null;
  created_at: string | null;
  preview: true;
} = {
  id: "preview-user",
  email: "preview@minddesk.local",
  display_name: null,
  created_at: null,
  preview: true,
};
// Seeded from the cached appearance so a reload keeps the theme you were testing.
let previewSettings: Settings = parseSettings(
  (() => {
    try {
      return JSON.parse(localStorage.getItem("md_appearance") ?? "{}");
    } catch {
      return {};
    }
  })(),
);
let signedIn = true;

function loadSessionDb(): Partial<typeof db> | null {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem("md_preview_db");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      ...parsed,
      pageContent: new Map(parsed.pageContent || []),
      mapData: new Map(parsed.mapData || []),
      images: new Map(parsed.images || []),
      vaultAttachments: new Map(parsed.vaultAttachments || []),
    };
  } catch {
    return null;
  }
}

function saveSessionDb() {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    const serializable = {
      ...db,
      pageContent: Array.from(db.pageContent.entries()),
      mapData: Array.from(db.mapData.entries()),
      images: Array.from(db.images.entries()),
      vaultAttachments: Array.from(db.vaultAttachments.entries()),
    };
    window.sessionStorage.setItem("md_preview_db", JSON.stringify(serializable));
  } catch {
    // Ignore storage quota or disabled storage errors
  }
}

const db = {
  lists: [] as Row[],
  tasks: [] as Row[],
  projects: [] as Row[],
  pages: [] as Row[],
  pageContent: new Map<string, unknown>(),
  events: [] as Row[],
  categories: [] as Row[],
  activities: [] as Row[],
  exceptions: [] as Row[],
  focus: [] as Row[],
  maps: [] as Row[],
  mapData: new Map<string, unknown>(),
  habits: [] as Row[],
  routines: [] as Row[],
  images: new Map<string, unknown>(),
  vaultMeta: null as Record<string, unknown> | null,
  vaultEntries: [] as Row[],
  vaultDocuments: [] as Row[],
  vaultAttachments: new Map<string, { base64: string; iv: string }>(),
  colors: { pages: {}, maps: {} } as ItemColors,
};

const restored = loadSessionDb();
if (restored) {
  Object.assign(db, restored);
}

const touch = (r: Row, patch: Record<string, unknown>) => {
  for (const [k, v] of Object.entries(patch)) if (v !== undefined) r[k] = v;
  r["updated_at"] = now();
  return r;
};
const sortPos = (rows: Row[]) =>
  [...rows].sort((a, b) => (a["position"] as number) - (b["position"] as number));
const find = (rows: Row[], id: string) => rows.find((r) => r.id === id);
const remove = (rows: Row[], pred: (r: Row) => boolean) => {
  for (let i = rows.length - 1; i >= 0; i--) if (pred(rows[i]!)) rows.splice(i, 1);
};
function descendants(rows: Row[], id: string, key: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length; i++) for (const r of rows) if (r[key] === out[i]) out.push(r.id);
  return out;
}

function activityDto(a: Row) {
  return {
    ...a,
    exceptions: db.exceptions
      .filter((e) => e["activity_id"] === a.id)
      .map(({ activity_id: _a, ...e }) => e),
  };
}

/** Which profile a preview note is in (its own, or that of the note it sits inside). */
function previewProfile(id: string): Profile {
  const second = new Set(db.pages.filter((r) => r["profile2"]).map((r) => r.id));
  const parentOf = new Map(db.pages.map((r) => [r.id, (r["parent_id"] as string | null) ?? null]));
  return pageProfile(id, parentOf, second);
}

function handlePreviewRequest(
  method: string,
  rawPath: string,
  body?: Record<string, unknown>,
): Res {
  const url = new URL(rawPath, "http://preview.local");
  const p = url.pathname.split("/").filter(Boolean); // ["api", ...]
  const q = url.searchParams;
  const b = (body ?? {}) as Record<string, unknown>;
  const route = `${method} /${p
    .slice(1)
    .map((s, i) => (i > 0 && /[0-9a-f-]{36}|\d{4}-\d{2}-\d{2}|preview/.test(s) ? ":x" : s))
    .join("/")}`;

  // ---- auth ----
  if (route === "GET /auth/me") return ok({ user: signedIn ? PREVIEW_USER : null });
  if (route === "POST /auth/signup") return err(403, "Public signup is disabled.");
  if (route === "POST /auth/login") {
    signedIn = true;
    return ok({ user: PREVIEW_USER });
  }
  if (route === "POST /auth/logout") {
    signedIn = false;
    return ok({ ok: true });
  }
  if (!signedIn) return err(401, "Not signed in");

  // Vault paths are one segment deeper (/api/vault/documents/:id), so their id is the last one.
  const id = (p[1] === "vault" ? p[p.length - 1] : p[2]) ?? "";

  // ---- vault ----
  if (route === "GET /vault/meta") {
    if (!db.vaultMeta) {
      return ok({
        initialized: false,
        salt: null,
        wrapped_key: null,
        wrapped_key_iv: null,
        iterations: 3,
        memory_cost: 19456,
        parallelism: 1,
        version: 1,
      });
    }
    return ok({ initialized: true, ...db.vaultMeta });
  }
  if (route === "POST /vault/meta") {
    if (db.vaultMeta) return err(409, "Vault is already initialized.");
    db.vaultMeta = {
      salt: b["salt"],
      wrapped_key: b["wrapped_key"],
      wrapped_key_iv: b["wrapped_key_iv"],
      iterations: b["iterations"] ?? 3,
      memory_cost: b["memory_cost"] ?? 19456,
      parallelism: b["parallelism"] ?? 1,
      version: 1,
      created_at: now(),
      updated_at: now(),
    };
    return ok({ initialized: true, ...db.vaultMeta }, 201);
  }
  if (route === "POST /vault/password") {
    if (!db.vaultMeta) return err(404, "Vault not initialized.");
    const expected = b["expected_version"] as number | undefined;
    if (expected !== undefined && db.vaultMeta["version"] !== expected) {
      return err(409, "Conflict: Master password was changed from another session.");
    }
    db.vaultMeta["salt"] = b["salt"];
    db.vaultMeta["wrapped_key"] = b["wrapped_key"];
    db.vaultMeta["wrapped_key_iv"] = b["wrapped_key_iv"];
    db.vaultMeta["version"] = ((db.vaultMeta["version"] as number) || 1) + 1;
    db.vaultMeta["updated_at"] = now();
    return ok({ success: true, version: db.vaultMeta["version"] });
  }
  if (route === "GET /vault/entries") {
    return ok(db.vaultEntries);
  }
  if (route === "POST /vault/entries") {
    const r = {
      id: (b["id"] as string) || uid(),
      encrypted_data: b["encrypted_data"],
      iv: b["iv"],
      version: 1,
      created_at: now(),
      updated_at: now(),
    } as Row;
    db.vaultEntries.unshift(r);
    return ok(r, 201);
  }
  if (route === "PATCH /vault/entries/:x") {
    const e = find(db.vaultEntries, id);
    if (!e) return err(404, "Vault entry not found");
    const expected = b["expected_version"] as number | undefined;
    if (expected !== undefined && e["version"] !== expected) {
      return err(409, "Conflict: Entry has been modified elsewhere.");
    }
    touch(e, {
      encrypted_data: b["encrypted_data"],
      iv: b["iv"],
      version: ((e["version"] as number) || 1) + 1,
    });
    return ok(e);
  }
  if (route === "DELETE /vault/entries/:x") {
    remove(db.vaultEntries, (r) => r.id === id);
    return ok({ success: true, id });
  }
  if (route === "GET /vault/documents") {
    return ok(db.vaultDocuments);
  }
  if (route === "GET /vault/documents/:x") {
    const d = find(db.vaultDocuments, id);
    if (!d) return err(404, "Vault document not found");
    return ok(d);
  }
  if (route === "POST /vault/documents") {
    const r = {
      id: (b["id"] as string) || uid(),
      encrypted_data: b["encrypted_data"],
      iv: b["iv"],
      version: 1,
      created_at: now(),
      updated_at: now(),
      attachments: [],
    } as Row;
    db.vaultDocuments.unshift(r);
    return ok(r, 201);
  }
  if (route === "PATCH /vault/documents/:x") {
    const d = find(db.vaultDocuments, id);
    if (!d) return err(404, "Vault document not found");
    const expected = b["expected_version"] as number | undefined;
    if (expected !== undefined && d["version"] !== expected) {
      return err(409, "Conflict: Document has been modified elsewhere.");
    }
    // Safe post-commit obsolete attachment retirement
    const obsolete = (b["obsolete_attachment_ids"] as string[]) || [];
    for (const obsId of obsolete) {
      db.vaultAttachments.delete(obsId);
    }
    const currentAtts = (d["attachments"] as Array<{ id: string }>) || [];
    d["attachments"] = currentAtts.filter((a) => !obsolete.includes(a.id));

    touch(d, {
      encrypted_data: b["encrypted_data"],
      iv: b["iv"],
      version: ((d["version"] as number) || 1) + 1,
    });
    return ok(d);
  }
  if (route === "DELETE /vault/documents/:x") {
    const doc = find(db.vaultDocuments, id);
    if (doc) {
      const atts = (doc["attachments"] as Array<{ id: string }>) || [];
      for (const a of atts) db.vaultAttachments.delete(a.id);
    }
    remove(db.vaultDocuments, (r) => r.id === id);
    return ok({ success: true, id });
  }
  if (route === "DELETE /vault/documents/attachments/:x") {
    db.vaultAttachments.delete(id);
    for (const doc of db.vaultDocuments) {
      const atts = (doc["attachments"] as Array<{ id: string }>) || [];
      const filtered = atts.filter((a) => a.id !== id);
      if (filtered.length !== atts.length) {
        doc["attachments"] = filtered;
      }
    }
    return ok({ success: true, id });
  }
  if (route === "POST /vault/documents/upload") {
    const docId = b["document_id"] as string;
    const attId = b["attachment_id"] as string;
    const iv = b["iv"] as string;
    const base64 = (b["base64"] as string) || "";
    const doc = find(db.vaultDocuments, docId);
    if (!doc) return err(404, "Target document not found or access denied.");
    if (db.vaultAttachments.has(attId)) {
      return err(409, "Attachment file with this ID already exists.");
    }
    db.vaultAttachments.set(attId, { base64, iv });
    const atts = (doc["attachments"] as Array<Record<string, unknown>>) || [];
    atts.push({
      id: attId,
      encrypted_size: base64.length,
      iv,
      created_at: now(),
    });
    doc["attachments"] = atts;
    return ok({ id: attId, document_id: docId, encrypted_size: base64.length, iv }, 201);
  }
  if (route === "GET /vault/documents/files/:x") {
    const att = db.vaultAttachments.get(id);
    if (!att) return err(404, "Attachment not found");
    return ok(att);
  }

  // ---- settings & account (temporary; security actions are refused in Preview Mode) ----
  if (route === "GET /settings") return ok(previewSettings);
  if (route === "PUT /settings") {
    const r = SettingsPatch.safeParse(b);
    if (!r.success) return err(400, r.error.issues[0]?.message ?? "Invalid settings");
    previewSettings = parseSettings({ ...previewSettings, ...r.data });
    return ok(previewSettings);
  }
  if (route === "PATCH /auth/profile") {
    const r = DisplayName.safeParse(b["display_name"]);
    if (!r.success) return err(400, r.error.issues[0]?.message ?? "Invalid name");
    PREVIEW_USER.display_name = r.data;
    return ok({ user: PREVIEW_USER });
  }
  if (route === "POST /auth/password")
    return err(403, "Not available in Preview Mode — there is no real account here.");
  if (route === "GET /data/summary") {
    return ok({
      task_lists: db.lists.length,
      tasks: db.tasks.length,
      notes: db.pages.filter((x) => x["project_id"] === null).length,
      project_pages: db.pages.filter((x) => x["project_id"] !== null).length,
      projects: db.projects.length,
      events: db.events.length,
      plan_activities: db.activities.length,
      mind_maps: db.maps.length,
      habits: db.habits.length,
      routines: db.routines.length,
    });
  }
  if (route === "GET /data/export") {
    return ok({
      format: "minddesk-backup",
      version: 1,
      exported_at: now(),
      preview: true,
      notes: "Exported from Preview Mode: temporary data that was never stored in a database.",
      account: {
        email: PREVIEW_USER.email,
        display_name: PREVIEW_USER.display_name,
        created_at: null,
      },
      preferences: previewSettings,
      task_lists: db.lists,
      tasks: db.tasks,
      projects: db.projects,
      pages: db.pages.map((pg) => ({ ...pg, content: db.pageContent.get(pg.id) ?? null })),
      calendar_events: db.events,
      plan_categories: db.categories,
      plan_activities: db.activities.map(activityDto),
      focus_sessions: db.focus,
      mind_maps: db.maps.map((m) => ({ ...m, data: db.mapData.get(m.id) ?? null })),
      routines: db.routines,
      habits: db.habits,
      habit_completions: [],
    });
  }

  switch (route) {
    // ---- task lists ----
    case "GET /pages":
      return ok(
        sortPos(db.pages).map((pg) => ({
          ...pg,
          ...summarizeBlocks(parseContent(JSON.stringify(db.pageContent.get(pg.id) ?? null)).blocks),
          profile: previewProfile(pg.id),
        })),
      );
    case "POST /pages": {
      let projectId = (b["project_id"] as string | null | undefined) ?? null;
      if (b["parent_id"]) {
        const parent = find(db.pages, String(b["parent_id"]));
        if (!parent) return err(404, "Parent page not found");
        projectId = parent["project_id"] as string | null;
      }
      const r = {
        id: uid(),
        project_id: projectId,
        parent_id: b["parent_id"] ?? null,
        title: String(b["title"] ?? "").trim(),
        position: Date.now(),
        is_pinned: false,
        version: 1,
        created_at: now(),
        updated_at: now(),
      };
      const row = { ...r, profile2: !b["parent_id"] && b["profile"] === 2 };
      db.pages.push(row);
      db.pageContent.set(r.id, b["content"] ?? emptyContent());
      return ok({ ...row, profile: previewProfile(r.id) }, 201);
    }
    case "GET /pages/:x": {
      const r = find(db.pages, id);
      if (!r) return err(404, "Page not found");
      return ok({ ...r, content: db.pageContent.get(id) ?? emptyContent() });
    }
    case "PATCH /pages/:x": {
      const r = find(db.pages, id);
      if (!r) return err(404, "Page not found");
      if (b["content"]) {
        if (b["base_version"] !== r["version"])
          return {
            status: 409,
            data: { error: "This page was changed elsewhere.", version: r["version"] },
          };
        db.pageContent.set(id, b["content"]);
        r["version"] = (r["version"] as number) + 1;
      }
      const patchData: Record<string, unknown> = {};
      if (b["title"] !== undefined) patchData["title"] = b["title"];
      if (b["is_pinned"] !== undefined) patchData["is_pinned"] = Boolean(b["is_pinned"]);
      if (b["profile"] !== undefined && previewProfile(id) !== b["profile"]) {
        patchData["parent_id"] = null;
        patchData["profile2"] = b["profile"] === 2;
      }
      if (b["parent_id"] !== undefined) {
        const to = b["parent_id"] as string | null;
        if (to && descendants(db.pages, id, "parent_id").includes(to))
          return err(400, "A note can't be moved inside itself");
        patchData["parent_id"] = to;
        patchData["profile2"] = to === null && previewProfile(id) === 2;
      }
      return ok(touch(r, patchData));
    }
    case "DELETE /pages/:x": {
      if (!find(db.pages, id)) return err(404, "Page not found");
      const ids = new Set(descendants(db.pages, id, "parent_id"));
      remove(db.pages, (r) => ids.has(r.id));
      return ok({ ok: true });
    }
  }

  // ---- mind maps (same validation and version checks as the server) ----
  if (p[1] === "mind-maps") {
    const mid = p[2] ?? "";
    const meta = (m: Row) => ({ ...m, profile: m["profile"] === 2 ? 2 : 1 });
    if (!mid && method === "GET")
      return ok(
        [...db.maps]
          .sort((a, b) => String(b["updated_at"]).localeCompare(String(a["updated_at"])))
          .map(meta),
      );
    if (!mid && method === "POST") {
      const title = String(b["title"] ?? "").trim();
      if (!title) return err(400, "Title is required");
      const parsed =
        b["data"] === undefined
          ? { success: true as const, data: newDoc(title) }
          : DocSchema.safeParse(b["data"]);
      if (!parsed.success) return err(400, "Invalid input");
      const r = {
        id: uid(),
        title,
        node_count: parsed.data.nodes.length,
        is_pinned: false,
        profile: b["profile"] === 2 ? 2 : 1,
        version: 1,
        created_at: now(),
        updated_at: now(),
      } as Row;
      db.maps.push(r);
      db.mapData.set(r.id, parsed.data);
      return ok(meta(r), 201);
    }
    const m = find(db.maps, mid);
    if (!m) return err(404, "Mind map not found");
    if (method === "GET") return ok({ ...meta(m), data: db.mapData.get(mid) });
    if (method === "DELETE") {
      remove(db.maps, (r) => r.id === mid);
      db.mapData.delete(mid);
      return ok({ ok: true });
    }
    if (method === "PATCH") {
      if (b["data"] !== undefined) {
        const parsed = DocSchema.safeParse(b["data"]);
        if (!parsed.success) return err(400, "Invalid input");
        if (b["base_version"] !== m["version"])
          return {
            status: 409,
            data: { error: "This mind map was changed elsewhere.", version: m["version"] },
          };
        db.mapData.set(mid, parsed.data);
        touch(m, { version: (m["version"] as number) + 1, node_count: parsed.data.nodes.length });
      }
      const patchData: Record<string, unknown> = {};
      if (typeof b["title"] === "string" && (b["title"] as string).trim())
        patchData["title"] = (b["title"] as string).trim();
      if (b["is_pinned"] !== undefined) patchData["is_pinned"] = Boolean(b["is_pinned"]);
      if (b["is_locked"] !== undefined) patchData["is_locked"] = Boolean(b["is_locked"]);
      if (b["profile"] !== undefined) patchData["profile"] = b["profile"] === 2 ? 2 : 1;
      if (Object.keys(patchData).length > 0) touch(m, patchData);
      return ok(meta(m));
    }
  }

  // ---- colours of notes and mind maps ----
  if (route === "GET /colors") return ok(db.colors);
  if (route === "PUT /colors") {
    const b = body ?? {};
    db.colors = setColor(db.colors, b["kind"] as ColorKind, String(b["id"]), (b["color"] as string | null) ?? null);
    saveSessionDb();
    return ok(db.colors);
  }

  // ---- images ----
  if (p[1] === "images") {
    const imgId = p[2] ?? "";
    if (!imgId && method === "POST") {
      const id = uid();
      let fileName = "screenshot.png";
      let mimeType = "image/png";
      let dataUrl = "";
      let fileSize = 1024;
      if (b && typeof b === "object") {
        const bodyObj = b as Record<string, unknown>;
        if (typeof bodyObj["fileName"] === "string") fileName = bodyObj["fileName"];
        if (typeof bodyObj["mimeType"] === "string") mimeType = bodyObj["mimeType"];
        if (typeof bodyObj["dataUrl"] === "string") dataUrl = bodyObj["dataUrl"];
        if (typeof bodyObj["fileSize"] === "number") fileSize = bodyObj["fileSize"];
      }
      db.images.set(id, { dataUrl, mimeType, fileName, fileSize });
      saveSessionDb();
      return ok(
        {
          id,
          url: dataUrl || `/api/images/${id}`,
          fileName,
          fileSize,
          mimeType,
        },
        201,
      );
    }
    if (imgId && method === "GET") {
      const img = db.images.get(imgId);
      if (!img) return err(404, "Image not found");
      return ok({ id: imgId, ...img });
    }
  }

  return err(404, `Preview Mode has no handler for ${method} ${url.pathname}`);
}

export function previewRequest(
  method: string,
  rawPath: string,
  body?: Record<string, unknown>,
): Res {
  const result = handlePreviewRequest(method, rawPath, body);
  if (method !== "GET" && result.status < 400) {
    saveSessionDb();
  }
  return result;
}
