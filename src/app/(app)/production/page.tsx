import type { Metadata } from "next";
import { Factory } from "lucide-react";
import { DepartmentPage } from "@/components/common/department-placeholder";
import { PERMS } from "@/lib/permissions";

export const metadata: Metadata = { title: "Production Department" };

export default function ProductionPage() {
  return <DepartmentPage title="Production Department" description="Fabrication and production work for won projects." icon={Factory} perm={PERMS.productionView} />;
}
