"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, FileText, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/common/confirm-dialog";
import { formatBytes, formatDateTime } from "@/lib/format";
import { uploadWithProgress } from "@/lib/upload";
import { MAX_TENDER_FILE_BYTES, TENDER_FILE_ACCEPT, TENDER_FILE_EXTENSIONS, type Department } from "@/lib/tender-constants";
import { deleteTenderFileAction, listTenderFilesAction } from "@/actions/departments";
import type { DeptFile } from "@/server/services/departments";

type Loaded = { code: string; name: string; canManage: boolean; files: DeptFile[] };

/** Files attached to one record: list, download, upload and delete (upload/delete only with the department's manage permission). */
export function FilesDialog({ tenderId, dept, onClose }: { tenderId: string | null; dept: Department; onClose: () => void }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  // the result is tagged with the record it belongs to, so a stale result is never shown for another record
  const [result, setResult] = useState<{ id: string; data?: Loaded; error?: string } | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<DeptFile | null>(null);
  const data = result && result.id === tenderId ? (result.data ?? null) : null;
  const error = result && result.id === tenderId ? (result.error ?? null) : null;

  const load = useCallback(async (id: string) => {
    const r = await listTenderFilesAction(id, dept);
    setResult(r.ok ? { id, data: r.data as Loaded } : { id, error: r.error });
  }, [dept]);

  useEffect(() => {
    if (!tenderId) return;
    let live = true;
    void listTenderFilesAction(tenderId, dept).then((r) => {
      if (live) setResult(r.ok ? { id: tenderId, data: r.data as Loaded } : { id: tenderId, error: r.error });
    });
    return () => {
      live = false;
    };
  }, [tenderId, dept]);

  async function upload(file: File | undefined) {
    if (!file || !tenderId) return;
    if (file.size > MAX_TENDER_FILE_BYTES) return toast.error(`"${file.name}" is larger than ${Math.round(MAX_TENDER_FILE_BYTES / 1024 / 1024)} MB.`);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("department", dept);
    setProgress(0);
    const r = await uploadWithProgress(`/api/tenders/${tenderId}/files`, fd, setProgress);
    setProgress(null);
    if (inputRef.current) inputRef.current.value = "";
    if (!r.ok) return toast.error(r.error);
    toast.success(`"${file.name}" uploaded`);
    await load(tenderId);
    router.refresh();
  }

  return (
    <>
      <Dialog open={!!tenderId} onOpenChange={(o) => !o && progress === null && onClose()}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Paperclip className="size-4" /> Files{data ? ` – ${data.code}` : ""}</DialogTitle>
            <DialogDescription>{data ? data.name : "Loading…"}</DialogDescription>
          </DialogHeader>

          {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
          {!data && !error && <div className="grid place-items-center py-10"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}

          {data && (
            <>
              {data.canManage && (
                <div className="rounded-lg border border-dashed p-4">
                  <input ref={inputRef} type="file" accept={TENDER_FILE_ACCEPT} className="sr-only" id="tender-file" onChange={(e) => void upload(e.target.files?.[0])} />
                  <div className="flex items-center gap-3">
                    <Button type="button" variant="outline" disabled={progress !== null} onClick={() => inputRef.current?.click()}>
                      {progress !== null ? <Loader2 className="animate-spin" /> : <Upload />} {progress !== null ? `Uploading ${progress}%` : "Upload file"}
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      {TENDER_FILE_EXTENSIONS.join(", ")} · up to {Math.round(MAX_TENDER_FILE_BYTES / 1024 / 1024)} MB each
                    </p>
                  </div>
                  {progress !== null && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div>}
                </div>
              )}

              {data.files.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">No files uploaded yet.</p>
              ) : (
                <ul className="max-h-80 divide-y overflow-y-auto rounded-lg border">
                  {data.files.map((f) => (
                    <li key={f.id} className="flex items-center gap-3 p-3">
                      <FileText className="size-5 shrink-0 text-muted-foreground" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium" title={f.fileName}>{f.fileName}</p>
                        <p className="text-xs text-muted-foreground">{formatBytes(f.size)} · {formatDateTime(f.uploadedAt)}{f.uploadedBy ? ` · ${f.uploadedBy}` : ""}</p>
                      </div>
                      <a href={`/api/tender-files/${f.id}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.fileName}`}>
                        <Button type="button" variant="ghost" size="icon-sm"><Download /></Button>
                      </a>
                      {data.canManage && (
                        <Button type="button" variant="ghost" size="icon-sm" aria-label={`Delete ${f.fileName}`} onClick={() => setDeleting(f)}>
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
        title="Delete file?"
        description={<><b>{deleting?.fileName}</b> will be permanently deleted.</>}
        successMessage="File deleted"
        onConfirm={() => deleteTenderFileAction(deleting!.id)}
        onSuccess={() => tenderId && void load(tenderId)}
      />
    </>
  );
}
