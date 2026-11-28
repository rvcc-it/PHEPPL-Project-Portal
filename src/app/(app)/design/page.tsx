import type { Metadata } from "next";
import { PencilRuler } from "lucide-react";
import { DepartmentPage } from "@/components/common/department-placeholder";
import { PERMS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Design Department" };

export default function DesignPage() {
  return <DepartmentPage title="Design Department" description="Design work for won projects." icon={PencilRuler} perm={PERMS.designView} />;
}
