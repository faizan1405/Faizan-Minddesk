import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Background,
  BackgroundVariant,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  getNodesBounds,
  getViewportForBounds,
  useReactFlow,
  type Edge,
  type NodeChange,
  type OnNodeDrag,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  CornerDownRight,
  FileText,
  Keyboard,
  List,
  Loader2,
  Lock,
  LockOpen,
  Maximize,
  Minus,
  MoreHorizontal,
  Network,
  NotebookPen,
  Palette,
  Pencil,
  Pin,
  Plus,
  Redo2,
  Search,
  Trash2,
  Undo2,
  Columns2,
  X,
} from "lucide-react";
import { toPng, toSvg } from "html-to-image";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useIsMobile } from "@/hooks/use-mobile";
import { api, ApiRequestError } from "@/lib/api-client";
import type { MindMapFull, MindMapMeta } from "@/lib/mindmaps";
import type { PageMeta } from "@/lib/pages";
import { mindmapToPageContent } from "@/lib/mindmap-bridge";
import {
  EXPORT_FORMAT,
  LAYOUTS,
  LAYOUT_LABEL,
  MAP_COLORS,
  branchIds,
  childrenMap,
  estimateSize,
  hiddenIds,
  newId,
  rootOf,
  siblingSpot,
  tidy,
  type Layout,
  type MapDoc,
  type MapNode,
  type Size,
} from "@/lib/mindmap-doc";
import {
  addChildTopic,
  addSiblingTopic,
  moveInside,
  paintBranch,
  removeTopic,
  visualOrder,
} from "@/lib/mindmap-outline";
import { useSettings } from "@/hooks/use-settings";
import { resolveTheme } from "@/lib/prefs-runtime";
import { FloatingEdge, MapCtx, TopicNode, colorVar, fillFor, type TopicRFNode } from "./parts";
import { OutlineView } from "./OutlineView";
import { TopicBar, TopicButton } from "./TopicBar";
import { NodePanel, type NodeActions, type PanelTab } from "./NodePanel";
import { ExportMindMapDialog } from "./ExportMindMapDialog";
import { isIosApp } from "@/lib/ios-app";
import { versionOfOwnSave } from "@/lib/own-save";
import { cn } from "@/lib/utils";

const nodeTypes = { topic: TopicNode };
const edgeTypes = { floating: FloatingEdge };
const HISTORY_LIMIT = 100;
type Status = "saved" | "saving" | "error" | "conflict";
type View = "list" | "map" | "both";
const VIEW_KEY = "minddesk.mm-view";
const WIDE = "(min-width: 1024px)";
const readView = (): View => {
  try {
    const v = window.localStorage.getItem(VIEW_KEY);
    if (v === "list" || v === "map" || v === "both") return v;
  } catch {
    /* storage blocked */
  }
  return window.matchMedia?.(WIDE).matches ? "both" : "list";
};

export function MindMapEditor(props: { map: MindMapFull }) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

function Editor({ map }: { map: MindMapFull }) {
  const rf = useReactFlow();
  const isMobile = useIsMobile();
  const navigate = useNavigate();
  // The list and automatic layout follow the order topics are in on screen.
  const [doc, setDocState] = useState<MapDoc>(() => visualOrder(map.data));
  const docRef = useRef(doc);
  const [title, setTitle] = useState(map.title);
  const [isExportingNote, setIsExportingNote] = useState(false);
  const [isLocked, setIsLocked] = useState(Boolean(map.is_locked));
  const isLockedRef = useRef(isLocked);
  isLockedRef.current = isLocked;
  const [lockLoading, setLockLoading] = useState(false);
  const [isPinned, setIsPinned] = useState(Boolean(map.is_pinned));
  const [pinLoading, setPinLoading] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedLink, setSelectedLink] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [inspector, setInspector] = useState<PanelTab | null>(null);
  const theme = resolveTheme(useSettings().theme);
  const [chosenView, setChosenView] = useState<View>(readView);
  const [wide, setWide] = useState(() => !!window.matchMedia?.(WIDE).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(WIDE);
    if (!mq) return;
    const on = () => setWide(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  // Side by side needs a wide screen.
  const view: View = chosenView === "both" && !wide ? "list" : chosenView;
  const showList = view !== "map";
  const showMap = view !== "list";
  const changeView = (v: View) => {
    setChosenView(v);
    setEditingId(null);
    setInspector(null);
    try {
      window.localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* storage blocked */
    }
  };
  const [colorsOpen, setColorsOpen] = useState(false);
  // Positions are only rewritten once you change something, never just by opening a map.
  const edited = useRef(false);
  // Opening the inspector only moves the camera (never topics) so the selected topic stays visible beside it.
  useEffect(() => {
    if (!inspector || isMobile || !selectedId || !wrapRef.current) return;
    const el = wrapRef.current.querySelector<HTMLElement>(
      `.react-flow__node[data-id="${selectedId}"]`,
    );
    if (!el) return;
    const { x, zoom, y } = rf.getViewport();
    const box = wrapRef.current.getBoundingClientRect();
    const right = el.getBoundingClientRect().right - box.left;
    const limit = box.width - 312 - 24;
    if (right > limit) rf.setViewport({ x: x - (right - limit), y, zoom }, { duration: 200 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inspector !== null, selectedId]);
  useEffect(() => {
    const t = setTimeout(() => {
      rf.fitView({ padding: 0.25, duration: 250 });
    }, 120);
    return () => clearTimeout(t);
  }, [rf]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hit, setHit] = useState(0);
  const [, bump] = useState(0);
  // Beside the list you can't pan while typing, so keep the whole map in view.
  const fitCount = view === "both" ? doc.nodes.length : 0;
  useEffect(() => {
    if (!showMap) return;
    const t = setTimeout(() => void rf.fitView({ padding: 0.2, maxZoom: 1.1, duration: 200 }), 150);
    return () => clearTimeout(t);
  }, [rf, showMap, view, fitCount]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const pending = useRef("");
  // Mirrors editingId synchronously so keys typed right after Tab/Enter (before re-render) are buffered.
  const editingRef = useRef<string | null>(null);
  editingRef.current = editingId;

  // ---------- sizes measured by the canvas (fallback: estimate) ----------
  const sizes = useRef(new Map<string, Size>());
  const [sizeTick, setSizeTick] = useState(0);
  const sizeOf = useCallback((n: MapNode) => sizes.current.get(n.id) ?? estimateSize(n), []);

  // ---------- history ----------
  const past = useRef<MapDoc[]>([]);
  const future = useRef<MapDoc[]>([]);
  const lastKey = useRef<{ key: string; t: number } | null>(null);
  const pushHistory = (snapshot: MapDoc) => {
    past.current.push(snapshot);
    if (past.current.length > HISTORY_LIMIT) past.current.shift();
    future.current = [];
  };

  // ---------- autosave (one request in flight, version checked) ----------
  const [status, setStatus] = useState<Status>("saved");
  const version = useRef(map.version);
  const dirty = useRef(false);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflict = useRef(false);
  // Last save whose answer never arrived (e.g. the phone app was closed mid-save).
  const unanswered = useRef<MapDoc | null>(null);

  const flush = useCallback(async () => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current || !dirty.current || conflict.current) return;
    dirty.current = false;
    inFlight.current = true;
    setStatus("saving");
    const snapshot = docRef.current;
    try {
      const res = await api<MindMapMeta>(`/api/mind-maps/${map.id}`, {
        method: "PATCH",
        body: { data: snapshot, base_version: version.current },
      });
      version.current = res.version;
      unanswered.current = null;
      inFlight.current = false;
      if (dirty.current) void flush();
      else setStatus("saved");
    } catch (e) {
      inFlight.current = false;
      dirty.current = true;
      // Our own unanswered save may be what moved the version on; then nothing is in conflict.
      if (e instanceof ApiRequestError && e.status === 409 && unanswered.current) {
        const sent = unanswered.current;
        unanswered.current = null;
        inFlight.current = true;
        const own = await versionOfOwnSave<MindMapFull>(
          `/api/mind-maps/${map.id}`,
          sent,
          (m) => m.data,
        );
        inFlight.current = false;
        if (own !== null) {
          version.current = own;
          void flush();
          return;
        }
      }
      if (!(e instanceof ApiRequestError)) {
        unanswered.current = snapshot;
        // iPhone often fails the first request after waking up, so try again without a tap.
        if (isIosApp()) timer.current = setTimeout(() => void flush(), 4000);
      }
      if (e instanceof ApiRequestError && e.status === 409) {
        conflict.current = true;
        setStatus("conflict");
      } else if (e instanceof ApiRequestError && e.status === 423) {
        setIsLocked(true);
        isLockedRef.current = true;
        dirty.current = false;
        setStatus("saved");
        toast.error("This mind map is locked. Edits were not saved.");
      } else setStatus("error");
    }
  }, [map.id]);

  const toggleLock = async () => {
    if (lockLoading) return;
    const targetLocked = !isLocked;
    if (targetLocked && (dirty.current || timer.current)) {
      await flush();
      if (dirty.current || conflict.current) {
        toast.error("Please wait for pending changes to save before locking.");
        return;
      }
    }
    setLockLoading(true);
    try {
      const res = await api<MindMapMeta>(`/api/mind-maps/${map.id}`, {
        method: "PATCH",
        body: { is_locked: targetLocked },
      });
      setIsLocked(res.is_locked);
      isLockedRef.current = res.is_locked;
      if (res.is_locked) {
        setEditingId(null);
        setConnectFrom(null);
        if (inspector === "style" || inspector === "details") {
          setInspector(null);
        }
        toast.success("Mind map locked (read-only)");
      } else {
        toast.success("Mind map unlocked");
      }
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 423) {
        toast.error("Mind map is locked.");
      } else {
        toast.error("Failed to update lock state");
      }
    } finally {
      setLockLoading(false);
    }
  };

  const togglePin = async () => {
    if (pinLoading) return;
    const target = !isPinned;
    setPinLoading(true);
    try {
      await api<MindMapMeta>(`/api/mind-maps/${map.id}`, {
        method: "PATCH",
        body: { is_pinned: target },
      });
      setIsPinned(target);
      toast.success(target ? "Mind map pinned" : "Mind map unpinned");
    } catch {
      toast.error("Couldn't update pin status");
    } finally {
      setPinLoading(false);
    }
  };

  const setDoc = useCallback(
    (next: MapDoc) => {
      if (isLockedRef.current) return;
      docRef.current = next;
      setDocState(next);
      dirty.current = true;
      if (!inFlight.current && !conflict.current) setStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), 700);
    },
    [flush],
  );

  /** Change with undo support. Edits sharing `key` within 1.5s merge into one undo step (typing). */
  const commit = useCallback(
    (next: MapDoc, key?: string) => {
      if (isLockedRef.current) return;
      const now = Date.now();
      const merge = key && lastKey.current?.key === key && now - lastKey.current.t < 1500;
      if (!merge) pushHistory(docRef.current);
      lastKey.current = key ? { key, t: now } : null;
      setDoc(next);
      bump((x) => x + 1);
    },
    [setDoc],
  );

  /** Every change to topics goes through here: it re-arranges the map and keeps undo history. */
  const change = useCallback(
    (next: MapDoc, key?: string) => {
      if (isLockedRef.current) return;
      edited.current = true;
      commit(tidy(next, sizeOf), key);
    },
    [commit, sizeOf],
  );

  const undo = useCallback(() => {
    if (isLockedRef.current) return;
    const prev = past.current.pop();
    if (!prev) return;
    future.current.push(docRef.current);
    lastKey.current = null;
    setDoc(prev);
    bump((x) => x + 1);
  }, [setDoc]);
  const redo = useCallback(() => {
    if (isLockedRef.current) return;
    const next = future.current.pop();
    if (!next) return;
    past.current.push(docRef.current);
    lastKey.current = null;
    setDoc(next);
    bump((x) => x + 1);
  }, [setDoc]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty.current || inFlight.current) e.preventDefault();
    };
    // Phones never fire beforeunload when the app is swiped away: save on leaving, retry on coming back.
    const onVisibility = () => void flush();
    window.addEventListener("beforeunload", warn);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", warn);
      document.removeEventListener("visibilitychange", onVisibility);
      void flush();
    };
  }, [flush]);

  // ---------- derived ----------
  const kids = useMemo(() => childrenMap(doc.nodes), [doc.nodes]);
  const hidden = useMemo(() => hiddenIds(doc.nodes), [doc.nodes]);
  const byId = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc.nodes]);
  const root = rootOf(doc);
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q
      ? doc.nodes.filter(
          (n) => n.title.toLowerCase().includes(q) || n.notes.toLowerCase().includes(q),
        )
      : [];
  }, [doc.nodes, query]);
  const matchSet = useMemo(() => new Set(matches.map((m) => m.id)), [matches]);

  const rfNodes = useMemo<TopicRFNode[]>(
    () =>
      doc.nodes
        .filter((n) => !hidden.has(n.id))
        .map((n) => {
          const s = sizes.current.get(n.id);
          return {
            id: n.id,
            type: "topic",
            position: { x: n.x, y: n.y },
            selected: n.id === selectedId,
            draggable: !isLocked,
            ...(s ? { measured: { width: s.w, height: s.h } } : {}),
            data: {
              node: n,
              isRoot: n.parentId === null,
              childCount: kids.get(n.id)?.length ?? 0,
              hiddenCount: n.collapsed ? branchIds(doc.nodes, n.id, kids).length - 1 : 0,
              match: matchSet.has(n.id),
              drop: n.id === dropTarget,
              connecting: !!connectFrom,
              isLocked,
            },
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc.nodes, hidden, kids, selectedId, matchSet, dropTarget, connectFrom, sizeTick, isLocked],
  );

  const rfEdges = useMemo<Edge[]>(() => {
    const out: Edge[] = [];
    const branchColor = (n: MapNode) => {
      let cur: MapNode | undefined = n;
      while (cur && cur.color === "default" && cur.parentId) cur = byId.get(cur.parentId);
      return cur && cur.parentId !== null && cur.color !== "default"
        ? colorVar(cur.color)
        : undefined;
    };
    for (const n of doc.nodes)
      if (n.parentId && !hidden.has(n.id))
        out.push({
          id: `t-${n.id}`,
          source: n.parentId,
          target: n.id,
          type: "floating",
          selectable: false,
          focusable: false,
          data: { kind: "tree", color: branchColor(n) },
        });
    for (const l of doc.links)
      if (!hidden.has(l.source) && !hidden.has(l.target))
        out.push({
          id: l.id,
          source: l.source,
          target: l.target,
          type: "floating",
          selected: l.id === selectedLink,
          data: { kind: "link" },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: "var(--primary)",
            width: 16,
            height: 16,
          },
        });
    return out;
  }, [doc.nodes, doc.links, hidden, byId, selectedLink]);

  const dropRef = useRef<string | null>(null);
  const drag = useRef<{
    ids: Set<string>;
    moved: boolean;
    snapshot: MapDoc;
    historyPushed: boolean;
  } | null>(null);
  const onNodesChange = useCallback(
    (changes: NodeChange<TopicRFNode>[]) => {
      let changed = false;
      for (const c of changes)
        if (c.type === "dimensions" && c.dimensions) {
          const prev = sizes.current.get(c.id);
          if (!prev || prev.w !== c.dimensions.width || prev.h !== c.dimensions.height) {
            sizes.current.set(c.id, { w: c.dimensions.width, h: c.dimensions.height });
            changed = true;
          }
        }
      if (changed) {
        setSizeTick((x) => x + 1);
        if (edited.current && !drag.current && !isLockedRef.current) {
          const d = docRef.current;
          const next = tidy(d, sizeOf);
          const moved = next.nodes.some(
            (n, i) => Math.abs(n.x - d.nodes[i]!.x) > 0.5 || Math.abs(n.y - d.nodes[i]!.y) > 0.5,
          );
          if (moved) setDoc(next);
        }
      }
      const g = drag.current;
      for (const c of changes)
        if (c.type === "position" && c.position && g && !isLockedRef.current) {
          const d = docRef.current;
          const cur = d.nodes.find((n) => n.id === c.id);
          if (!cur) continue;
          const dx = c.position.x - cur.x,
            dy = c.position.y - cur.y;
          if (!dx && !dy) continue;
          if (!g.historyPushed) {
            pushHistory(g.snapshot);
            lastKey.current = null;
            g.historyPushed = true;
          }
          g.moved = true;
          setDoc({
            ...d,
            nodes: d.nodes.map((n) => (g.ids.has(n.id) ? { ...n, x: n.x + dx, y: n.y + dy } : n)),
          });
        }
    },
    [setDoc, sizeOf],
  );

  // ---------- operations ----------
  const select = (id: string | null) => {
    setSelectedId(id);
    setSelectedLink(null);
  };

  const startTopic = useCallback(
    (r: { doc: MapDoc; id: string }) => {
      change(r.doc);
      pending.current = "";
      editingRef.current = r.id;
      select(r.id);
      setEditingId(r.id);
      setColorsOpen(false);
      // Bring the new topic into view if it landed outside the screen.
      setTimeout(() => {
        const box = wrapRef.current?.getBoundingClientRect();
        const el = wrapRef.current?.querySelector(`.react-flow__node[data-id="${r.id}"]`);
        const at = el?.getBoundingClientRect();
        if (
          box &&
          at &&
          (at.left < box.left || at.right > box.right || at.top < box.top || at.bottom > box.bottom)
        )
          void rf.fitView({ padding: 0.2, maxZoom: 1.1, duration: 250 });
      }, 80);
    },
    [change, rf],
  );

  const addChild = useCallback(
    (parentId: string) => {
      if (isLockedRef.current) return;
      startTopic(addChildTopic(docRef.current, parentId));
    },
    [startTopic],
  );

  const addSibling = useCallback(
    (id: string) => {
      if (isLockedRef.current) return;
      startTopic(addSiblingTopic(docRef.current, id));
    },
    [startTopic],
  );

  const removeNode = useCallback(
    (id: string) => {
      const d = docRef.current;
      const next = removeTopic(d, id);
      if (!next || isLockedRef.current) return;
      const parentId = d.nodes.find((x) => x.id === id)!.parentId;
      change(next);
      select(parentId);
    },
    [change],
  );

  const duplicate = useCallback(
    (id: string) => {
      if (isLockedRef.current) return;
      const d = docRef.current;
      const n = d.nodes.find((x) => x.id === id);
      if (!n?.parentId) return;
      const ids = branchIds(d.nodes, id);
      const remap = new Map(ids.map((i) => [i, newId()]));
      const spot = siblingSpot(d, n, sizeOf, sizeOf(n));
      const dx = spot.x - n.x,
        dy = spot.y - n.y;
      const copies = ids.map((i) => {
        const o = d.nodes.find((x) => x.id === i)!;
        return {
          ...o,
          id: remap.get(i)!,
          parentId: i === id ? o.parentId : remap.get(o.parentId!)!,
          x: o.x + dx,
          y: o.y + dy,
        };
      });
      const links = d.links
        .filter((l) => remap.has(l.source) && remap.has(l.target))
        .map((l) => ({ id: newId(), source: remap.get(l.source)!, target: remap.get(l.target)! }));
      change({ ...d, nodes: [...d.nodes, ...copies], links: [...d.links, ...links] });
      select(remap.get(id)!);
    },
    [change, sizeOf],
  );

  const update = useCallback(
    (id: string, patch: Partial<MapNode>, key?: string) => {
      if (isLockedRef.current) return;
      const d = docRef.current;
      // The box changes size with its text, so forget the old measurement.
      if (patch.title !== undefined || patch.size !== undefined || patch.icon !== undefined)
        sizes.current.delete(id);
      change({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }, key);
    },
    [change],
  );

  const toggleCollapse = useCallback(
    (id: string) => {
      if (isLockedRef.current) return;
      const n = docRef.current.nodes.find((x) => x.id === id);
      if (!n) return;
      update(id, { collapsed: !n.collapsed });
    },
    [update],
  );

  const commitTitle = useCallback(
    (id: string, t: string) => {
      editingRef.current = null;
      setEditingId(null);
      if (isLockedRef.current) return;
      const n = docRef.current.nodes.find((x) => x.id === id);
      if (n && n.title !== t)
        update(id, { title: t || (n.parentId ? "New topic" : "Central topic") });
      wrapRef.current?.focus();
    },
    [update],
  );

  const setLayout = (l: Layout) => {
    if (isLockedRef.current) return;
    change({ ...docRef.current, layout: l });
    setTimeout(() => rf.fitView({ padding: 0.2, duration: 300 }), 50);
    toast.success(`Layout: ${LAYOUT_LABEL[l]}`, { action: { label: "Undo", onClick: undo } });
  };

  const addLink = (source: string, target: string) => {
    if (isLockedRef.current) return;
    const d = docRef.current;
    setConnectFrom(null);
    if (source === target) return;
    if (
      d.links.some(
        (l) =>
          (l.source === source && l.target === target) ||
          (l.source === target && l.target === source),
      )
    ) {
      toast("Those topics are already connected");
      return;
    }
    commit({ ...d, links: [...d.links, { id: newId(), source, target }] });
  };
  const removeLink = (id: string) => {
    if (isLockedRef.current) return;
    const d = docRef.current;
    commit({ ...d, links: d.links.filter((l) => l.id !== id) });
    setSelectedLink(null);
  };

  // ---------- drag: moves the whole branch (Alt/Option = only this topic); drop on a topic to reparent ----------
  const onNodeDragStart: OnNodeDrag<TopicRFNode> = (_e, node) => {
    if (isLockedRef.current) return;
    drag.current = {
      ids: new Set(branchIds(docRef.current.nodes, node.id)),
      moved: false,
      snapshot: docRef.current,
      historyPushed: false,
    };
    select(node.id);
  };
  const onNodeDrag: OnNodeDrag<TopicRFNode> = (e, node) => {
    if (isLockedRef.current) return;
    const g = drag.current;
    if (!g) return;
    const cur = docRef.current.nodes.find((n) => n.id === node.id);
    if (!cur?.parentId) return;
    // The drop target is the topic under the pointer (not just any overlap), excluding the dragged branch.
    const pt =
      "touches" in e
        ? ((e as TouchEvent).touches[0] ?? (e as TouchEvent).changedTouches[0])
        : (e as MouseEvent);
    const overId = pt
      ? document
          .elementsFromPoint(pt.clientX, pt.clientY)
          .map((el) => el.closest<HTMLElement>(".react-flow__node")?.dataset["id"])
          .find((id) => id && !g.ids.has(id))
      : undefined;
    const t = overId && overId !== cur.parentId ? overId : null;
    if (t !== dropRef.current) {
      dropRef.current = t;
      setDropTarget(t);
    }
  };
  const onNodeDragStop: OnNodeDrag<TopicRFNode> = (_e, node) => {
    const g = drag.current;
    drag.current = null;
    const target = dropRef.current;
    dropRef.current = null;
    setDropTarget(null);
    if (isLockedRef.current || !g || !g.moved) return;
    const d = docRef.current;
    const n = d.nodes.find((x) => x.id === node.id);
    if (!n?.parentId) {
      bump((x) => x + 1);
      return;
    }
    edited.current = true;
    if (target) {
      // Dropped on a topic: move the branch inside it (on the centre, keep the side you dropped it on).
      const moved = moveInside(d, n.id, target, target === rootOf(d).id ? n.x : undefined);
      if (!moved) {
        toast.error("A topic can't be moved inside its own branch");
        return;
      }
      setDoc(tidy(moved, sizeOf));
      const parent = moved.nodes.find((x) => x.id === target)!;
      toast.success(`Moved under "${parent.title || "topic"}"`, {
        action: { label: "Undo", onClick: undo },
      });
    } else {
      // Dropped on empty space: take the new order (and side), then tidy.
      setDoc(tidy(visualOrder(d), sizeOf));
    }
    bump((x) => x + 1);
  };

  // ---------- view ----------
  const focusNode = useCallback(
    (id: string) => {
      const n = docRef.current.nodes.find((x) => x.id === id);
      if (!n) return;
      const s = sizeOf(n);
      rf.setCenter(n.x + s.w / 2, n.y + s.h / 2, {
        zoom: Math.max(rf.getZoom(), 0.9),
        duration: 300,
      });
    },
    [rf, sizeOf],
  );
  const goToMatch = (i: number) => {
    if (!matches.length) return;
    const idx = ((i % matches.length) + matches.length) % matches.length;
    setHit(idx);
    const m = matches[idx]!;
    const d = docRef.current;
    if (hiddenIds(d.nodes).has(m.id)) {
      const anc = new Set<string>();
      let cur = d.nodes.find((x) => x.id === m.id)?.parentId ?? null;
      while (cur) {
        anc.add(cur);
        cur = d.nodes.find((x) => x.id === cur)?.parentId ?? null;
      }
      change({
        ...d,
        nodes: d.nodes.map((x) => (anc.has(x.id) && x.collapsed ? { ...x, collapsed: false } : x)),
      });
    }
    select(m.id);
    setTimeout(() => focusNode(m.id), 30);
  };
  // ---------- export ----------
  const download = (href: string, name: string) => {
    const a = document.createElement("a");
    a.href = href;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const fileBase =
    (title.trim() || "mind-map").replace(/[^\w\- ]+/g, "").slice(0, 60) || "mind-map";
  const exportJson = () => {
    const blob = new Blob(
      [JSON.stringify({ format: EXPORT_FORMAT, version: 1, title, map: docRef.current }, null, 2)],
      { type: "application/json" },
    );
    const url = URL.createObjectURL(blob);
    download(url, `${fileBase}.minddesk.json`);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const exportImage = async (kind: "png" | "svg") => {
    const el = wrapRef.current?.querySelector<HTMLElement>(".react-flow__viewport");
    if (!el) return;
    const bounds = getNodesBounds(rf.getNodes());
    const w = Math.min(4000, Math.max(400, bounds.width + 160)),
      h = Math.min(4000, Math.max(300, bounds.height + 160));
    const vp = getViewportForBounds(bounds, w, h, 0.1, 2, 0.05);
    const bg = getComputedStyle(wrapRef.current!).backgroundColor;
    const opts = {
      backgroundColor: bg,
      width: w,
      height: h,
      style: {
        width: `${w}px`,
        height: `${h}px`,
        transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})`,
      },
    };
    try {
      download(
        kind === "png" ? await toPng(el, { ...opts, pixelRatio: 2 }) : await toSvg(el, opts),
        `${fileBase}.${kind}`,
      );
    } catch {
      toast.error("Couldn't create the image");
    }
  };

  const handleExportAsNote = async () => {
    if (isExportingNote) return;
    setIsExportingNote(true);
    const toastId = toast.loading("Converting mind map to note...");
    try {
      if (editingId) {
        const el = document.querySelector<HTMLTextAreaElement>(".mm-node textarea");
        commitTitle(editingId, el?.value ?? "");
      }
      if (dirty.current || timer.current) {
        await flush();
      }
      const { title: noteTitle, content } = mindmapToPageContent(docRef.current, title);
      const pageRes = await api<PageMeta>("/api/pages", {
        method: "POST",
        body: { title: noteTitle, content },
      });
      toast.success("Mind map converted to Note", { id: toastId });
      navigate({ to: "/notes/$pageId", params: { pageId: pageRes.id } });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Conversion failed";
      toast.error(`Export failed: ${msg}`, { id: toastId });
    } finally {
      setIsExportingNote(false);
    }
  };

  /** Pictures are taken from the map, so show it first. */
  const withMap = (fn: () => void) => {
    if (showMap) return fn();
    changeView("map");
    setTimeout(fn, 600);
  };

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (isLockedRef.current) {
        // Locked mode: Only navigation/view shortcuts are permitted
        const mod = e.metaKey || e.ctrlKey;
        if (mod && e.key.toLowerCase() === "f") {
          e.preventDefault();
          document.getElementById("mm-search")?.focus();
          return;
        }
        if (e.key === "Escape") {
          select(null);
          setInspector(null);
          return;
        }
        return;
      }
      if (editingRef.current) {
        // The new topic's text box mounts a moment after Tab/Enter; buffer keys typed meanwhile.
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.key.length === 1) {
          e.preventDefault();
          pending.current += e.key;
        } else if (e.key === "Backspace") {
          e.preventDefault();
          pending.current = pending.current.slice(0, -1);
        } else if (e.key === "Enter" && pending.current && !pending.current.includes("\n")) {
          e.preventDefault();
          pending.current += "\n";
        }
        return;
      }
      if (document.querySelector("[role=dialog]")) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.key.toLowerCase() === "f") {
        e.preventDefault();
        document.getElementById("mm-search")?.focus();
        return;
      }
      if (e.key === "Escape") {
        setConnectFrom(null);
        select(null);
        return;
      }
      if (selectedLink && (e.key === "Delete" || e.key === "Backspace")) {
        e.preventDefault();
        removeLink(selectedLink);
        return;
      }
      // Topic shortcuts belong to the map; the list handles its own keys.
      if (!showMap || (t && t !== document.body && !wrapRef.current?.contains(t))) return;
      const sel = selectedId;
      if (!sel) return;
      if (e.key === "Tab") {
        e.preventDefault();
        addChild(sel);
      } else if (e.key === "Enter") {
        e.preventDefault();
        addSibling(sel);
      } else if (e.key === "F2" || e.key === " ") {
        e.preventDefault();
        setEditingId(sel);
      } else if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeNode(sel);
      } else if (mod && e.key.toLowerCase() === "d") {
        e.preventDefault();
        duplicate(sel);
      } else if (e.key === "." || e.key === "/") {
        e.preventDefault();
        toggleCollapse(sel);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const renameMap = async () => {
    if (isLockedRef.current) return;
    const t = title.trim();
    if (!t) {
      setTitle(map.title);
      return;
    }
    try {
      await api(`/api/mind-maps/${map.id}`, { method: "PATCH", body: { title: t } });
    } catch {
      toast.error("Couldn't rename mind map");
    }
  };

  const sel = selectedId ? byId.get(selectedId) : undefined;
  const actions: NodeActions | null = sel
    ? {
        update: (p, k) => update(sel.id, p, k),
        addChild: () => addChild(sel.id),
        addSibling: () => addSibling(sel.id),
        duplicate: () => duplicate(sel.id),
        remove: () => {
          removeNode(sel.id);
          setInspector(null);
        },
        toggleCollapse: () => toggleCollapse(sel.id),
        connect: () => {
          if (!showMap) changeView("map");
          setConnectFrom(sel.id);
          setInspector(null);
        },
      }
    : null;
  const ctx = useMemo(
    () => ({
      editingId,
      takePending: () => {
        const t = pending.current;
        pending.current = "";
        return t;
      },
      commitTitle,
      cancelEdit: () => setEditingId(null),
      toggleCollapse,
    }),
    [editingId, commitTitle, toggleCollapse],
  );

  return (
    <div className="ios-fill flex h-[calc(100dvh-8rem-env(safe-area-inset-bottom))] flex-col md:h-[calc(100dvh-3.5rem)]">
      {/* toolbar */}
      <div className="flex items-center gap-1 border-b bg-background px-1.5 py-1.5 md:px-3">
        <Button
          asChild
          variant="ghost"
          size="icon"
          className="shrink-0"
          aria-label="Back to mind maps"
        >
          <Link to="/mind-maps">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <Input
          value={title}
          maxLength={200}
          aria-label="Mind map name"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={renameMap}
          disabled={isLocked}
          readOnly={isLocked}
          onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
          className={cn(
            "h-9 min-w-0 flex-1 border-transparent bg-transparent px-2 font-medium shadow-none md:max-w-64",
            !isLocked ? "hover:border-border" : "cursor-default opacity-85",
          )}
        />
        {isLocked ? (
          <button
            type="button"
            onClick={toggleLock}
            disabled={lockLoading}
            aria-label="Unlock Mind Map"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-600 dark:text-amber-400"
          >
            <Lock className="h-3 w-3" /> Locked
          </button>
        ) : (
          <span className="shrink-0">
            <SaveBadge
              status={status}
              onRetry={() => {
                setStatus("saving");
                void flush();
              }}
            />
          </span>
        )}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 md:gap-1">
          <div role="group" aria-label="View" className="flex rounded-lg border p-0.5">
            {(
              [
                ["list", "List", List],
                ["both", "Both", Columns2],
                ["map", "Map", Network],
              ] as const
            )
              .filter(([v]) => v !== "both" || wide)
              .map(([v, label, Icon]) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={view === v}
                  aria-label={`${label} view`}
                  onClick={() => changeView(v)}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors",
                    view === v
                      ? "bg-primary text-primary-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">{label}</span>
                </button>
              ))}
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="hidden h-9 w-9 sm:inline-flex"
            title="Undo (Ctrl/⌘+Z)"
            aria-label="Undo"
            onClick={undo}
            disabled={isLocked || !past.current.length}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden h-9 w-9 sm:inline-flex"
            title="Redo (Ctrl/⌘+Shift+Z)"
            aria-label="Redo"
            onClick={redo}
            disabled={isLocked || !future.current.length}
          >
            <Redo2 className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 sm:hidden"
            aria-label="Undo"
            onClick={undo}
            disabled={isLocked || !past.current.length}
          >
            <Undo2 className="h-4 w-4" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-9 w-9" aria-label="Map options">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="max-h-[75dvh] w-60 overflow-y-auto">
              <DropdownMenuItem
                className="sm:hidden"
                disabled={isLocked || !future.current.length}
                onSelect={redo}
              >
                <Redo2 className="mr-2 h-4 w-4" /> Redo
              </DropdownMenuItem>
              <DropdownMenuItem disabled={lockLoading} onSelect={() => void toggleLock()}>
                {isLocked ? (
                  <LockOpen className="mr-2 h-4 w-4" />
                ) : (
                  <Lock className="mr-2 h-4 w-4" />
                )}
                {isLocked ? "Unlock Mind Map" : "Lock (read only)"}
              </DropdownMenuItem>
              <DropdownMenuItem disabled={pinLoading} onSelect={() => void togglePin()}>
                <Pin className={cn("mr-2 h-4 w-4", isPinned && "rotate-45 text-primary")} />
                {isPinned ? "Unpin Mind Map" : "Pin Mind Map"}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs text-muted-foreground">
                Shape of the map
              </DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={doc.layout}
                onValueChange={(v) => setLayout(v as Layout)}
              >
                {LAYOUTS.map((l) => (
                  <DropdownMenuRadioItem key={l} value={l} disabled={isLocked}>
                    {LAYOUT_LABEL[l]}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={handleExportAsNote} disabled={isExportingNote}>
                <NotebookPen className="mr-2 h-4 w-4 text-primary" /> Export as Note
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => withMap(() => setPdfDialogOpen(true))}>
                <FileText className="mr-2 h-4 w-4 text-primary" /> PDF (.pdf)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => withMap(() => void exportImage("png"))}>
                Image (.png)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => withMap(() => void exportImage("svg"))}>
                Image (.svg)
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={exportJson}>Full backup (.json)</DropdownMenuItem>
              <DropdownMenuSeparator className="hidden md:block" />
              <DropdownMenuItem className="hidden md:flex" onSelect={() => setHelpOpen(true)}>
                <Keyboard className="mr-2 h-4 w-4" /> Shortcuts & tips
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {status === "conflict" && (
        <div className="flex items-center gap-3 border-b bg-destructive/10 px-4 py-2 text-sm">
          <AlertCircle className="h-4 w-4 text-destructive" />
          <span className="flex-1">
            This mind map was changed on another device. Your latest edits here were not saved.
          </span>
          <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
            Reload
          </Button>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        {showList && (
          <div
            className={cn(
              "min-h-0",
              showMap ? "w-[340px] shrink-0 border-r xl:w-[420px]" : "min-w-0 flex-1",
            )}
          >
            <OutlineView
              doc={doc}
              selectedId={selectedId}
              readOnly={isLocked}
              visible={showList}
              actionBar={!showMap}
              onSelect={select}
              onChange={change}
              onTitle={(id, t) => update(id, { title: t }, `title:${id}`)}
              onToggle={toggleCollapse}
              onUndo={undo}
              onRedo={redo}
            />
          </div>
        )}
        {/* The map stays mounted (and measured) behind the list so pictures and sizes are ready. */}
        <div
          ref={wrapRef}
          tabIndex={-1}
          inert={!showMap}
          className={cn(
            "overflow-hidden touch-none overscroll-none bg-[var(--mm-canvas)] outline-none",
            showMap
              ? "relative min-w-0 flex-1"
              : "pointer-events-none absolute inset-0 -z-10 opacity-0",
          )}
        >
          <MapCtx.Provider value={ctx}>
            <ReactFlow
              className="mm-canvas"
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              colorMode={theme}
              onNodesChange={onNodesChange}
              onNodeClick={(_e, n) => {
                if (connectFrom && !isLocked) addLink(connectFrom, n.id);
                // A second tap on the selected topic renames it.
                else if (n.id === selectedId && !isLocked) setEditingId(n.id);
                else {
                  select(n.id);
                  setColorsOpen(false);
                }
              }}
              onNodeDoubleClick={(_e, n) => {
                select(n.id);
                if (!isLocked) setEditingId(n.id);
                else setInspector("content");
              }}
              onEdgeClick={(_e, ed) => {
                if (!ed.id.startsWith("t-")) {
                  setSelectedLink(ed.id);
                  setSelectedId(null);
                }
              }}
              onPaneClick={() => {
                select(null);
                setConnectFrom(null);
                setInspector(null);
                setColorsOpen(false);
              }}
              onNodeDragStart={onNodeDragStart}
              onNodeDrag={onNodeDrag}
              onNodeDragStop={onNodeDragStop}
              nodesDraggable={!isLocked}
              nodesConnectable={false}
              elementsSelectable={false}
              selectNodesOnDrag={false}
              nodeDragThreshold={4}
              zoomOnDoubleClick={false}
              deleteKeyCode={null}
              selectionKeyCode={null}
              multiSelectionKeyCode={null}
              minZoom={0.15}
              maxZoom={2.5}
              fitView
              fitViewOptions={{ padding: 0.25, maxZoom: 1.1, minZoom: 0.35 }}
              proOptions={{ hideAttribution: true }}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={24}
                size={1.1}
                color="var(--mm-dot)"
                bgColor="var(--mm-canvas)"
              />
            </ReactFlow>
          </MapCtx.Provider>

          {/* search */}
          <div className="absolute left-3 top-3 flex items-center gap-1 rounded-full border bg-card/95 py-1 pl-3 pr-1 shadow-sm backdrop-blur">
            <Search className="h-4 w-4 text-muted-foreground" />
            <input
              id="mm-search"
              value={query}
              placeholder="Search topics"
              aria-label="Search topics"
              onChange={(e) => {
                setQuery(e.target.value);
                setHit(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  goToMatch(
                    e.shiftKey
                      ? hit - 1
                      : matches.length && selectedId === matches[hit]?.id
                        ? hit + 1
                        : hit,
                  );
                }
                if (e.key === "Escape") setQuery("");
              }}
              className="w-28 bg-transparent text-sm outline-none placeholder:text-muted-foreground sm:w-40"
            />
            {query && (
              <>
                <span className="px-1 text-xs tabular-nums text-muted-foreground">
                  {matches.length ? `${hit + 1}/${matches.length}` : "0"}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Previous result"
                  onClick={() => goToMatch(hit - 1)}
                  disabled={!matches.length}
                >
                  <ChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Next result"
                  onClick={() => goToMatch(hit + 1)}
                  disabled={!matches.length}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label="Clear search"
                  onClick={() => setQuery("")}
                >
                  <X className="h-4 w-4" />
                </Button>
              </>
            )}
          </div>

          {/* view controls */}
          <div className="absolute right-3 top-3 flex flex-col overflow-hidden rounded-xl border bg-card/95 shadow-sm backdrop-blur">
            <Button
              variant="ghost"
              size="icon"
              className="rounded-none"
              title="Zoom in"
              aria-label="Zoom in"
              onClick={() => rf.zoomIn({ duration: 200 })}
            >
              <Plus className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-none"
              title="Zoom out"
              aria-label="Zoom out"
              onClick={() => rf.zoomOut({ duration: 200 })}
            >
              <Minus className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="rounded-none"
              title="Fit to screen"
              aria-label="Fit to screen"
              onClick={() => rf.fitView({ padding: 0.2, duration: 300 })}
            >
              <Maximize className="h-4 w-4" />
            </Button>
          </div>

          {connectFrom && (
            <div className="absolute left-1/2 top-16 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-4 py-2 text-sm shadow-lg">
              Tap another topic to connect it
              <Button
                size="sm"
                variant="ghost"
                className="h-7"
                onClick={() => setConnectFrom(null)}
              >
                Cancel
              </Button>
            </div>
          )}

          {selectedLink && (
            <div className="absolute bottom-20 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover px-3 py-1.5 text-sm shadow-lg">
              Connection selected
              {!isLocked && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 gap-1.5 text-destructive hover:text-destructive"
                  onClick={() => removeLink(selectedLink)}
                >
                  <Trash2 className="h-4 w-4" />
                  Remove
                </Button>
              )}
            </div>
          )}

          {/* desktop inspector — closed by default, opened from the toolbar */}
          {!isMobile && sel && actions && inspector && !connectFrom && (
            <div className="mm-fade-in absolute bottom-3 right-3 top-3 z-10 w-[296px] overflow-y-auto rounded-2xl border bg-card/95 p-4 shadow-xl backdrop-blur">
              <NodePanel
                node={sel}
                isRoot={!sel.parentId}
                childCount={kids.get(sel.id)?.length ?? 0}
                actions={actions}
                tab={inspector}
                onTab={setInspector}
                onClose={() => setInspector(null)}
                readOnly={isLocked}
              />
            </div>
          )}

          {/* bottom bar: the same big buttons on phones and computers */}
          {showMap && !connectFrom && !editingId && !selectedLink && !(inspector && !isMobile) && (
            <div className="mm-fade-in absolute inset-x-2 bottom-[max(0.5rem,env(safe-area-inset-bottom))] mx-auto max-w-md">
              {colorsOpen && sel && !isLocked && (
                <div
                  role="group"
                  aria-label="Topic color"
                  className="mb-1.5 flex justify-around rounded-2xl border bg-popover p-2 shadow-lg"
                >
                  {MAP_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Color ${c}`}
                      onClick={() => {
                        change(paintBranch(docRef.current, sel.id, c));
                        setColorsOpen(false);
                      }}
                      className={cn(
                        "h-8 w-8 rounded-full border-2",
                        sel.color === c && "ring-2 ring-primary ring-offset-2 ring-offset-popover",
                      )}
                      style={{
                        background: fillFor(c),
                        borderColor: c === "default" ? "var(--border)" : colorVar(c),
                      }}
                    />
                  ))}
                </div>
              )}
              {isLocked ? (
                sel && (
                  <div className="flex justify-center">
                    <Button
                      variant="secondary"
                      className="gap-1.5 border shadow-md"
                      onClick={() => setInspector("content")}
                    >
                      <FileText className="h-4 w-4" /> View notes & details
                    </Button>
                  </div>
                )
              ) : sel && actions ? (
                <TopicBar label="Topic actions" className="rounded-2xl border shadow-lg">
                  <TopicButton
                    label="Add sub-topic"
                    text="Sub-topic"
                    tone="primary"
                    onClick={actions.addChild}
                  >
                    <CornerDownRight className="h-4 w-4" />
                  </TopicButton>
                  <TopicButton
                    label="Add topic"
                    text="Same level"
                    tone="primary"
                    onClick={actions.addSibling}
                  >
                    <Plus className="h-4 w-4" />
                  </TopicButton>
                  <TopicButton label="Rename" text="Rename" onClick={() => setEditingId(sel.id)}>
                    <Pencil className="h-4 w-4" />
                  </TopicButton>
                  <TopicButton label="Color" text="Color" onClick={() => setColorsOpen((o) => !o)}>
                    <Palette className="h-4 w-4" />
                  </TopicButton>
                  <TopicButton
                    label="Delete topic"
                    text="Delete"
                    tone="danger"
                    disabled={!sel.parentId}
                    onClick={actions.remove}
                  >
                    <Trash2 className="h-4 w-4" />
                  </TopicButton>
                  <TopicButton label="More" text="More" onClick={() => setInspector("content")}>
                    <MoreHorizontal className="h-4 w-4" />
                  </TopicButton>
                </TopicBar>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <span className="rounded-full bg-popover/90 px-3 py-1 text-xs text-muted-foreground">
                    Tap a topic to add under it
                  </span>
                  <Button
                    className="gap-1.5 rounded-full shadow-lg"
                    onClick={() => addChild(root.id)}
                  >
                    <Plus className="h-4 w-4" /> Add main topic
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {isMobile && (
        <Sheet open={!!inspector && !!sel} onOpenChange={(o) => !o && setInspector(null)}>
          <SheetContent side="bottom" className="max-h-[80dvh] overflow-y-auto rounded-t-2xl">
            <SheetHeader className="mb-2 p-0">
              <SheetTitle className="text-sm">{sel?.title || "Topic"}</SheetTitle>
            </SheetHeader>
            {sel && actions && inspector && (
              <NodePanel
                node={sel}
                isRoot={!sel.parentId}
                childCount={kids.get(sel.id)?.length ?? 0}
                actions={actions}
                tab={inspector}
                onTab={setInspector}
                readOnly={isLocked}
              />
            )}
          </SheetContent>
        </Sheet>
      )}

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle>Shortcuts & tips</DialogTitle>
          </DialogHeader>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
            {[
              ["Tab", "Add child topic"],
              ["Enter", "Add sibling topic"],
              ["F2 / Space / double-click", "Edit title"],
              ["Delete / Backspace", "Delete topic (or selected connection)"],
              ["Ctrl/⌘ + D", "Duplicate branch"],
              [". or /", "Collapse / expand branch"],
              ["Ctrl/⌘ + Z", "Undo"],
              ["Ctrl/⌘ + Shift + Z, Ctrl + Y", "Redo"],
              ["Ctrl/⌘ + F", "Search topics"],
              ["Esc", "Deselect / cancel"],
              ["Shift + Tab (list)", "Move a topic one level out"],
              ["Drag on the map", "Reorder topics or switch sides"],
              ["Drop onto a topic", "Move branch under that topic"],
            ].map(([k, v]) => (
              <div key={k} className="contents">
                <dt>
                  <kbd className="rounded border bg-muted px-1.5 py-0.5 text-xs">{k}</kbd>
                </dt>
                <dd className="text-muted-foreground">{v}</dd>
              </div>
            ))}
          </dl>
        </DialogContent>
      </Dialog>

      <ExportMindMapDialog
        open={pdfDialogOpen}
        onOpenChange={setPdfDialogOpen}
        viewportElement={
          wrapRef.current?.querySelector<HTMLElement>(".react-flow__viewport") ?? null
        }
        nodes={rf.getNodes()}
        title={title}
        canvasBgColor={
          wrapRef.current ? getComputedStyle(wrapRef.current).backgroundColor : undefined
        }
        onBeforeExport={() => {
          if (editingId) {
            const el = document.querySelector<HTMLTextAreaElement>(".mm-node textarea");
            commitTitle(editingId, el?.value ?? "");
          }
          setSelectedId(null);
        }}
      />
    </div>
  );
}

function SaveBadge({ status, onRetry }: { status: Status; onRetry: () => void }) {
  if (status === "saving")
    return (
      <span className="flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" />
        <span className="max-sm:sr-only">Saving…</span>
      </span>
    );
  if (status === "error")
    return (
      <button
        type="button"
        onClick={onRetry}
        className="flex items-center gap-1 text-xs text-destructive"
      >
        <AlertCircle className="h-3.5 w-3.5" />
        Failed to save — Retry
      </button>
    );
  if (status === "conflict")
    return (
      <span className="flex items-center gap-1 text-xs text-destructive">
        <AlertCircle className="h-3.5 w-3.5" />
        Not saved
      </span>
    );
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground">
      <Check className="h-3 w-3" />
      <span className="max-sm:sr-only">Saved</span>
    </span>
  );
}
