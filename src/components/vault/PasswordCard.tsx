// One saved login: a compact row that opens into the full details.
import { useEffect, useState, type CSSProperties } from "react";
import { Check, ChevronDown, Copy, ExternalLink, Eye, EyeOff, KeyRound, Pencil, Trash2, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { type DecryptedPasswordItem, useVault } from "./VaultContext";
import { useAuth } from "@/hooks/use-auth";
import { autoColor, cssColor } from "@/lib/item-colors";
import { cn } from "@/lib/utils";
import { formatDistanceToNow, format } from "date-fns";

interface PasswordCardProps {
  item: DecryptedPasswordItem;
  onEdit: (item: DecryptedPasswordItem) => void;
}

type Field = "username" | "password" | "notes";

export function PasswordCard({ item, onEdit }: PasswordCardProps) {
  const { deletePassword, isWindowBlurred } = useVault();
  const { preservationMode } = useAuth();
  const isPreserved = preservationMode ?? true;
  const [open, setOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copiedField, setCopiedField] = useState<Field | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const { name, username, password, notes, url } = item.data;

  // Mask revealed passwords automatically when window loses focus
  useEffect(() => {
    if (isWindowBlurred && showPassword) {
      setShowPassword(false);
    }
  }, [isWindowBlurred, showPassword]);

  const copy = async (field: Field) => {
    const labels = { username: "Username", password: "Password", notes: "Private Notes" };
    try {
      await navigator.clipboard.writeText(item.data[field]);
      setCopiedField(field);
      toast.success(`${labels[field]} copied to clipboard.`);
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast.error("Failed to copy to clipboard.");
    }
  };

  const toggle = () => {
    // A closed row never keeps a password on screen.
    setShowPassword(false);
    setOpen((v) => !v);
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deletePassword(item.id);
      setDeleteConfirmOpen(false);
    } catch {
      toast.error("Failed to delete password entry.");
    } finally {
      setIsDeleting(false);
    }
  };

  const copyButton = (field: Field, label: string, icon = <Copy className="h-4 w-4" />) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="h-10 w-10 shrink-0 rounded-full"
      aria-label={`Copy ${label} of ${name}`}
      title={`Copy ${label}`}
      disabled={!item.data[field]}
      onClick={() => copy(field)}
    >
      {copiedField === field ? <Check className="h-4 w-4 text-emerald-500" /> : icon}
    </Button>
  );

  const detail = (label: string, value: React.ReactNode, actions?: React.ReactNode) => (
    <div className="flex items-center gap-1 rounded-xl bg-muted/50 py-1 pl-3 pr-1">
      <div className="min-w-0 flex-1 py-1">
        <p className="text-[11px] text-muted-foreground">{label}</p>
        <div className="text-sm">{value}</div>
      </div>
      {actions}
    </div>
  );

  return (
    <>
      <div
        data-password-row
        data-active={open}
        className="tint-row rounded-xl transition-colors"
        style={{ "--c": cssColor(autoColor(name)) } as CSSProperties}
      >
        <div className="flex items-center gap-0.5 py-1.5 pl-3 pr-1.5">
          <button type="button" onClick={toggle} aria-expanded={open} className="flex min-w-0 flex-1 items-center gap-3 py-1 text-left">
            <span className="tint-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-base font-semibold uppercase" aria-hidden>
              {Array.from(name.trim() || "?")[0]}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{name}</span>
              <span className="block truncate text-xs text-muted-foreground">{username || url || "No username"}</span>
            </span>
            <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
          </button>
          {copyButton("username", "username", <UserRound className="h-4 w-4" />)}
          {copyButton("password", "password", <KeyRound className="h-4 w-4" />)}
        </div>

        {open && (
          <div className="space-y-2 px-3 pb-3 pt-1">
            {detail("Email / Username", <p className="select-all truncate">{username || "—"}</p>, copyButton("username", "username"))}
            {detail(
              "Password",
              <p className="select-all break-all font-mono">{showPassword ? password : "••••••••••••"}</p>,
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-10 w-10 shrink-0 rounded-full"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  title={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
                {copyButton("password", "password")}
              </>,
            )}
            {url &&
              detail(
                "Website",
                <a
                  href={url.startsWith("http") ? url : `https://${url}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="flex items-center gap-1 text-primary hover:underline"
                >
                  <span className="truncate">{url.replace(/^https?:\/\//i, "").replace(/\/$/, "")}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>,
              )}
            {notes &&
              detail(
                "Private Notes",
                <p className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words">{notes}</p>,
                copyButton("notes", "notes"),
              )}
            <div className="flex items-center justify-between gap-2 pt-1">
              <p className="text-[11px] text-muted-foreground" title={`Created ${format(new Date(item.createdAt), "PPpp")}`}>
                Updated {formatDistanceToNow(new Date(item.updatedAt), { addSuffix: true })}
              </p>
              <div className="flex gap-1">
                <Button type="button" variant="outline" className="h-9 gap-1.5 rounded-full px-4" onClick={() => onEdit(item)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 rounded-full text-muted-foreground hover:text-destructive"
                  disabled={isPreserved}
                  aria-label="Delete entry"
                  title={isPreserved ? "Password deletion is disabled while Data Preservation Mode is active" : "Delete entry"}
                  onClick={() => setDeleteConfirmOpen(true)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete saved password?</AlertDialogTitle>
            <AlertDialogDescription>
              {isPreserved ? (
                "Data Preservation Mode is active. Permanent deletion of Vault password entries is disabled to protect your credentials."
              ) : (
                <>
                  Are you sure you want to delete the credentials for{" "}
                  <strong className="text-foreground">{name}</strong>? This action is permanent and cannot be undone.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting || isPreserved}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isPreserved ? "Deletion Disabled" : isDeleting ? "Deleting..." : "Delete Password"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
