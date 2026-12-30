import React, { useState } from "react";
import { Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useVault } from "./VaultContext";
import { toast } from "sonner";

export function VaultUnlockScreen() {
  const { status, setupVault, unlockVault } = useVault();
  const isSetup = status === "uninitialized";

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password) {
      toast.error("Please enter a master password.");
      return;
    }

    if (isSetup) {
      if (password.length < 8) {
        toast.error("Master password must be at least 8 characters long.");
        return;
      }
      if (password !== confirmPassword) {
        toast.error("Passwords do not match.");
        return;
      }

      setIsSubmitting(true);
      try {
        await setupVault(password);
      } catch (err: unknown) {
        toast.error(err instanceof Error ? err.message : "Failed to set up vault.");
      } finally {
        setIsSubmitting(false);
      }
    } else {
      setIsSubmitting(true);
      try {
        const success = await unlockVault(password);
        if (success) {
          setPassword("");
        }
      } finally {
        setIsSubmitting(false);
      }
    }
  };

  return (
    <div className="flex min-h-[calc(100vh-10rem)] items-center justify-center px-5 py-8">
      <div className="w-full max-w-sm text-center">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-primary/15 text-primary">
          <ShieldCheck className="h-8 w-8" aria-hidden />
        </div>
        <h1 className="mt-4 text-xl font-semibold tracking-tight">
          {isSetup ? "Create Your Private Vault" : "Unlock My Private Vault"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {isSetup ? "One master password protects your passwords and documents." : "Enter your master password."}
        </p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-3 text-left">
          <div className="space-y-1.5">
            <Label htmlFor="master-password" className="sr-only">
              {isSetup ? "Create Master Password" : "Vault Master Password"}
            </Label>
            <div className="relative">
              <Input
                id="master-password"
                type={showPassword ? "text" : "password"}
                placeholder={isSetup ? "Choose a master password (8+)" : "Master password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
                required
                className="h-12 rounded-full px-5 pr-12 text-base"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
                title={showPassword ? "Hide password" : "Show password"}
                aria-label={showPassword ? "Hide password" : "Show password"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {isSetup && (
            <div className="space-y-1.5">
              <Label htmlFor="confirm-password" className="sr-only">
                Confirm Master Password
              </Label>
              <Input
                id="confirm-password"
                type={showPassword ? "text" : "password"}
                placeholder="Repeat master password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="h-12 rounded-full px-5 text-base"
              />
            </div>
          )}

          <Button type="submit" disabled={isSubmitting} className="h-12 w-full gap-2 rounded-full text-base">
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSubmitting
              ? isSetup
                ? "Creating keys…"
                : "Unlocking…"
              : isSetup
                ? "Set Up Private Vault"
                : "Unlock Vault"}
          </Button>
        </form>

        <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
          Your master password never leaves this device. If you forget it, nobody can recover your data.
        </p>
      </div>
    </div>
  );
}
