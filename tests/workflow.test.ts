// Marketing -> Design -> Marketing -> Production hand-off workflow, against a REAL PostgreSQL database with RLS enforced.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { sys, sysQuery, pool } from "./helpers";
import { loadSessionUser, type SessionUser } from "../src/server/session-user";
import { createTender, decideApproval, updateTender, getTender } from "../src/server/services/tenders";
import { addLink, deleteLink, handoffRecord, listDepartment, listLinks, setStage } from "../src/server/services/departments";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "../src/lib/errors";

const tag = `wf${Date.now()}`;
let marketing: SessionUser, design: SessionUser, production: SessionUser, nobody: SessionUser, approver: SessionUser;
const roleIds: string[] = [];
const userIds: string[] = [];
const tenderIds: string[] = [];

async function makeUser(name: string, perms: string[]): Promise<SessionUser> {
  const uid = await sys(async (db) => {
    const role = (await db.query(`insert into "proj-dashboard-roles" (code, name) values ($1,$2) returning id`, [`${tag}_${name}`, `${tag} ${name}`])).rows[0].id as string;
    roleIds.push(role);
    if (perms.length)
      await db.query(`insert into "proj-dashboard-role-permissions" (role_id, permission_id) select $1, id from "proj-dashboard-permissions" where code = any($2::text[])`, [role, perms]);
    const u = (await db.query(`insert into "proj-dashboard-users" (email, full_name, is_demo) values ($1,$2,true) returning id`, [`${tag}.${name}@test.invalid`, `${tag} ${name}`])).rows[0].id as string;
    userIds.push(u);
    await db.query(`insert into "proj-dashboard-user-roles" (user_id, role_id) values ($1,$2)`, [u, role]);
    return u;
  });
  const su = await loadSessionUser(uid); // after commit: it reads on its own connection
  if (!su) throw new Error("no session user");
  return su;
}

const form = (over: Record<string, unknown> = {}) => ({
  name: `${tag} Tower`, location: "Riyadh", clientName: "ACME", sourcePerson: "Sam", workType: "civil_pmc", workTypeOther: "", clientRequirement: "design",
  clientRequirementOther: "", startDate: "2026-01-10", meetingsCount: 1, meetingDates: [""], meetingAmounts: [""], finalisedDate: "", status: "new_lead",
  remarks: "", actionNeeded: "", profitMargin: "", quotationRefNo: "", ...over,
});
const holder = async (id: string) => (await sysQuery(`select current_department as d from "proj-dashboard-tenders" where id = $1`, [id])).rows[0].d as string;
const rejects = async (p: Promise<unknown>, cls: new (...a: never[]) => Error, msg?: RegExp) =>
  assert.rejects(p, (e: unknown) => { assert.ok(e instanceof cls, `expected ${cls.name} got ${(e as Error)?.constructor?.name}: ${(e as Error)?.message}`); if (msg) assert.match((e as Error).message, msg); return true; });

before(async () => {
  marketing = await makeUser("marketing", ["tender.manage"]);
  design = await makeUser("design", ["design.manage"]);
  production = await makeUser("production", ["production.manage"]);
  nobody = await makeUser("nobody", []);
  approver = await makeUser("approver", ["tender.view", "tender.approve"]);
});

after(async () => {
  await sys(async (db) => {
    if (tenderIds.length) await db.query(`delete from "proj-dashboard-tenders" where id = any($1::uuid[])`, [tenderIds]);
    await db.query(`delete from "proj-dashboard-notifications" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-logs" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-user-roles" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-users" where id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-role-permissions" where role_id = any($1::uuid[])`, [roleIds]);
    await db.query(`delete from "proj-dashboard-roles" where id = any($1::uuid[])`, [roleIds]);
  });
  await pool.end();
});

describe("Department hand-off workflow", () => {
  let id: string;

  test("a new record of ANY work type starts with Design and is visible there, but not to Production", async () => {
    const r = await createTender(marketing, form({ workType: "civil_pmc" }));
    id = r.id;
    tenderIds.push(id);
    assert.equal(await holder(id), "design");
    const d = await listDepartment(design, "design", { q: tag, page: 1, pageSize: 10, sort: "updated", dir: "desc" });
    assert.equal(d.items.length, 1);
    assert.equal(d.items[0].stages.length, 1, "one approval stage even before any meeting");
    assert.equal(d.items[0].stages[0].status, "pending");
    const p = await listDepartment(production, "production", { q: tag, page: 1, pageSize: 10, sort: "updated", dir: "desc" });
    assert.equal(p.items.length, 0);
  });

  test("Design must work on the latest approval before returning the record", async () => {
    await rejects(handoffRecord(design, id, "marketing"), ConflictError, /Set the 1st Action to Submitted/);
    await setStage(design, id, "design", 1, { status: "submitted", remarks: "Drawings OK", tasks: ["design"] });
    await handoffRecord(design, id, "marketing");
    assert.equal(await holder(id), "marketing");
    const n = await sysQuery(`select count(*)::int as n from "proj-dashboard-notifications" where user_id = $1 and type = 'tender.workflow'`, [marketing.id]);
    assert.ok(n.rows[0].n >= 1, "Marketing is notified about the approval / return");
  });

  test("Design can edit its approvals at any time, but cannot invent stages", async () => {
    await setStage(design, id, "design", 1, { status: "submitted", remarks: "Corrected while with Marketing", tasks: ["design"] }); // approvals stay editable
    await handoffRecord(marketing, id, "design");
    await rejects(setStage(design, id, "design", 2, { status: "submitted", remarks: "", tasks: ["design"] }), ValidationError);
    await rejects(setStage(design, id, "design", 1, { status: "bogus", remarks: "" }), ValidationError);
    await handoffRecord(design, id, "marketing"); // stage 1 was already approved, so the record can go back
  });

  test("a new meeting sends the record back to Design with a new approval stage and a notification", async () => {
    await updateTender(marketing, id, form({ meetingsCount: 1, meetingDates: ["2026-02-01"], meetingAmounts: ["1000"] }));
    assert.equal(await holder(id), "design");
    const before = (await sysQuery(`select count(*)::int as n from "proj-dashboard-notifications" where user_id = $1`, [design.id])).rows[0].n;
    assert.ok(before >= 1, "Design is notified");
    await updateTender(marketing, id, form({ meetingsCount: 2, meetingDates: ["2026-02-01", "2026-03-01"], meetingAmounts: ["1000", "900"] }));
    const d = await listDepartment(design, "design", { q: tag, page: 1, pageSize: 10, sort: "updated", dir: "desc" });
    assert.equal(d.items[0].stages.length, 2);
    assert.equal(d.items[0].stages[1].status, "pending");
    await rejects(handoffRecord(design, id, "marketing"), ConflictError, /Set the 2nd Action/);
  });

  test("only Marketing can send a record to Production; Production then sees it and has its own approvals", async () => {
    await setStage(design, id, "design", 2, { status: "submitted", remarks: "Revise the layout", tasks: ["design"] });
    await handoffRecord(design, id, "marketing");
    await rejects(handoffRecord(design, id, "production"), ConflictError, /Won/); // not Won yet
    await rejects(handoffRecord(nobody, id, "marketing"), NotFoundError); // RLS hides the record entirely
    await updateTender(marketing, id, form({ status: "won", meetingsCount: 2, meetingDates: ["2026-02-01", "2026-03-01"], meetingAmounts: ["1000", "900"] }));
    assert.equal(await holder(id), "design", "marking a record Won sends it to Design");
    await rejects(handoffRecord(marketing, id, "design"), ConflictError, /already with Design/);
    await setStage(design, id, "design", 2, { status: "submitted", remarks: "", tasks: ["design", "boq"] });
    await handoffRecord(design, id, "production");
    assert.equal(await holder(id), "production");
    const p = await listDepartment(production, "production", { q: tag, page: 1, pageSize: 10, sort: "updated", dir: "desc" });
    assert.equal(p.items.length, 1);
    assert.equal(p.items[0].stages.length, 2);
    await setStage(production, id, "production", 2, { status: "submitted", remarks: "Can fabricate", tasks: ["design"] });
    await rejects(setStage(design, id, "production", 1, { status: "submitted", remarks: "", tasks: ["design"] }), ForbiddenError);
    await handoffRecord(production, id, "marketing");
    assert.equal(await holder(id), "marketing");
    const back = await getTender(marketing, id);
    assert.equal(back.currentDepartment, "marketing");
    assert.equal(back.returnedFrom, "production");
    assert.ok(back.returnedAt, "the return date is visible to Marketing");
    assert.equal(back.designUpdate.status, "submitted", "Marketing sees Design's status");
    assert.deepEqual(back.designUpdate.tasks, ["design", "boq"], "...and the tasks Design finished");
    assert.equal(back.productionUpdate?.status, "submitted", "...and Production's, once the record was sent there");
  });

  test("tasks done are saved as a multi-select, and a re-sent record starts Pending again", async () => {
    await handoffRecord(marketing, id, "design");
    await setStage(design, id, "design", 2, { status: "submitted", remarks: "", tasks: ["boq", "dwg_pdf"] });
    await rejects(setStage(design, id, "design", 2, { status: "submitted", remarks: "", tasks: ["bogus"] }), ValidationError);
    const d = await listDepartment(design, "design", { q: tag, page: 1, pageSize: 10, sort: "updated", dir: "desc" });
    assert.deepEqual(d.items[0].stages[1].tasks, ["dwg_pdf", "boq"]);
    await handoffRecord(design, id, "marketing");
    await handoffRecord(marketing, id, "design");
    const again = await listDepartment(design, "design", { q: tag, page: 1, pageSize: 10, sort: "updated", dir: "desc" });
    assert.equal(again.items[0].stages[1].status, "pending");
    assert.deepEqual(again.items[0].stages[1].tasks, []);
    await setStage(design, id, "design", 2, { status: "submitted", remarks: "", tasks: ["design"] });
    await handoffRecord(design, id, "marketing"); // leave the record with Marketing for the next test
  });

  test("Design and Production attach drive links (https only) instead of files", async () => {
    await rejects(addLink(design, id, "design", { title: "x", url: "javascript:alert(1)" }), ValidationError);
    await rejects(addLink(design, id, "design", { title: "x", url: "http://drive.google.com/a" }), ValidationError);
    await rejects(addLink(marketing, id, "design", { title: "x", url: "https://drive.google.com/a" }), ForbiddenError);
    const { id: linkId } = await addLink(design, id, "design", { title: "", url: "https://drive.google.com/drive/folders/abc" });
    const l = await listLinks(design, id, "design");
    assert.equal(l.links.length, 1);
    assert.equal(l.links[0].title, "drive.google.com", "title defaults to the host");
    assert.equal((await listLinks(production, id, "production")).links.length, 0, "links belong to one department");
    const d = await listDepartment(design, "design", { q: tag, page: 1, pageSize: 10, sort: "updated", dir: "desc" });
    assert.equal(d.items[0].linkCount, 1);
    await deleteLink(design, linkId);
    assert.equal((await listLinks(design, id, "design")).links.length, 0);
  });

  test("the database refuses a direct change of the holder from a department user (RLS + function guard)", async () => {
    const { withUser } = await import("../src/lib/db");
    const r = await withUser(design.id, (db) => db.query(`update "proj-dashboard-tenders" set current_department = 'production' where id = $1`, [id]));
    assert.equal(r.rowCount, 0, "RLS: Design has no update policy on tenders");
    assert.equal(await holder(id), "marketing");
    await rejects(withUser(design.id, (db) => db.query(`select app_tender_handoff($1, 'production')`, [id])), ForbiddenError);
  });
});

describe("Low profit margin needs management approval", () => {
  let id: string;
  const low = (over: Record<string, unknown> = {}) => form({ name: `${tag} Low margin`, clientName: "ACME", meetingAmounts: ["1000"], profitMargin: "10", ...over });

  test("a record below 20% is sent to management and cannot be marked Won until approved", async () => {
    const r = await createTender(marketing, low());
    id = r.id;
    tenderIds.push(id);
    assert.equal((await getTender(marketing, id)).approvalStatus, "pending");
    assert.equal((await getTender(marketing, id)).expectedCost, "900.00", "cost = contract value less the margin");
    const n = await sysQuery(`select count(*)::int as n from "proj-dashboard-notifications" where user_id = $1 and type = 'tender.approval'`, [approver.id]);
    assert.ok(n.rows[0].n >= 1, "management is notified");
    await rejects(updateTender(marketing, id, low({ status: "won" })), ValidationError, /management approval/);
    await rejects(createTender(marketing, low({ status: "won" })), ValidationError, /management approval/);
  });

  test("only management can decide; a rejection needs a reason; approval lets the record be Won", async () => {
    await rejects(decideApproval(marketing, id, "approved", ""), ForbiddenError);
    await rejects(decideApproval(approver, id, "rejected", ""), ValidationError);
    await decideApproval(approver, id, "rejected", "Margin too thin");
    const rej = await getTender(marketing, id);
    assert.equal(rej.approvalStatus, "rejected");
    assert.equal(rej.approvalRemarks, "Margin too thin");
    await rejects(updateTender(marketing, id, low({ status: "won" })), ValidationError);
    await updateTender(marketing, id, low({ remarks: "same numbers" })); // nothing money-related changed: the decision stays
    assert.equal((await getTender(marketing, id)).approvalStatus, "rejected");
    await updateTender(marketing, id, low({ profitMargin: "12" })); // a changed margin asks again
    assert.equal((await getTender(marketing, id)).approvalStatus, "pending");
    await decideApproval(approver, id, "approved", "OK for this client");
    await updateTender(marketing, id, low({ profitMargin: "12", status: "won" }));
    assert.equal((await getTender(marketing, id)).status, "won");
  });

  test("a margin of 20% or more needs no approval, and the database refuses a direct approval", async () => {
    const ok = await createTender(marketing, low({ name: `${tag} Fine margin`, profitMargin: "20" }));
    tenderIds.push(ok.id);
    assert.equal((await getTender(marketing, ok.id)).approvalStatus, null);
    await rejects(decideApproval(approver, ok.id, "approved", ""), ValidationError);
    const { withUser } = await import("../src/lib/db");
    await rejects(withUser(marketing.id, (db) => db.query(`update "proj-dashboard-tenders" set approval_status = 'approved' where id = $1`, [ok.id])), ForbiddenError);
  });
});
