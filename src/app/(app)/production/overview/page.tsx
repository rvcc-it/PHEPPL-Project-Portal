import type { Metadata } from "next";
import { DepartmentOverviewPage } from "@/components/departments/department-pages";

export const metadata: Metadata = { title: "Production Department – Overview" };

export default function ProductionOverviewPage() {
  return <DepartmentOverviewPage dept="production" />;
}
