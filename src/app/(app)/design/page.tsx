import type { Metadata } from "next";
import { DepartmentListPage } from "@/components/departments/department-pages";
import type { SP } from "@/lib/search-params";

export const metadata: Metadata = { title: "Design Projects" };

export default function DesignPage({ searchParams }: { searchParams: Promise<SP> }) {
  return <DepartmentListPage dept="design" searchParams={searchParams} />;
}
