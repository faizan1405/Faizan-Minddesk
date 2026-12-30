import { useState } from "react";
import { Lock, Settings, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useVault } from "./VaultContext";
import { VaultSettingsModal } from "./VaultSettingsModal";

const clock = (secs: number) =>
  `${String(Math.floor(secs / 60)).padStart(2, "0")}:${String(secs % 60).padStart(2, "0")}`;

export function VaultHeader() {
  const { lockVault, secondsUntilLock } = useVault();
  const [settingsOpen, setSettingsOpen] = useState(false);

  return (
    <>
      <div className="flex items-center gap-2">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
          <ShieldCheck className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-lg font-semibold tracking-tight">My Private Vault</h1>
          <p className="truncate text-xs text-muted-foreground" title="Locks by itself when you are not using it">
            Encrypted · locks in <span className="font-medium tabular-nums">{clock(secondsUntilLock)}</span>
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-10 w-10 shrink-0 rounded-full"
          onClick={() => setSettingsOpen(true)}
          title="Vault Settings"
          aria-label="Vault Settings"
        >
          <Settings className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          className="h-10 shrink-0 gap-1.5 rounded-full px-4"
          onClick={lockVault}
          title="Lock Vault immediately"
          aria-label="Lock Vault"
        >
          <Lock className="h-4 w-4" />
          <span>Lock</span>
        </Button>
      </div>

      <VaultSettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
    </>
  );
}
