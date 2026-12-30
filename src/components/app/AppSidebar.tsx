import { Link, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { displayNameOf, initialsOf } from "@/hooks/use-auth";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  NotebookPen, Network,
  Settings, LogOut, ChevronRight, Trash2, Pin, ShieldCheck,
} from "lucide-react";
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel,
  SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/use-auth";
import { pageTitle, usePages } from "@/lib/pages";
import { useMindMaps } from "@/lib/mindmaps";
import { inProfile, useProfile } from "@/lib/profile";
import { cssColor } from "@/lib/item-colors";
import { useItemColors } from "@/lib/use-item-colors";
import { Logo } from "./Logo";

const workspace = [
  { title: "Notes", url: "/notes", icon: NotebookPen },
  { title: "Mind Maps", url: "/mind-maps", icon: Network },
  { title: "My Private Vault", url: "/vault", icon: ShieldCheck },
  { title: "Recycle Bin", url: "/trash", icon: Trash2 },
] as const;

export function AppSidebar() {
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const path = useRouterState({ select: (r) => r.location.pathname });
  const { user, signOut } = useAuth();
  const { data: pages } = usePages();
  const { data: mindMaps } = useMindMaps();

  const profile = useProfile();
  const noteColors = useItemColors("pages");
  const mapColors = useItemColors("maps");
  const parentOf = new Map((pages || []).map((p) => [p.id, p.parent_id ?? null]));
  const pinnedNotes = (pages || []).filter((p) => p.is_pinned && !p.project_id).filter(inProfile(profile));
  const pinnedMindMaps = (mindMaps || []).filter((m) => m.is_pinned).filter(inProfile(profile));
  const totalPinned = pinnedNotes.length + pinnedMindMaps.length;

  const close = () => isMobile && setOpenMobile(false);
  const [pinnedOpen, setPinnedOpen] = useState(true);
  const name = displayNameOf(user);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="gap-3 p-3">
        <div className="flex items-center gap-2 px-1 py-1">
          <Logo className="h-7 w-7 shrink-0" />
          {!collapsed && <span className="text-[15px] font-semibold tracking-tight">MindDesk</span>}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {totalPinned > 0 && (
          <Collapsible open={pinnedOpen || collapsed} onOpenChange={setPinnedOpen} asChild>
            <SidebarGroup>
              <SidebarGroupLabel asChild>
                <CollapsibleTrigger className="w-full justify-between rounded-md hover:bg-sidebar-accent hover:text-sidebar-accent-foreground">
                  <span className="flex items-center gap-1.5">
                    <Pin className="h-3.5 w-3.5 rotate-45 text-amber-500 fill-amber-500/20" />
                    <span>Pinned ({totalPinned})</span>
                  </span>
                  <ChevronRight className={`transition-transform duration-200 ${pinnedOpen ? "rotate-90" : ""}`} />
                </CollapsibleTrigger>
              </SidebarGroupLabel>
              <CollapsibleContent>
                <SidebarGroupContent>
                  <SidebarMenu>
                    {pinnedNotes.map((n) => (
                      <SidebarMenuItem key={`pinned-note-${n.id}`}>
                        <SidebarMenuButton
                          asChild
                          isActive={path.includes(n.id)}
                          tooltip={`Note: ${pageTitle(n)}`}
                        >
                          <Link to="/notes/$pageId" params={{ pageId: n.id }} onClick={close}>
                            <NotebookPen style={{ color: cssColor(noteColors.colorOf(n.id, parentOf)) }} />
                            <span className="truncate">{pageTitle(n)}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                    {pinnedMindMaps.map((m) => (
                      <SidebarMenuItem key={`pinned-map-${m.id}`}>
                        <SidebarMenuButton
                          asChild
                          isActive={path === `/mind-maps/${m.id}`}
                          tooltip={`Mind Map: ${m.title}`}
                        >
                          <Link to="/mind-maps/$mapId" params={{ mapId: m.id }} onClick={close}>
                            <Network style={{ color: cssColor(mapColors.colorOf(m.id)) }} />
                            <span className="truncate">{m.title}</span>
                          </Link>
                        </SidebarMenuButton>
                      </SidebarMenuItem>
                    ))}
                  </SidebarMenu>
                </SidebarGroupContent>
              </CollapsibleContent>
            </SidebarGroup>
          </Collapsible>
        )}
        <SidebarGroup>
          <SidebarGroupLabel>Workspace</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {workspace.map((item) => (
                <SidebarMenuItem key={item.url}>
                  <SidebarMenuButton asChild isActive={path === item.url || path.startsWith(item.url + "/")} tooltip={item.title}>
                    <Link to={item.url} onClick={close}><item.icon /><span>{item.title}</span></Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          {/* One row: who is signed in, and the way into Settings. */}
          <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={path === "/settings"} tooltip="Settings" size="lg">
              <Link to="/settings" onClick={close} aria-label="Settings">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold uppercase">
                  {initialsOf(name)}
                </div>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{name}</span>
                  <span className="block truncate text-xs text-muted-foreground">Settings</span>
                </span>
                <Settings className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" />
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Sign out" onClick={() => signOut()}>
              <LogOut /><span>Sign out</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
