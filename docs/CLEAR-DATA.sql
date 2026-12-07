-- CLEAR-DATA.sql
-- Deletes all business data: Marketing & Tender, Design, Production, Projects (+ documents, members, financials),
-- HR (employees, assets) and Accounts (company expenses).
--
-- KEPT: users, roles & permissions, sessions / credentials, audit log, settings, document & project categories, saved filters.
--
-- !! THIS CANNOT BE UNDONE. Take a backup first (e.g. pg_dump) and run it as the database owner (postgres), not as the app role.
-- !! It uses DELETE (not TRUNCATE ... CASCADE) on purpose: TRUNCATE CASCADE would also empty the audit log.

begin;

-- Marketing & Tender workflow (Design / Production work hangs off these records)
delete from "proj-dashboard-tender-links";
delete from "proj-dashboard-tender-stages";
delete from "proj-dashboard-tender-files";

-- Projects and everything inside them
delete from "proj-dashboard-document-revisions";
delete from "proj-dashboard-documents";
delete from "proj-dashboard-project-members";
delete from "proj-dashboard-project-financials";
delete from "proj-dashboard-projects";

-- Tenders (after projects: projects point at their tender)
delete from "proj-dashboard-tenders";

-- HR
delete from "proj-dashboard-assets";
delete from "proj-dashboard-staff";

-- Accounts
delete from "proj-dashboard-company-expenses";

-- Notifications refer to the records deleted above (remove this line to keep them)
delete from "proj-dashboard-notifications";

-- Start project numbering again from 1 (tender PHEPPL-yy-001 and employee PHEPPL-001 numbers restart by themselves)
alter sequence project_code_seq restart with 1;

-- Check the result before committing: every count below should be 0
select 'tenders' as t, count(*) from "proj-dashboard-tenders"
union all select 'projects', count(*) from "proj-dashboard-projects"
union all select 'documents', count(*) from "proj-dashboard-documents"
union all select 'staff', count(*) from "proj-dashboard-staff"
union all select 'assets', count(*) from "proj-dashboard-assets"
union all select 'expenses', count(*) from "proj-dashboard-company-expenses"
union all select 'users (kept)', count(*) from "proj-dashboard-users"
union all select 'audit log (kept)', count(*) from "proj-dashboard-logs";

commit;  -- change to ROLLBACK; to undo everything above instead
