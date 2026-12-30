import { isIosApp } from "@/lib/ios-app";
import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { ChevronDown, Download, Loader2, Lock, LogOut } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { displayNameOf, initialsOf, meKey, useAuth, type AuthUser } from "@/hooks/use-auth";
import { useSettings, useUpdateSettings } from "@/hooks/use-settings";
import { DisplayName, type Settings } from "@/lib/settings-shared";
import { Card, Row, Segmented } from "./controls";

function useSet() {
  const m = useUpdateSettings();
  return <K extends keyof Settings>(k: K, v: Settings[K]) => m.mutate({ [k]: v } as Partial<Settings>);
}

function PreviewNote({ children }: { children: string }) {
  return <p className="rounded-xl border border-dashed px-3 py-2 text-xs text-muted-foreground">{children}</p>;
}

// ---------------- Account ----------------
export function ProfileSection() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const name = displayNameOf(user);
  const [value, setValue] = useState(user?.display_name ?? "");
  const [error, setError] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: (display_name: string) => api<{ user: AuthUser }>("/api/auth/profile", { method: "PATCH", body: { display_name } }),
    onSuccess: ({ user: u }) => {
      qc.setQueryData(meKey, { user: u });
      toast.success("Name updated");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't save"),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    const r = DisplayName.safeParse(value);
    if (!r.success) return setError(r.error.issues[0]?.message ?? "Invalid name");
    setError(null);
    save.mutate(r.data);
  }
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/15 text-base font-semibold text-primary" aria-hidden>
            {initialsOf(name)}
          </div>
          <div className="min-w-0">
            <p className="truncate font-semibold">{name}</p>
            <p className="truncate text-sm text-muted-foreground">{user?.email}</p>
          </div>
        </div>
        <form onSubmit={submit} className="flex gap-2">
          <Input value={value} maxLength={80} onChange={(e) => setValue(e.target.value)} placeholder="Display name"
            aria-label="Display name" aria-invalid={!!error} className="h-11 min-w-0 rounded-xl" />
          <Button type="submit" className="h-11 rounded-xl" disabled={save.isPending || value.trim() === (user?.display_name ?? "")}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
          </Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
      </Card>
      {user?.preview && <PreviewNote>Preview Mode: this is a temporary test identity. Name changes last until the page reloads.</PreviewNote>}
    </div>
  );
}

// ---------------- Appearance ----------------
const THEMES = [
  { value: "dark", label: "Dark" },
  { value: "light", label: "Light" },
  { value: "system", label: "Auto" },
] as const;
const ACCENTS = [
  { value: "gold", label: "Warm Gold", color: "oklch(0.82 0.11 75)" },
  { value: "blue", label: "Blue", color: "oklch(0.72 0.13 250)" },
  { value: "emerald", label: "Emerald", color: "oklch(0.76 0.14 160)" },
  { value: "violet", label: "Violet", color: "oklch(0.74 0.13 295)" },
] as const;

export function AppearanceSection() {
  const s = useSettings();
  const set = useSet();
  return (
    <Card>
      <Row label="Theme">
        <Segmented label="Theme" value={s.theme} onChange={(v) => set("theme", v)} options={THEMES} />
      </Row>
      <Row label="Accent colour">
        <div role="radiogroup" aria-label="Accent colour" className="flex gap-2">
          {ACCENTS.map((a) => (
            <button key={a.value} type="button" role="radio" aria-checked={s.accent === a.value} aria-label={a.label} title={a.label}
              onClick={() => set("accent", a.value)}
              className={cn("flex h-11 w-11 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                s.accent === a.value ? "border-foreground" : "border-transparent")}>
              <span className="h-7 w-7 rounded-full" style={{ background: a.color }} aria-hidden />
            </button>
          ))}
        </div>
      </Row>
    </Card>
  );
}

// ---------------- Data ----------------
type Counts = Record<"notes" | "mind_maps", number>;
export function DataSection() {
  const { user } = useAuth();
  const counts = useQuery({ queryKey: ["data-summary"], queryFn: () => api<Counts>("/api/data/summary") });
  const [exporting, setExporting] = useState(false);

  async function exportData() {
    setExporting(true);
    try {
      const data = await api<unknown>("/api/data/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `minddesk-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast.success(isIosApp() ? "Backup ready" : "Backup downloaded");
    } catch (e) {
      toast.error("Couldn't export", { description: e instanceof Error ? e.message : undefined });
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card title="Backup" description={counts.data ? `${counts.data.notes} notes and ${counts.data.mind_maps} mind maps. The download also includes your preferences and older records; passwords are never included.` : "Download everything as a JSON file. Passwords are never included."}>
        <Button onClick={exportData} disabled={exporting} className="h-11 gap-2 rounded-xl">
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Export my data
        </Button>
        {user?.preview && <PreviewNote>Preview Mode: the backup contains only this session's temporary test data.</PreviewNote>}
      </Card>
    </div>
  );
}

// ---------------- Password & sign out ----------------
export function SecuritySection() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const change = useMutation({
    mutationFn: () => api("/api/auth/password", { method: "POST", body: { current_password: cur, new_password: next } }),
    onSuccess: () => { setCur(""); setNext(""); setAgain(""); toast.success("Password changed. Other devices were signed out."); },
    onError: (e) => setError(e instanceof Error ? e.message : "Couldn't change password"),
  });
  function submit(e: FormEvent) {
    e.preventDefault();
    if (next.length < 8) return setError("New password must be at least 8 characters.");
    if (next !== again) return setError("New passwords don't match.");
    setError(null);
    change.mutate();
  }
  const disabled = !!user?.preview;
  const [open, setOpen] = useState(false);
  return (
    <Card>
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-11 w-full items-center gap-2 text-left text-sm font-medium">
        <Lock className="h-4 w-4 text-muted-foreground" />
        <span className="flex-1">Change password</span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (disabled ? <PreviewNote>Not available in Preview Mode — there is no real account to change.</PreviewNote> : (
        <form onSubmit={submit} className="space-y-3">
          <Input type="password" autoComplete="current-password" placeholder="Current password" value={cur} onChange={(e) => setCur(e.target.value)} aria-label="Current password" className="h-11 rounded-xl" />
          <Input type="password" autoComplete="new-password" placeholder="New password (8+ characters)" value={next} onChange={(e) => setNext(e.target.value)} aria-label="New password" className="h-11 rounded-xl" />
          <Input type="password" autoComplete="new-password" placeholder="Confirm new password" value={again} onChange={(e) => setAgain(e.target.value)} aria-label="Confirm new password" className="h-11 rounded-xl" />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <Button type="submit" className="h-11 rounded-xl" disabled={!cur || !next || !again || change.isPending}>
            {change.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Change password"}
          </Button>
        </form>
      ))}
      <div className="border-t pt-4">
        <Button variant="outline" className="h-11 gap-2 rounded-xl" onClick={async () => { await signOut(); navigate({ to: "/auth", replace: true }); }}>
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>
    </Card>
  );
}
