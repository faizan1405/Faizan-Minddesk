import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, type ReactNode } from "react";
import { KeyRound, FileCheck2, Plus, Search, Sparkles, ArrowUpDown, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  VaultProvider,
  useVault,
  type DecryptedPasswordItem,
  type DecryptedDocumentItem,
} from "@/components/vault/VaultContext";
import { VaultUnlockScreen } from "@/components/vault/VaultUnlockScreen";
import { VaultHeader } from "@/components/vault/VaultHeader";
import { PasswordCard } from "@/components/vault/PasswordCard";
import { PasswordDialog } from "@/components/vault/PasswordDialog";
import { PasswordGenerator } from "@/components/vault/PasswordGenerator";
import { DocumentCard } from "@/components/vault/DocumentCard";
import { DocumentDialog, DOCUMENT_PRESET_CATEGORIES } from "@/components/vault/DocumentDialog";
import { DocumentViewerModal } from "@/components/vault/DocumentViewerModal";
import { categoryColor } from "@/components/vault/category-color";
import { cssColor } from "@/lib/item-colors";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

export const Route = createFileRoute("/_authenticated/vault")({
  component: VaultPageWrapper,
});

function VaultPageWrapper() {
  return (
    <VaultProvider>
      <VaultMainContent />
    </VaultProvider>
  );
}

function VaultMainContent() {
  const { status, passwords, documents, isLoadingData } = useVault();

  // Tab: "passwords" | "documents"
  const [activeTab, setActiveTab] = useState<"passwords" | "documents">("passwords");

  // Passwords state
  const [passwordSearch, setPasswordSearch] = useState("");
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);
  const [editingPassword, setEditingPassword] = useState<DecryptedPasswordItem | null>(null);
  const [quickGeneratorOpen, setQuickGeneratorOpen] = useState(false);

  // Documents state
  const [docSearch, setDocSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [sortBy, setSortBy] = useState<"updated" | "title" | "expiry">("updated");
  const [documentDialogOpen, setDocumentDialogOpen] = useState(false);
  const [editingDoc, setEditingDoc] = useState<DecryptedDocumentItem | null>(null);
  const [viewingDoc, setViewingDoc] = useState<DecryptedDocumentItem | null>(null);
  const [viewerOpen, setViewerOpen] = useState(false);

  // Filtered Passwords
  const filteredPasswords = useMemo(() => {
    if (!passwordSearch.trim()) return passwords;
    const q = passwordSearch.toLowerCase();
    return passwords.filter(
      (p) =>
        p.data.name.toLowerCase().includes(q) ||
        p.data.username.toLowerCase().includes(q) ||
        (p.data.url && p.data.url.toLowerCase().includes(q)) ||
        (p.data.notes && p.data.notes.toLowerCase().includes(q)),
    );
  }, [passwords, passwordSearch]);

  // Filtered & Sorted Documents
  const filteredDocuments = useMemo(() => {
    let result = documents;

    // Category filter
    if (selectedCategory !== "All") {
      result = result.filter((d) => d.data.category === selectedCategory);
    }

    // Search query
    if (docSearch.trim()) {
      const q = docSearch.toLowerCase();
      result = result.filter(
        (d) =>
          d.data.title.toLowerCase().includes(q) ||
          d.data.category.toLowerCase().includes(q) ||
          (d.data.documentNumber && d.data.documentNumber.toLowerCase().includes(q)) ||
          (d.data.notes && d.data.notes.toLowerCase().includes(q)) ||
          (d.data.tags && d.data.tags.some((t) => t.toLowerCase().includes(q))),
      );
    }

    // Sort
    return [...result].sort((a, b) => {
      if (sortBy === "title") {
        return a.data.title.localeCompare(b.data.title);
      }
      if (sortBy === "expiry") {
        if (!a.data.expiryDate) return 1;
        if (!b.data.expiryDate) return -1;
        return new Date(a.data.expiryDate).getTime() - new Date(b.data.expiryDate).getTime();
      }
      // default: updated
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [documents, selectedCategory, docSearch, sortBy]);

  if (status === "loading") {
    return (
      <div className="flex min-h-[calc(100vh-8rem)] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (status === "uninitialized" || status === "locked") {
    return <VaultUnlockScreen />;
  }

  const addPassword = () => {
    setEditingPassword(null);
    setPasswordDialogOpen(true);
  };
  const addDocument = () => {
    setEditingDoc(null);
    setDocumentDialogOpen(true);
  };

  const tabClass =
    "h-9 flex-1 gap-2 rounded-full text-sm data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm";

  const searchBox = (value: string, onChange: (v: string) => void, label: string) => (
    <div className="relative min-w-0 flex-1">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Search…"
        aria-label={label}
        className="h-11 rounded-full pl-11 pr-10 text-base md:text-sm"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => onChange("")}
          className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground"
        >
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  const empty = (icon: ReactNode, title: string, hint: string, action?: ReactNode) => (
    <div className="flex flex-col items-center rounded-2xl border border-dashed px-6 py-14 text-center">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">{icon}</div>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 max-w-sm text-xs text-muted-foreground">{hint}</p>
      {action}
    </div>
  );

  const loading = (text: string) => (
    <div className="flex flex-col items-center gap-2 py-16 text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
      <p className="text-xs">{text}</p>
    </div>
  );

  const chip = (value: string, count: number) => (
    <button
      key={value}
      type="button"
      aria-pressed={selectedCategory === value}
      onClick={() => setSelectedCategory(value)}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
        selectedCategory === value ? "border-primary bg-primary text-primary-foreground" : "bg-card text-muted-foreground",
      )}
    >
      {value !== "All" && (
        <span className="h-2.5 w-2.5 rounded-full" style={{ background: cssColor(categoryColor(value)) }} aria-hidden />
      )}
      {value} <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-4 pb-28 sm:p-6 md:pb-8">
      <VaultHeader />

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as "passwords" | "documents")} className="w-full">
        <TabsList className="flex h-11 w-full rounded-full border bg-muted/40 p-1 sm:w-80">
          <TabsTrigger value="passwords" className={tabClass}>
            <KeyRound className="h-4 w-4" />
            Passwords <span className="text-xs tabular-nums opacity-60">{passwords.length}</span>
          </TabsTrigger>
          <TabsTrigger value="documents" className={tabClass}>
            <FileCheck2 className="h-4 w-4" />
            Documents <span className="text-xs tabular-nums opacity-60">{documents.length}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="passwords" className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            {searchBox(passwordSearch, setPasswordSearch, "Search passwords")}
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-full"
              aria-label="Password Generator"
              title="Password Generator"
              onClick={() => setQuickGeneratorOpen(true)}
            >
              <Sparkles className="h-4 w-4 text-primary" />
            </Button>
            <Button type="button" className="h-11 shrink-0 gap-1.5 rounded-full px-4" aria-label="Add Password" onClick={addPassword}>
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>

          {isLoadingData ? (
            loading("Decrypting passwords...")
          ) : filteredPasswords.length === 0 ? (
            passwordSearch ? (
              empty(<Search className="h-5 w-5" />, "No matching passwords found", "Try another name, username or note.")
            ) : (
              empty(
                <KeyRound className="h-5 w-5" />,
                "No passwords saved yet",
                "Instagram, Hostinger, Gmail, GitHub — keep every login here.",
                <Button className="mt-4 gap-1.5 rounded-full" onClick={addPassword}>
                  <Plus className="h-4 w-4" /> Add Your First Password
                </Button>,
              )
            )
          ) : (
            <div className="grid grid-cols-1 items-start gap-2 lg:grid-cols-2">
              {filteredPasswords.map((item) => (
                <PasswordCard
                  key={item.id}
                  item={item}
                  onEdit={(p) => {
                    setEditingPassword(p);
                    setPasswordDialogOpen(true);
                  }}
                />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="documents" className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            {searchBox(docSearch, setDocSearch, "Search documents")}
            <Button type="button" className="h-11 shrink-0 gap-1.5 rounded-full px-4" aria-label="Add Document" onClick={addDocument}>
              <Plus className="h-4 w-4" />
              Add
            </Button>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            <Select value={sortBy} onValueChange={(v) => setSortBy(v as "updated" | "title" | "expiry")}>
              <SelectTrigger aria-label="Sort by" className="h-9 w-auto shrink-0 gap-1.5 rounded-full bg-card text-xs">
                <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated" className="text-xs">Recently Updated</SelectItem>
                <SelectItem value="title" className="text-xs">Name (A-Z)</SelectItem>
                <SelectItem value="expiry" className="text-xs">Expiry Date</SelectItem>
              </SelectContent>
            </Select>
            {chip("All", documents.length)}
            {DOCUMENT_PRESET_CATEGORIES.map((cat) => {
              const count = documents.filter((d) => d.data.category === cat).length;
              return count === 0 && selectedCategory !== cat ? null : chip(cat, count);
            })}
          </div>

          {isLoadingData ? (
            loading("Decrypting documents...")
          ) : filteredDocuments.length === 0 ? (
            docSearch || selectedCategory !== "All" ? (
              empty(<Search className="h-5 w-5" />, "No matching documents found", "Try another search or category.")
            ) : (
              empty(
                <FileCheck2 className="h-5 w-5" />,
                "No documents saved yet",
                "Aadhaar, PAN, driving licence, certificates, insurance — keep them safe here.",
                <Button className="mt-4 gap-1.5 rounded-full" onClick={addDocument}>
                  <Plus className="h-4 w-4" /> Add Your First Document
                </Button>,
              )
            )
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredDocuments.map((item) => (
                <DocumentCard
                  key={item.id}
                  item={item}
                  onView={(doc) => {
                    setViewingDoc(doc);
                    setViewerOpen(true);
                  }}
                  onEdit={(doc) => {
                    setEditingDoc(doc);
                    setDocumentDialogOpen(true);
                  }}
                />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Dialogs & Viewers */}
      <PasswordDialog
        open={passwordDialogOpen}
        onOpenChange={setPasswordDialogOpen}
        editingItem={editingPassword}
      />

      <DocumentDialog
        open={documentDialogOpen}
        onOpenChange={setDocumentDialogOpen}
        editingItem={editingDoc}
      />

      <DocumentViewerModal
        open={viewerOpen}
        onOpenChange={setViewerOpen}
        document={viewingDoc}
      />

      {/* Quick Standalone Password Generator Dialog */}
      <Dialog open={quickGeneratorOpen} onOpenChange={setQuickGeneratorOpen}>
        <DialogContent className="vault-dialog sm:max-w-md p-4">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Password Generator</DialogTitle>
            <DialogDescription className="text-xs">
              Cryptographically secure random password generation using WebCrypto.
            </DialogDescription>
          </DialogHeader>
          <div className="pt-2">
            <PasswordGenerator />
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
