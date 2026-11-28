import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/common/page-header";
import { ForbiddenNotice } from "@/components/common/forbidden-notice";
import { TenderForm } from "@/components/marketing/tender-form";
import { requirePageUser } from "@/server/auth";
import { getTender } from "@/server/services/tenders";
import { NotFoundError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";

export const metadata: Metadata = { title: "Edit marketing / tender record" };

export default async function EditTenderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requirePageUser();
  if (!hasPerm(user, PERMS.tenderManage)) return <ForbiddenNotice message="You do not have permission to edit marketing / tender records." />;
  const tender = await getTender(user, id).catch((e) => {
    if (e instanceof NotFoundError) notFound();
    throw e;
  });
  return (
    <>
      <PageHeader title={`Edit ${tender.code}`} description={tender.name} />
      <TenderForm tender={tender} />
    </>
  );
}
