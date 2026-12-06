"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime, formatMoney } from "@/lib/format";
import { APPROVAL_BADGE, APPROVAL_LABEL, MIN_PROFIT_MARGIN, contractValue, formatMargin } from "@/lib/tender-constants";
import { decideApprovalAction } from "@/actions/tenders";
import type { Tender } from "@/server/services/tenders";

/** Management decision on a record whose profit margin is below the threshold. `canDecide` = has the approve permission. */
export function ApprovalDialog({ tender, canDecide, onClose }: { tender: Tender | null; canDecide: boolean; onClose: () => void }) {
  const router = useRouter();
  const [remarks, setRemarks] = useState("");
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);

  async function decide(decision: "approved" | "rejected") {
    if (!tender) return;
    setBusy(decision);
    const r = await decideApprovalAction(tender.id, decision, remarks);
    setBusy(null);
    if (!r.ok) return toast.error(r.fieldErrors?.remarks ?? r.error);
    toast.success(decision === "approved" ? "Approved" : "Rejected");
    setRemarks("");
    onClose();
    router.refresh();
  }

  const t = tender;
  const cv = t ? contractValue(t.meetingAmounts, t.meetingsCount) : null;
  return (
    <Dialog open={!!t} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Management approval{t ? ` – ${t.code}` : ""}</DialogTitle>
          <DialogDescription>{t?.name} · profit margin is below {MIN_PROFIT_MARGIN}%, so this record cannot be marked Won without approval.</DialogDescription>
        </DialogHeader>
        {t && (
          <div className="grid gap-4">
            <dl className="grid grid-cols-3 gap-3 rounded-lg border p-3 text-sm">
              <div><dt className="text-xs text-muted-foreground">Contract value</dt><dd className="font-medium tabular-nums">{formatMoney(cv)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Exp. project cost</dt><dd className="font-medium tabular-nums">{formatMoney(t.expectedCost)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Profit margin</dt><dd className="font-medium tabular-nums text-destructive">{formatMargin(t.profitMargin)}</dd></div>
            </dl>
            {t.approvalStatus && (
              <p className="text-sm">
                Status: <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${APPROVAL_BADGE[t.approvalStatus]}`}>{APPROVAL_LABEL[t.approvalStatus]}</span>
                {t.approvalBy && t.approvalAt && <span className="ml-2 text-xs text-muted-foreground">by {t.approvalBy} · {formatDateTime(t.approvalAt)}</span>}
              </p>
            )}
            {t.approvalRemarks && <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm">{t.approvalRemarks}</p>}
            {canDecide ? (
              <>
                <Textarea aria-label="Remarks" rows={3} maxLength={1000} placeholder="Remarks (required when rejecting)" value={remarks} onChange={(e) => setRemarks(e.target.value)} disabled={!!busy} />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={onClose} disabled={!!busy}>Close</Button>
                  <Button variant="destructive" onClick={() => void decide("rejected")} disabled={!!busy}>{busy === "rejected" ? <Loader2 className="animate-spin" /> : <XCircle />} Reject</Button>
                  <Button onClick={() => void decide("approved")} disabled={!!busy}>{busy === "approved" ? <Loader2 className="animate-spin" /> : <CheckCircle2 />} Approve</Button>
                </div>
              </>
            ) : (
              <div className="flex justify-end"><Button variant="outline" onClick={onClose}>Close</Button></div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
