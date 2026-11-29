import type { Metadata } from "next";
import { DepartmentOverviewPage } from "@/components/departments/department-pages";

export const metadata: Metadata = { title: "Design Department – Overview" };

export default function DesignOverviewPage() {
  return <DepartmentOverviewPage dept="design" />;
}
