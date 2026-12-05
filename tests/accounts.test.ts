// Accounts: monthly company expenses, against a REAL PostgreSQL database with RLS enforced.
import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import { sys, pool } from "./helpers";
import { loadSessionUser, type SessionUser } from "../src/server/session-user";
import { createExpense, deleteExpense, getAccountsOverview, listExpenses, updateExpense } from "../src/server/services/expenses";
import { ForbiddenError, ValidationError } from "../src/lib/errors";

const tag = `acc${Date.now()}`;
let manager: SessionUser, viewer: SessionUser, nobody: SessionUser;
const roleIds: string[] = [];
const userIds: string[] = [];
const expenseIds: string[] = [];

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
const rejects = async (p: Promise<unknown>, cls: new (...a: never[]) => Error) =>
  assert.rejects(p, (e: unknown) => { assert.ok(e instanceof cls, `expected ${cls.name} got ${(e as Error)?.constructor?.name}: ${(e as Error)?.message}`); return true; });
const opts = { page: 1, pageSize: 25, sort: "month", dir: "desc" as const };

before(async () => {
  manager = await makeUser("manager", ["accounts.manage"]);
  viewer = await makeUser("viewer", ["accounts.view"]);
  nobody = await makeUser("nobody", []);
});

after(async () => {
  await sys(async (db) => {
    await db.query(`delete from "proj-dashboard-company-expenses" where description like $1`, [`${tag}%`]);
    await db.query(`delete from "proj-dashboard-logs" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-user-roles" where user_id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-users" where id = any($1::uuid[])`, [userIds]);
    await db.query(`delete from "proj-dashboard-role-permissions" where role_id = any($1::uuid[])`, [roleIds]);
    await db.query(`delete from "proj-dashboard-roles" where id = any($1::uuid[])`, [roleIds]);
  });
  await pool.end();
});

describe("Accounts – company expenses", () => {
  test("a manager adds, edits and deletes monthly expenses; the overview totals them", async () => {
    const a = await createExpense(manager, { month: "2026-12", category: "overhead", description: `${tag} overhead`, amount: "1500.50" });
    const b = await createExpense(manager, { month: "2026-12", category: "rent", description: `${tag} rent`, amount: "20000" });
    expenseIds.push(a.id, b.id);
    const l = await listExpenses(manager, { ...opts, q: tag });
    assert.equal(l.items.length, 2);
    assert.equal(l.sum, 21500.5);
    assert.equal(l.items.find((x) => x.id === a.id)?.month, "2026-12");
    await updateExpense(manager, a.id, { month: "2026-11", category: "other", description: `${tag} other`, amount: "2000" });
    const m = await listExpenses(manager, { ...opts, q: tag, month: "2026-11" });
    assert.equal(m.items.length, 1);
    assert.equal(m.items[0].category, "other");
    const o = await getAccountsOverview(manager);
    assert.equal(o.months.length, 6);
    assert.equal(o.categories.length, 7);
    await deleteExpense(manager, a.id);
    await deleteExpense(manager, b.id);
    assert.equal((await listExpenses(manager, { ...opts, q: tag })).items.length, 0);
  });

  test("invalid input is rejected", async () => {
    await rejects(createExpense(manager, { month: "2026-13", category: "rent", description: "", amount: "10" }), ValidationError);
    await rejects(createExpense(manager, { month: "2026-12", category: "bogus", description: "", amount: "10" }), ValidationError);
    await rejects(createExpense(manager, { month: "2026-12", category: "rent", description: "", amount: "0" }), ValidationError);
    await rejects(createExpense(manager, { month: "2026-12", category: "rent", description: "", amount: "-5" }), ValidationError);
  });

  test("a viewer can read but not change; others see nothing", async () => {
    const e = await createExpense(manager, { month: "2026-12", category: "utilities", description: `${tag} power`, amount: "300" });
    expenseIds.push(e.id);
    assert.equal((await listExpenses(viewer, { ...opts, q: tag })).items.length, 1);
    await rejects(createExpense(viewer, { month: "2026-12", category: "rent", description: "", amount: "10" }), ForbiddenError);
    await rejects(deleteExpense(viewer, e.id), ForbiddenError);
    await rejects(listExpenses(nobody, opts), ForbiddenError);
    await rejects(getAccountsOverview(nobody), ForbiddenError);
    assert.equal((await getAccountsOverview(viewer)).payroll, null, "payroll (salaries) needs HR access");
  });
});
