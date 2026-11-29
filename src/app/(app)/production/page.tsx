import type { Metadata } from "next";
import { DepartmentListPage } from "@/components/departments/department-pages";
import type { SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Production Projects" };

export default function ProductionPage({ searchParams }: { searchParams: Promise<SP> }) {
  return <DepartmentListPage dept="production" searchParams={searchParams} />;
}
