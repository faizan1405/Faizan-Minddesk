<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

# AGENTS.md

- Production target is self-hosted Node.js on Hostinger with MySQL; never add Lovable Cloud/Supabase or other managed backends as runtime dependencies — owner requires full self-hosting.
- Backend = TanStack server routes under `src/routes/api.*` (REST, JSON) using Prisma (`prisma/schema.prisma`, MySQL); helpers in `src/lib/server/api.server.ts`, loaded via dynamic import inside handlers — keeps server code out of the client bundle.
- Auth is app-owned: scrypt password hashes, random session token in HTTP-only `md_session` cookie, hashed in the `sessions` table — no external auth provider.
- Frontend talks to the API only through `src/lib/api-client.ts`; task hooks live in `src/lib/tasks.ts`, auth in `src/hooks/use-auth.tsx` — single source of truth is MySQL, no local storage of data.
- Schema changes: edit `prisma/schema.prisma` and add a new folder under `prisma/migrations/` with the SQL; deploy with `prisma migrate deploy`.
- Hostinger build: `npm run build:hostinger` (Nitro `node-server` preset) then `npm start` — the Lovable sandbox ignores NITRO_PRESET, so this only applies outside Lovable.
- Signed-in pages live under the `_authenticated` pathless layout, which checks `/api/auth/me` and renders the sidebar shell.
- Notes and project pages share one `pages` table (`project_id` null = personal note); content is JSON text `{blocks:[{id,type:p|check|number|bullet,text,checked?}]}` validated by `src/lib/page-content.ts` — one simple editor for both.
- Page content saves use optimistic concurrency (`base_version` → 409 on stale) and the editor keeps one save in flight with debounce — prevents out-of-order overwrites.
- Tasks use `parent_id` for subtasks, `position` for ordering and `recurrence_rule` reserved for recurrence — so drag-and-drop and recurring tasks need no schema change.
- The app is dark-first: `:root` and `.dark` share the same tokens in `src/styles.css`.
- Calendar events (`events` table) store timed events as UTC instants and all-day events as dates at 00:00 UTC (end inclusive); recurrence is one RRULE per series expanded client-side in `src/lib/calendar.ts` — no per-occurrence rows, no tz shifts for all-day.
- Preview Mode (no-login UI testing) is client-only: `src/lib/api-client.ts` routes requests to the in-memory `src/lib/preview/adapter.ts` only when `import.meta.env.DEV` and `/api/health` reports no database — production builds strip it, server auth is never bypassed. New API endpoints need a matching handler in the adapter.
- Plan Your Day stores wall-clock minutes per local day (`end <= start` = overnight), routines as a weekday bitmask on one row, and per-day changes in `plan_activity_exceptions`; shared logic in `src/lib/plan-shared.ts`.
- Mind maps store each map as one validated JSON document (`mind_maps.data`: layout, nodes with x/y, custom links) saved whole with `base_version` → 409; shared rules/layout in `src/lib/mindmap-doc.ts`, list-view operations in `src/lib/mindmap-outline.ts` — atomic saves. Positions are automatic (`tidy`) and only rewritten after the user changes something, never just by opening a map. Node array order is the sibling order.
- Habits & Routines were removed from the UI and API. Their Prisma tables stay, and export, delete and trash handling still cover them; no migration may drop them — the data belongs to the user.
- Below the `md` breakpoint the global nav is `src/components/app/MobileBottomNav.tsx` (4 tabs; route grouping in `navGroupFor`) and the sidebar trigger is hidden; desktop keeps the sidebar — one primary nav per breakpoint.
- User preferences are one JSON document per user in `user_settings`; only `theme` and `accent` are used (`src/lib/settings-shared.ts`, unknown keys are ignored, default theme is dark). Applied by `src/hooks/use-settings.tsx` and `src/lib/prefs-runtime.ts`; localStorage only caches appearance to avoid a theme flash.
- The iPhone Home Screen app is scoped to `html.ios-app` (set by `src/lib/ios-app.ts` before first paint): styles in `src/ios-app.css`, behaviour in `src/components/app/IosAppShell.tsx`, service worker in `public/sw.js`, which never stores `/api/` answers or page HTML.
- Tasks, Analytics and Plan Your Day screens (and earlier Projects, Calendar, Templates) were removed at the owner's request, so older lines above about them are history; keep their Prisma tables, data export, delete and recycle-bin handling so stored records stay safe, and add no migration that drops them.
- The note editor is raw ProseMirror with a flat one-line-per-block schema (`src/lib/note-editor/`), so select-all covers the whole note; the saved `{blocks:[…]}` JSON is unchanged and `convert.ts` must round-trip it without loss (`src/test/note-convert.test.ts`).
- Notes and mind maps have two profiles. Only the ids in Profile 2 are stored, in `user_settings.data.profile2` (no schema change); everything else is Profile 1, sub-notes follow their parent, and `/api/settings` must keep that key. The active profile is a per-device choice (`src/lib/profile.ts`).
- Blank untitled notes move to the Recycle Bin (`src/lib/empty-notes.ts`), never a permanent delete. There is no "delete workspace data" button or endpoint at the owner's request.
- Note and mind map colours: only the user-picked ones are stored, in `user_settings.data.colors` (`src/lib/item-colors.ts`, `/api/colors`); everything else gets an automatic colour from its id. Every writer of that settings row must keep both `profile2` and `colors`. The Private Vault screens are presentation only — encryption stays in `VaultContext`, `vault-crypto` and the vault API.
