import { useState, type CSSProperties } from "react";
import { FileCheck2, Download, Eye, EyeOff, Pencil, Trash2, Copy, Check } from "lucide-react";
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
import { type DecryptedDocumentItem, useVault } from "./VaultContext";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { cssColor } from "@/lib/item-colors";
import { categoryColor } from "./category-color";
import { format, differenceInDays } from "date-fns";

interface DocumentCardProps {
  item: DecryptedDocumentItem;
  onView: (item: DecryptedDocumentItem) => void;
  onEdit: (item: DecryptedDocumentItem) => void;
}

export function DocumentCard({ item, onView, onEdit }: DocumentCardProps) {
  const { deleteDocument } = useVault();
  const { preservationMode } = useAuth();
  const isPreserved = preservationMode ?? true;
  const [revealNumber, setRevealNumber] = useState(false);
  const [copiedNotes, setCopiedNotes] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const copyNotes = async () => {
    if (!item.data.notes) return;
    try {
      await navigator.clipboard.writeText(item.data.notes);
      setCopiedNotes(true);
      toast.success("Document notes copied to clipboard.");
      setTimeout(() => setCopiedNotes(false), 2000);
    } catch {
      toast.error("Failed to copy notes.");
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      await deleteDocument(item.id);
      setDeleteConfirmOpen(false);
    } catch {
      toast.error("Failed to delete document.");
    } finally {
      setIsDeleting(false);
    }
  };

  // Mask document number (e.g. DL, PAN, Aadhaar) by default: show last 4 chars
  const maskedDocNumber = item.data.documentNumber
    ? revealNumber
      ? item.data.documentNumber
      : item.data.documentNumber.length > 4
        ? `••••${item.data.documentNumber.slice(-4)}`
        : "••••"
    : null;

  // Expiry check
  let expiryStatus: { label: string; badgeCls: string } | null = null;
  if (item.data.expiryDate) {
    const days = differenceInDays(new Date(item.data.expiryDate), new Date());
    if (days < 0) {
      expiryStatus = { label: "Expired", badgeCls: "bg-destructive text-destructive-foreground" };
    } else if (days <= 30) {
      expiryStatus = {
        label: `Expires in ${days} days`,
        badgeCls: "bg-amber-500/15 text-amber-600 dark:text-amber-400 font-semibold",
      };
    } else {
      expiryStatus = {
        label: `Expires ${format(new Date(item.data.expiryDate), "MMM yyyy")}`,
        badgeCls: "bg-muted text-muted-foreground",
      };
    }
  }

  const attachmentCount = item.data.attachments.length;

  return (
    <>
      <div
        data-document-card
        className="tint-card flex flex-col gap-3 rounded-2xl border p-4 transition-colors"
        style={{ "--c": cssColor(categoryColor(item.data.category)) } as CSSProperties}
      >
        <div className="flex items-start gap-3">
          <div className="tint-tile flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
            <FileCheck2 className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-sm font-semibold">{item.data.title}</h3>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="tint-tile rounded-full px-2 py-0.5 font-medium">{item.data.category}</span>
              {expiryStatus && (
                <span className={cn("rounded-full px-2 py-0.5", expiryStatus.badgeCls)}>{expiryStatus.label}</span>
              )}
              <span className="text-muted-foreground">
                {attachmentCount > 0 ? `${attachmentCount} file${attachmentCount > 1 ? "s" : ""}` : "No files"}
              </span>
            </div>
          </div>
        </div>

        {maskedDocNumber && (
          <div className="flex items-center gap-1 rounded-xl bg-muted/50 py-1 pl-3 pr-1">
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-muted-foreground">Document Number</p>
              <p className="truncate font-mono text-sm">{maskedDocNumber}</p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 rounded-full"
              aria-label={revealNumber ? "Mask number" : "Reveal number"}
              title={revealNumber ? "Mask number" : "Reveal number"}
              onClick={() => setRevealNumber((prev) => !prev)}
            >
              {revealNumber ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </Button>
          </div>
        )}

        {item.data.notes && (
          <div className="flex items-start gap-1 rounded-xl bg-muted/50 py-1 pl-3 pr-1">
            <p className="max-h-20 min-w-0 flex-1 overflow-y-auto whitespace-pre-wrap break-words py-2 text-xs text-muted-foreground">
              {item.data.notes}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-9 w-9 shrink-0 rounded-full"
              aria-label="Copy document notes"
              title="Copy notes"
              onClick={copyNotes}
            >
              {copiedNotes ? <Check className="h-4 w-4 text-emerald-500" /> : <Copy className="h-4 w-4" />}
            </Button>
          </div>
        )}

        <div className="mt-auto flex items-center gap-1">
          <Button className="h-9 gap-1.5 rounded-full px-4" onClick={() => onView(item)}>
            <Eye className="h-4 w-4" /> View
          </Button>
          <Button
            variant="outline"
            className="h-9 gap-1.5 rounded-full px-3"
            onClick={() => onView(item)}
            title="Download decrypted document"
          >
            <Download className="h-4 w-4" /> Download
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="ml-auto h-9 w-9 rounded-full text-muted-foreground"
            onClick={() => onEdit(item)}
            aria-label="Edit document details"
            title="Edit document details"
          >
            <Pencil className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-full text-muted-foreground hover:text-destructive"
            disabled={isPreserved}
            onClick={() => setDeleteConfirmOpen(true)}
            aria-label="Delete document"
            title={
              isPreserved
                ? "Document deletion is disabled while Data Preservation Mode is active"
                : "Delete document"
            }
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Delete Confirmation Alert Dialog */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete document?</AlertDialogTitle>
            <AlertDialogDescription>
              {isPreserved ? (
                "Data Preservation Mode is active. Permanent deletion of Vault documents and attachments is disabled to protect your files."
              ) : (
                <>
                  Are you sure you want to delete{" "}
                  <strong className="text-foreground">{item.data.title}</strong> and all its encrypted
                  attachments? This action is permanent and cannot be undone.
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
              {isPreserved ? "Deletion Disabled" : isDeleting ? "Deleting..." : "Delete Document"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
