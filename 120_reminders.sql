-- 120_reminders.sql
--
-- New self-serve Reminders feature -- the user's own request,
-- 2026-12-06: "Let's also add reminder element(s) to be available on
-- the landing page. Personal reminders and calling reminders. I want
-- people to be able to schedule reminders and to also have reminders
-- by calling. They can have an expiration date and a start date. They
-- can be recurring with the ability to select daily, certain days of
-- the week, nth '[day of week]' in the month, nth month of the year,
-- every xth week, etc. I also want to be able to schedule reminders
-- to happen x days or x weeks or x months before the due date.
-- Inputting reminders can be a form similar to the announcement form
-- and the user can say if it is personal or a calling reminder."
--
-- One table, scope ('personal'/'calling') picking which of
-- person_id/calling_id applies -- `created_by_person_id` is always
-- set regardless of scope (who actually submitted it, which can
-- differ from a calling's current holder). Recurrence is its own,
-- richer vocabulary than Announcements' (migration 083/multiple
-- since) -- Reminders supports several weekdays at once and an
-- every-Nth-week interval (both on the one `weekly` type) plus a new
-- `annual` type, none of which Announcements' own recurrence needed.
-- No stored "next occurrence" pointer anywhere -- every read computes
-- it live from these columns (lib/data/reminders.ts), same "pure
-- function of the calendar" philosophy as the Building Assignment and
-- Combined Activity rotations built the day before.
--
-- Same house conventions as every other table added this project:
-- broad `to authenticated` RLS (app code does the real ownership/
-- calling-holder filtering, not RLS -- see architecture.md section
-- 10), no CHECK constraint on any vocabulary column (scope,
-- recurrence_type, lead_time_unit, status are all app-validated
-- only -- this project has been burned repeatedly by undocumented
-- CHECK constraints blocking a later migration, always ones created
-- directly in the Supabase SQL editor before this repo's own
-- migration history started; a brand-new table carries none of that
-- risk, but the house rule is to never add one regardless).
--
-- Idempotent: safe to re-run.

create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text,
  scope text not null,
  person_id uuid references people(id),
  calling_id uuid references callings(id),
  created_by_person_id uuid references people(id),
  is_recurring boolean not null default false,
  due_date date,
  start_date date not null default current_date,
  expiration_date date,
  recurrence_type text,
  recurrence_interval_weeks integer,
  recurrence_days_of_week text,
  recurrence_nth_occurrence integer,
  recurrence_day_of_week integer,
  recurrence_day_of_month integer,
  recurrence_month integer,
  lead_time_value integer,
  lead_time_unit text,
  status text not null default 'active',
  created_at timestamp with time zone not null default now()
);

alter table reminders enable row level security;

drop policy if exists "authenticated read reminders" on reminders;
create policy "authenticated read reminders"
  on reminders for select
  to authenticated
  using (true);

drop policy if exists "authenticated write reminders" on reminders;
create policy "authenticated write reminders"
  on reminders for all
  to authenticated
  using (true)
  with check (true);

insert into features (key, label, category, sort_order) values
  ('table_admin_reminders', 'Reminders', 'Table Admin', 27)
on conflict (key) do nothing;
