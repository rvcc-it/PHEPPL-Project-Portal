"use client";
import { ScrollText } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { NativeSelect } from "@/components/common/native-select";
import { Pagination } from "@/components/common/pagination";
import { useUrlState } from "@/hooks/use-url-state";
import { formatDateTime } from "@/lib/format";
import type { ActivityItem } from "@/server/services/activity-log";

export const AUDIT_MODULES: { value: string; label: string }[] = [
  { value: "tender.", label: "Marketing & Tender" },
  { value: "project.", label: "Projects" },
  { value: "member.", label: "Project teams" },
  { value: "document.", label: "Documents" },
  { value: "staff.", label: "HR – Staff" },
  { value: "asset.", label: "HR – Assets" },
  { value: "user.", label: "Users" },
  { value: "role.", label: "Roles & permissions" },
  { value: "category.", label: "Categories" },
  { value: "setting", label: "Settings" },
  { value: "auth.", label: "Sign-ins" },
];

const show = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "object" ? JSON.stringify(v) : String(v));

function Changes({ a }: { a: ActivityItem }) {
  const next = a.next ?? {};
  const prev = a.previous ?? {};
  const keys = Object.keys(next).filter((k) => k in prev);
  if (!keys.length) return <span className="text-muted-foreground">—</span>;
  return (
    <ul className="space-y-0.5 text-xs">
      {keys.slice(0, 8).map((k) => (
        <li key={k}>
          <span className="font-medium">{k}</span>: <span className="text-muted-foreground line-through">{show(prev[k])}</span> → <span>{show(next[k])}</span>
        </li>
      ))}
      {keys.length > 8 && <li className="text-muted-foreground">+{keys.length - 8} more</li>}
    </ul>
  );
}

export function AuditTable({
  items, total, page, pageSize, users,
}: { items: ActivityItem[]; total: number; page: number; pageSize: number; users: { id: string; name: string }[] }) {
  const { update, params } = useUrlState();
  return (
    <section className="rounded-xl border bg-card shadow-card">
      <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:p-4">
        <NativeSelect className="w-52" aria-label="Filter by module" value={params.get("module") ?? ""} onChange={(e) => update({ module: e.target.value || null })}>
          <option value="">All modules</option>
          {AUDIT_MODULES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </NativeSelect>
        <NativeSelect className="w-56" aria-label="Filter by user" value={params.get("user") ?? ""} onChange={(e) => update({ user: e.target.value || null })}>
          <option value="">All users</option>
          {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </NativeSelect>
      </div>
      {items.length === 0 ? (
        <EmptyState icon={ScrollText} title="No audit entries" description="Nothing has been recorded for the selected filters." />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="whitespace-nowrap">When</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Action</TableHead>
                <TableHead>Details</TableHead>
                <TableHead>Changes</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.map((a) => (
                <TableRow key={a.id}>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{formatDateTime(a.createdAt)}</TableCell>
                  <TableCell className="whitespace-nowrap font-medium">{a.userName}</TableCell>
                  <TableCell><code className="rounded bg-muted px-1.5 py-0.5 text-[11px] whitespace-nowrap">{a.action}</code></TableCell>
                  <TableCell className="min-w-64 max-w-md">{a.summary}{a.projectCode ? <span className="text-muted-foreground"> · {a.projectCode}</span> : null}</TableCell>
                  <TableCell className="min-w-56 max-w-sm"><Changes a={a} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <Pagination total={total} page={page} pageSize={pageSize} noun="entries" />
    </section>
  );
}
