"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ExternalLink, Link2, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { formatDateTime } from "@/lib/format";
import type { Department } from "@/lib/tender-constants";
import { addTenderLinkAction, deleteTenderLinkAction, listTenderLinksAction } from "@/actions/departments";
import type { DeptLink } from "@/server/services/departments";

type Loaded = { code: string; name: string; canManage: boolean; links: DeptLink[] };

/** Shared-drive links (OneDrive, Google Drive, ...) of one record: list, open, add and delete (add/delete need the department's manage permission). */
export function LinksDialog({ tenderId, dept, onClose }: { tenderId: string | null; dept: Department; onClose: () => void }) {
  const router = useRouter();
  // the result is tagged with the record it belongs to, so a stale result is never shown for another record
  const [result, setResult] = useState<{ id: string; data?: Loaded; error?: string } | null>(null);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<DeptLink | null>(null);
  const data = result && result.id === tenderId ? (result.data ?? null) : null;
  const error = result && result.id === tenderId ? (result.error ?? null) : null;

  const load = useCallback(async (id: string) => {
    const r = await listTenderLinksAction(id, dept);
    setResult(r.ok ? { id, data: r.data as Loaded } : { id, error: r.error });
  }, [dept]);

  useEffect(() => {
    if (!tenderId) return;
    let live = true;
    void listTenderLinksAction(tenderId, dept).then((r) => {
      if (live) setResult(r.ok ? { id: tenderId, data: r.data as Loaded } : { id: tenderId, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [tenderId, dept]);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!tenderId) return;
    setBusy(true);
    const r = await addTenderLinkAction(tenderId, dept, title, url);
    setBusy(false);
    if (!r.ok) return toast.error(r.error);
    toast.success("Link added");
    setTitle("");
    setUrl("");
    await load(tenderId);
    router.refresh();
  }

  return (
    <>
      <Dialog open={!!tenderId} onOpenChange={(o) => !o && !busy && onClose()}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Link2 className="size-4" /> Links{data ? ` – ${data.code}` : ""}</DialogTitle>
            <DialogDescription>{data ? data.name : "Loading…"}</DialogDescription>
          </DialogHeader>

          {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          {!data && !error && <div className="grid place-items-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}

          {data && (
            <>
              {data.canManage && (
                <form onSubmit={(e) => void add(e)} className="space-y-2 rounded-lg border border-dashed p-4">
                  <Input aria-label="Link title" placeholder="Title (optional), e.g. Final drawings" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} disabled={busy} />
                  <div className="flex gap-2">
                    <Input aria-label="Link URL" type="url" required placeholder="https://drive.google.com/… or https://…sharepoint.com/…" maxLength={2000} value={url} onChange={(e) => setUrl(e.target.value)} disabled={busy} />
                    <Button type="submit" disabled={busy || !url.trim()}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} Add</Button>
                  </div>
                  <p className="text-xs text-muted-foreground">Paste a OneDrive, SharePoint or Google Drive share link. Make sure the people who need it have access.</p>
                </form>
              )}

              {data.links.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No links added yet.</p>
              ) : (
                <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border">
                  {data.links.map((l) => (
                    <li key={l.id} className="flex items-center gap-3 p-3">
                      <Link2 className="size-5 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium" title={l.title}>{l.title}</p>
                        <p className="truncate text-xs text-muted-foreground" title={l.url}>{l.url}</p>
                        <p className="text-xs text-muted-foreground">{formatDateTime(l.addedAt)}{l.addedBy ? ` · ${l.addedBy}` : ""}</p>
                      </div>
                      <a href={l.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${l.title}`}>
                        <Button type="button" variant="ghost" size="icon-sm"><ExternalLink /></Button>
                      </a>
                      {data.canManage && (
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete ${l.title}`} onClick={() => setDeleting(l)}>
                          <Trash2 className="text-destructive" />
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title="Remove link?"
        description={<><b>{deleting?.title}</b> will be removed from this record (the file in the drive is not touched).</>}
        successMessage="Link removed"
        onConfirm={() => deleteTenderLinkAction(deleting!.id)}
        onSuccess={() => { if (tenderId) void load(tenderId); router.refresh(); }}
      />
    </>
  );
}
