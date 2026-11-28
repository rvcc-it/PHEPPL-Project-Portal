import type { Metadata } from "next";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { TenderForm } from "@/components/marketing/tender-form";
import { requirePageUser } from "@/server/auth";
import { PERMS, hasPerm } from "@/lib/permissions";

export const metadata: Metadata = { title: "New marketing / tender record" };

export default async function NewTenderPage() {
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.tenderManage)) return <ForbiddenNotice message="You do not have permission to create marketing / tender records." />;
  return (
    <>
      <PageHeader title="New marketing / tender record" description="Fill in the lead details. The project code (PHEPPL-YY-001) is generated automatically when you save." />
      <TenderForm />
    </>
  );
}
