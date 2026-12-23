begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'), 14, 'there are 14 tables');
select is_empty(
  $$select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity$$,
  'RLS is on for every table');

-- Accounts. The metadata asks for the admin role and must not get it.
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-4000-8000-000000000001', 'sara@example.com', '{"full_name": " Sara Ali ", "role": "admin"}'),
  ('00000000-0000-4000-8000-000000000002', 'noname@example.com', '{}');
select results_eq(
  $$select full_name, email, role from public.profiles where id = '00000000-0000-4000-8000-000000000001'$$,
  $$values ('Sara Ali', 'sara@example.com', 'student')$$,
  'a new account always starts as a student');
select is(
  (select full_name from public.profiles where id = '00000000-0000-4000-8000-000000000002'),
  'noname@example.com', 'an account without a name falls back to its email');

-- One course that is in use and one that is not.
insert into public.courses (id, owner_id, title) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', 'In use'),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'Draft');
insert into public.lessons (id, course_id, title) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'Taught'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', 'Draft');
insert into public.activities (id, lesson_id, kind, title, instructions) values
  ('30000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', 'exercise', 'Opened', 'Do it'),
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000002', 'exercise', 'Unused', 'Do it');
insert into public.cohorts (id, course_id, name, meet_url, join_code) values
  ('40000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 'December', 'https://meet.google.com/abc-defg-hij', 'code-1');
insert into public.sessions (id, cohort_id, lesson_id, starts_at, ends_at) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001', now(), now() + interval '3 hours');
insert into public.session_activities (session_id, activity_id) values
  ('50000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001');

select throws_ok(
  $$update public.sessions set ends_at = starts_at$$, '23514', null, 'a session must end after it starts');
select throws_ok(
  $$insert into public.attendance_windows (session_id, code, closes_at)
    values ('50000000-0000-4000-8000-000000000001', '12345', now() + interval '10 minutes')$$,
  '23514', null, 'an attendance code has exactly 6 digits');
select throws_ok(
  $$insert into public.materials (lesson_id, title, kind, url)
    values ('20000000-0000-4000-8000-000000000001', 'Bad link', 'link', 'javascript:alert(1)')$$,
  '23514', null, 'a link must be a web address');
select throws_ok(
  $$update public.cohorts set meet_url = 'https://example.com/meet'$$,
  '23514', null, 'a meeting link must be a Google Meet link');

select throws_ok(
  $$delete from public.lessons where title = 'Taught'$$, '23503', null, 'a lesson with a session cannot be deleted');
select throws_ok(
  $$delete from public.activities where title = 'Opened'$$, '23503', null, 'an activity that was opened cannot be deleted');
select throws_ok(
  $$delete from public.courses where title = 'In use'$$, '23503', null, 'a course with a cohort cannot be deleted');

delete from public.courses where title = 'Draft';
select is_empty(
  $$select 1 from public.lessons where title = 'Draft' union all select 1 from public.activities where title = 'Unused'$$,
  'deleting an unused course removes its lessons and activities');

select * from finish();
rollback;
