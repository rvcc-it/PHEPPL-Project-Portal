// Purchases on Won projects, against a REAL PostgreSQL database with RLS enforced.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { sys, sysQuery, pool } from "./helpers";
import { loadSessionUser, type SessionUser } from "../src/server/session-user";
import { createTender } from "../src/server/services/tenders";
import { createPurchase, deletePurchase, getPurchasesOverview, listProjectPurchases, listPurchaseExpenses, listPurchaseProjects, updatePurchase } from "../src/server/services/purchases";
import { ConflictError, ForbiddenError, ValidationError } from "../src/lib/errors";

const tag = `pur${Date.now()}`;
let admin: SessionUser, buyer: SessionUser, viewer: SessionUser, nobody: SessionUser, accountant: SessionUser;
const roleIds: string[] = [];
const userIds: string[] = [];
const tenderIds: string[] = [];
let wonProject: string;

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
  const su = await loadSessionUser(uid);
  if (!su) throw new Error("no session user");
  return su;
}
const tender = (over: Record<string, unknown> = {}) => ({
  name: `${tag} Tower`, location: "Riyadh", clientName: "ACME", sourcePerson: "Sam", workType: "civil_pmc", workTypeOther: "", clientRequirement: "design",
  clientRequirementOther: "", startDate: "2026-01-10", meetingsCount: 1, meetingDates: [""], meetingAmounts: [""], finalisedDate: "", status: "new_lead",
  remarks: "", actionNeeded: "", profitMargin: "", quotationRefNo: "", ...over,
});
const rejects = async (p: Promise<unknown>, cls: new (...a: never[]) => Error) =>
  assert.rejects(p, (e: unknown) => { assert.ok(e instanceof cls, `expected ${cls.name} got ${(e as Error)?.constructor?.name}: ${(e as Error)?.message}`); return true; });
const buy = (over: Record<string, unknown> = {}) => ({ purchaseDate: "2026-12-01", supplier: "Steel Co", description: `${tag} steel plates`, amount: "5000", additionalCost: "", status: "planned", remarks: "", ...over });
const opts = { q: tag, page: 1, pageSize: 25, sort: "code", dir: "asc" as const };

before(async () => {
  admin = await makeUser("admin", ["tender.manage"]);
  buyer = await makeUser("buyer", ["purchases.manage"]);
  viewer = await makeUser("viewer", ["purchases.view"]);
  nobody = await makeUser("nobody", []);
  accountant = await makeUser("accountant", ["accounts.view"]);
  const won = await createTender(admin, tender({ status: "won" }));
  tenderIds.push(won.id);
  wonProject = (await sysQuery(`select id from "proj-dashboard-projects" where tender_id = $1`, [won.id])).rows[0].id as string;
  tenderIds.push((await createTender(admin, tender({ name: `${tag} Lead only` }))).id);
});

after(async () => {
  await sys(async (db) => {
    await db.query(`delete from "proj-dashboard-projects" where tender_id = any($1::uuid[])`, [tenderIds]);
    await db.query(`delete from "proj-dashboard-tenders" where id = any($1::uuid[])`, [tenderIds]);
    await db.query(`delete from "proj-dashboard-notifications" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-logs" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-user-roles" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-users" where id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-role-permissions" where role_id = any($1::uuid[])`, [roleIds]);
    await db.query(`delete from "proj-dashboard-roles" where id = any($1::uuid[])`, [roleIds]);
  });
  await pool.end();
});

describe("Purchases on Won projects", () => {
  test("only Won projects are listed, and purchases are numbered 1st, 2nd, ...", async () => {
    const l = await listPurchaseProjects(buyer, opts);
    assert.equal(l.items.length, 1, "the lead-only record has no project");
    const a = await createPurchase(buyer, wonProject, buy());
    const b = await createPurchase(buyer, wonProject, buy({ description: `${tag} bolts`, amount: "250.50", status: "ordered" }));
    assert.deepEqual([a.no, b.no], [1, 2]);
    const p = (await listPurchaseProjects(buyer, opts)).items[0];
    assert.equal(p.purchases.length, 2);
    assert.equal(p.total, 5250.5);
    assert.equal((await listProjectPurchases(buyer, wonProject)).canManage, true);
  });

  test("edit, delete and renumber", async () => {
    const before = (await listProjectPurchases(buyer, wonProject)).purchases;
    await updatePurchase(buyer, before[0].id, buy({ status: "delivered" }));
    assert.equal((await listProjectPurchases(buyer, wonProject)).purchases[0].status, "delivered");
    await createPurchase(buyer, wonProject, buy({ description: `${tag} cables` }));
    await deletePurchase(buyer, before[0].id);
    assert.deepEqual((await listProjectPurchases(buyer, wonProject)).purchases.map((x) => x.no), [1, 2]);
  });

  test("validation, Won-only and permissions", async () => {
    await rejects(createPurchase(buyer, wonProject, buy({ amount: "0" })), ValidationError);
    await rejects(createPurchase(buyer, wonProject, buy({ status: "bogus" })), ValidationError);
    await rejects(createPurchase(buyer, wonProject, buy({ description: "" })), ValidationError);
    const lead = (await sysQuery(`select id from "proj-dashboard-projects" where tender_id is null limit 1`)).rows[0]?.id as string | undefined;
    if (lead) await rejects(createPurchase(buyer, lead, buy()), ConflictError);
    await rejects(createPurchase(viewer, wonProject, buy()), ForbiddenError);
    assert.equal((await listPurchaseProjects(viewer, opts)).items.length, 1, "a viewer can read");
    await rejects(listPurchaseProjects(nobody, opts), ForbiddenError);
    await rejects(getPurchasesOverview(nobody), ForbiddenError);
    assert.ok((await getPurchasesOverview(viewer)).purchases >= 2);
  });
});

describe("Purchases in Accounts", () => {
  test("Accounts sees purchase expenses project by project (read only); planned purchases are not expenses", async () => {
    await createPurchase(buyer, wonProject, buy({ description: `${tag} paid item`, amount: "1000", status: "paid" }));
    await createPurchase(buyer, wonProject, buy({ description: `${tag} future item`, amount: "400", status: "planned" }));
    const e = await listPurchaseExpenses(accountant, { q: tag, page: 1, pageSize: 25, sort: "spend", dir: "desc" });
    assert.equal(e.items.length, 1);
    assert.ok(e.items[0].paid >= 1000);
    assert.ok(e.items[0].planned >= 400, "planned purchases are shown separately");
    assert.equal(e.items[0].spend - e.items[0].paid, e.items[0].due);
    assert.equal((await listProjectPurchases(accountant, wonProject)).canManage, false, "Accounts cannot change purchases");
    await rejects(createPurchase(accountant, wonProject, buy()), ForbiddenError);
    await rejects(listPurchaseExpenses(viewer, { q: tag, page: 1, pageSize: 25, sort: "spend", dir: "desc" }), ForbiddenError);
  });
});
