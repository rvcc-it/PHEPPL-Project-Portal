"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/common/form-field";
import { setUserPasswordAction } from "@/actions/users";
import type { UserListItem } from "@/server/services/users";

/** Admin sets a temporary password for a user (typed, or generated when left blank). The user must change it at the next sign-in. */
export function SetPasswordDialog({ user, onClose }: { user: UserListItem; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await setUserPasswordAction(user.id, password);
    setBusy(false);
    if (!r.ok) return setError(r.fieldErrors?.password ?? r.error);
    setDone(r.data.password);
    toast.success("Temporary password set");
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(done ?? "");
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Copy failed - select the password and copy it manually");
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><KeyRound className="size-4" /> Set new password</DialogTitle>
          <DialogDescription>
            {done ? <>Give this temporary password to <b>{user.fullName}</b> in person or over a secure channel. It is shown only once.</> : <>For <b>{user.fullName}</b>. They are signed out everywhere and must choose their own password at the next sign-in.</>}
          </DialogDescription>
        </DialogHeader>
        {done ? (
          <>
            <div className="flex gap-2">
              <Input readOnly value={done} aria-label="Temporary password" className="font-mono" onFocus={(e) => e.currentTarget.select()} />
              <Button type="button" variant="outline" onClick={() => void copy()}>{copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}</Button>
            </div>
            <DialogFooter><Button onClick={onClose}>Done</Button></DialogFooter>
          </>
        ) : (
          <form onSubmit={(e) => void save(e)} className="grid gap-4" noValidate>
            <Field label="Temporary password" htmlFor="tmp-password" error={error ?? undefined} hint="Leave empty to generate one. At least 10 characters with a letter and a number.">
              <Input id="tmp-password" type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} disabled={busy} className="font-mono" placeholder="Generate automatically" aria-invalid={!!error} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
              <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Set password</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
