import "server-only";
import { withUser, type Db } from "@/lib/db";
import { ForbiddenError, NotFoundError, ValidationError } from "@/lib/errors";
import { PERMS, hasPerm } from "@/lib/permissions";
import { TENDER_WORK_TYPE_LABEL, TENDER_WORK_TYPES, type TenderWorkType } from "@/lib/tender-constants";
import { enquirySchema } from "@/lib/enquiry-schema";
import { assertPerm, type SessionUser } from "@/server/session-user";
import { diff, logActivity } from "@/server/activity";

export type Enquiry = {
  id: string; code: string; date: string | null; name: string; location: string | null; clientName: string | null; sourcePerson: string | null;
  workType: TenderWorkType; workTypeOther: string | null; qty: string | null; approvedBudget: string | null; predictionRate: string | null; updatedAt: string;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SORTS: Record<string, string> = {
  code: "e.code", date: "e.enquiry_date", name: "e.name", location: "e.location", client: "e.client_name", source: "e.source_person", qty: "e.qty", budget: "e.approved_budget", type: "e.work_type", rate: "e.prediction_rate", updated: "e.updated_at",
};
const nul = (s: string) => (s ? s : null);

function assertView(user: SessionUser) {
  if (!hasPerm(user, PERMS.tenderView) && !hasPerm(user, PERMS.tenderManage)) throw new ForbiddenError();
}
function parse(raw: unknown) {
  const r = enquirySchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    r.error.issues.forEach((i) => (fe[String(i.path[0])] ??= i.message));
    throw new ValidationError("Please correct the highlighted fields.", fe);
  }
  const v = r.data;
  return { ...v, workTypeOther: v.workType === "other" ? v.workTypeOther : "" };
}
const map = (x: Record<string, unknown>): Enquiry => ({
  id: x.id as string, code: x.code as string, date: x.enquiry_date ? String(x.enquiry_date).slice(0, 10) : null, name: x.name as string, location: (x.location as string | null) ?? null, clientName: (x.client_name as string | null) ?? null,
  sourcePerson: (x.source_person as string | null) ?? null, workType: x.work_type as TenderWorkType, workTypeOther: (x.work_type_other as string | null) ?? null,
  qty: (x.qty as string | null) ?? null, approvedBudget: x.approved_budget === null || x.approved_budget === undefined ? null : String(Number(x.approved_budget)),
  predictionRate: x.prediction_rate === null || x.prediction_rate === undefined ? null : String(Number(x.prediction_rate)), updatedAt: x.updated_at as string,
});
const comparable = (e: Enquiry) => ({
  date: e.date ?? "", name: e.name, location: e.location ?? "", clientName: e.clientName ?? "", sourcePerson: e.sourcePerson ?? "", workType: e.workType,
  workTypeOther: e.workTypeOther ?? "", qty: e.qty ?? "", approvedBudget: e.approvedBudget ?? "", predictionRate: e.predictionRate ?? "",
});
const incoming = (i: ReturnType<typeof parse>) => ({
  date: i.enquiryDate, name: i.name, location: i.location, clientName: i.clientName, sourcePerson: i.sourcePerson, workType: i.workType, workTypeOther: i.workTypeOther, qty: i.qty, approvedBudget: i.approvedBudget === "" ? "" : String(Number(i.approvedBudget)),
  predictionRate: i.predictionRate === "" ? "" : String(Number(i.predictionRate)),
});

export async function listEnquiries(user: SessionUser, opts: { q?: string; page: number; pageSize: number; sort: string; dir: "asc" | "desc" }) {
  assertView(user);
  const params: unknown[] = [];
  const where: string[] = [];
  const q = opts.q?.trim();
  if (q) {
    params.push(`%${q.replace(/[%_\\]/g, "\\$&")}%`);
    where.push(`(e.code ilike $1 or e.name ilike $1 or e.client_name ilike $1 or e.qty ilike $1 or e.location ilike $1 or e.source_person ilike $1)`);
  }
  const w = where.length ? `where ${where.join(" and ")}` : "";
  const order = `${SORTS[opts.sort] ?? SORTS.code} ${opts.dir === "asc" ? "asc" : "desc"} nulls last, e.code desc`;
  return withUser(user.id, async (db) => {
    const total = (await db.query(`select count(*)::int as n from "proj-dashboard-tender-enquiries" e ${w}`, params)).rows[0].n as number;
    const rows = (await db.query(
      `select e.* from "proj-dashboard-tender-enquiries" e ${w} order by ${order} limit ${opts.pageSize} offset ${(opts.page - 1) * opts.pageSize}`, params,
    )).rows;
    return { items: rows.map(map), total, page: opts.page, pageSize: opts.pageSize };
  });
}

/** Next number: PHEPPL-TEN-001, PHEPPL-TEN-002 ... */
async function nextCode(db: Db) {
  await db.query(`select pg_advisory_xact_lock(hashtext('proj-dashboard-enquiry-code'))`);
  const r = await db.query(`select coalesce(max(substring(code from '[0-9]+$')::int), 0) + 1 as n from "proj-dashboard-tender-enquiries" where code like 'PHEPPL-TEN-%'`);
  return `PHEPPL-TEN-${String(r.rows[0].n).padStart(3, "0")}`;
}

export async function createEnquiry(user: SessionUser, raw: unknown) {
  assertPerm(user, PERMS.tenderManage);
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const code = await nextCode(db);
    const r = await db.query(
      `insert into "proj-dashboard-tender-enquiries" (code, name, location, client_name, source_person, work_type, work_type_other, prediction_rate, created_by, updated_by, qty, approved_budget, enquiry_date)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9,$10,$11,coalesce($12::date, current_date)) returning id`,
      [code, i.name, nul(i.location), nul(i.clientName), nul(i.sourcePerson), i.workType, nul(i.workTypeOther), nul(i.predictionRate), user.id, nul(i.qty), nul(i.approvedBudget), nul(i.enquiryDate)],
    );
    await logActivity(db, user, { action: "enquiry.create", entityType: "tender_enquiry", entityId: r.rows[0].id, summary: `Created tender enquiry ${code} – ${i.name}`, next: incoming(i) });
    return { id: r.rows[0].id as string, code };
  });
}

export async function updateEnquiry(user: SessionUser, id: string, raw: unknown) {
  assertPerm(user, PERMS.tenderManage);
  if (!UUID.test(id)) throw new NotFoundError();
  const i = parse(raw);
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select e.* from "proj-dashboard-tender-enquiries" e where e.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const u = await db.query(
      `update "proj-dashboard-tender-enquiries" set name=$2, location=$3, client_name=$4, source_person=$5, work_type=$6, work_type_other=$7, prediction_rate=$8, updated_by=$9, qty=$10, approved_budget=$11, enquiry_date=$12 where id=$1`,
      [id, i.name, nul(i.location), nul(i.clientName), nul(i.sourcePerson), i.workType, nul(i.workTypeOther), nul(i.predictionRate), user.id, nul(i.qty), nul(i.approvedBudget), nul(i.enquiryDate)],
    );
    if (u.rowCount === 0) throw new ForbiddenError();
    const d = diff(comparable(cur), incoming(i));
    if (d.changed.length)
      await logActivity(db, user, {
        action: "enquiry.update", entityType: "tender_enquiry", entityId: id,
        summary: `Updated tender enquiry ${cur.code} – ${i.name} (${d.changed.join(", ")})`, previous: d.previous, next: d.next,
      });
    return { id };
  });
}

export async function deleteEnquiry(user: SessionUser, id: string) {
  assertPerm(user, PERMS.tenderManage);
  if (!UUID.test(id)) throw new NotFoundError();
  return withUser(user.id, async (db) => {
    const row = (await db.query(`select e.* from "proj-dashboard-tender-enquiries" e where e.id = $1`, [id])).rows[0];
    if (!row) throw new NotFoundError();
    const cur = map(row);
    const d = await db.query(`delete from "proj-dashboard-tender-enquiries" where id = $1`, [id]);
    if (d.rowCount === 0) throw new ForbiddenError();
    await logActivity(db, user, { action: "enquiry.delete", entityType: "tender_enquiry", entityId: id, summary: `Deleted tender enquiry ${cur.code} – ${cur.name}`, previous: comparable(cur) });
  });
}

/** Numbers for the Tender Enquiries block of the Marketing & Tender overview. */
export async function getEnquiriesOverview(user: SessionUser) {
  assertView(user);
  return withUser(user.id, async (db) => {
    const t = (await db.query(
      `select count(*)::int as total, avg(prediction_rate) as avg_rate,
              count(*) filter (where prediction_rate >= 70)::int as high, count(*) filter (where prediction_rate >= 40 and prediction_rate < 70)::int as medium,
              count(*) filter (where prediction_rate < 40)::int as low, count(*) filter (where prediction_rate is null)::int as unrated,
              coalesce(sum(approved_budget), 0) as budget, coalesce(sum(approved_budget) filter (where prediction_rate >= 70), 0) as budget_high, count(approved_budget)::int as with_budget,
              count(*) filter (where date_trunc('month', created_at) = date_trunc('month', now()))::int as this_month
         from "proj-dashboard-tender-enquiries"`,
    )).rows[0];
    const types = (await db.query(`select work_type as k, count(*)::int as n from "proj-dashboard-tender-enquiries" group by work_type`)).rows;
    const recent = (await db.query(`select e.* from "proj-dashboard-tender-enquiries" e order by e.created_at desc limit 5`)).rows;
    return {
      total: t.total as number, avgRate: t.avg_rate === null ? null : Number(t.avg_rate), high: t.high as number, medium: t.medium as number, low: t.low as number,
      unrated: t.unrated as number, budget: Number(t.budget), budgetHigh: Number(t.budget_high), withBudget: t.with_budget as number, thisMonth: t.this_month as number,
      byType: TENDER_WORK_TYPES.map((k) => ({ label: TENDER_WORK_TYPE_LABEL[k], n: (types.find((r) => r.k === k)?.n as number | undefined) ?? 0 })),
      recent: recent.map(map),
    };
  });
}
