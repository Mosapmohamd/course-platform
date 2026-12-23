-- Local test seed data and test helpers. Never applied to the live database.

-- Test helper schema (lives only in seed.sql, never in a migration).
create schema if not exists tests;

create table if not exists tests.ids (
  name text primary key,
  id uuid not null
);

-- Lookup a seeded row's uuid by its short name.
create or replace function tests.id(p_name text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  select id into v_id from tests.ids where name = p_name;
  if v_id is null then
    raise exception 'tests.id: unknown name %', p_name;
  end if;
  return v_id;
end;
$$;

-- Switch the current transaction to act as the named seeded user.
create or replace function tests.login(p_name text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  v_id := tests.id(p_name);
  execute 'set local role authenticated';
  perform pg_catalog.set_config('request.jwt.claim.sub', v_id::text, true);
  perform pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  perform pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object(
      'sub', v_id::text,
      'role', 'authenticated',
      'aud', 'authenticated'
    )::text,
    true
  );
end;
$$;

-- Restore the session role and clear JWT claims.
create or replace function tests.logout()
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute 'reset role';
  perform pg_catalog.set_config('request.jwt.claim.sub', '', true);
  perform pg_catalog.set_config('request.jwt.claim.role', '', true);
  perform pg_catalog.set_config('request.jwt.claims', '', true);
end;
$$;

grant usage on schema tests to anon, authenticated;
grant execute on function tests.id(text) to anon, authenticated;
grant execute on function tests.login(text) to anon, authenticated;
grant execute on function tests.logout() to anon, authenticated;

-- Fixed IDs for seeded records ------------------------------------------------

insert into tests.ids (name, id) values
  -- Users
  ('admin1',           '00000000-0000-4000-8000-000000000101'),
  ('admin2',           '00000000-0000-4000-8000-000000000102'),
  ('s1',               '00000000-0000-4000-8000-000000000201'),
  ('s2',               '00000000-0000-4000-8000-000000000202'),
  ('s3',               '00000000-0000-4000-8000-000000000203'),
  ('s4',               '00000000-0000-4000-8000-000000000204'),
  -- Courses
  ('course1',          '10000000-0000-4000-8000-000000000101'),
  ('course2',          '10000000-0000-4000-8000-000000000102'),
  -- Lessons
  ('lesson1-past',     '20000000-0000-4000-8000-000000000101'),
  ('lesson1-now',      '20000000-0000-4000-8000-000000000102'),
  ('lesson2',          '20000000-0000-4000-8000-000000000201'),
  -- Materials
  ('mat-always',       '25000000-0000-4000-8000-000000000101'),
  ('mat-after',        '25000000-0000-4000-8000-000000000102'),
  ('mat-admin',        '25000000-0000-4000-8000-000000000103'),
  -- Activities
  ('act-open-ex',      '30000000-0000-4000-8000-000000000101'),
  ('act-closed-ex',    '30000000-0000-4000-8000-000000000102'),
  ('act-task-future',  '30000000-0000-4000-8000-000000000103'),
  ('act-task-overdue', '30000000-0000-4000-8000-000000000104'),
  ('act-locked-ex',    '30000000-0000-4000-8000-000000000105'),
  -- Cohorts
  ('c1',               '40000000-0000-4000-8000-000000000101'),
  ('closed',           '40000000-0000-4000-8000-000000000102'),
  ('c2',               '40000000-0000-4000-8000-000000000201'),
  -- Sessions
  ('session-past',     '50000000-0000-4000-8000-000000000101'),
  ('session-now',      '50000000-0000-4000-8000-000000000102'),
  ('session-c2',       '50000000-0000-4000-8000-000000000201'),
  -- Session activities
  ('sa-open-ex',       '60000000-0000-4000-8000-000000000101'),
  ('sa-closed-ex',     '60000000-0000-4000-8000-000000000102'),
  ('sa-task-future',   '60000000-0000-4000-8000-000000000103'),
  ('sa-task-overdue',  '60000000-0000-4000-8000-000000000104'),
  -- Submissions
  ('sub-s1',           '70000000-0000-4000-8000-000000000101'),
  ('sub-s2',           '70000000-0000-4000-8000-000000000102'),
  -- Attendance window
  ('aw-now',           '80000000-0000-4000-8000-000000000101')
on conflict (name) do update set id = excluded.id;

-- Users (all share password 'password123' and can sign in via GoTrue) ---------

do $$
declare
  v_hash text := extensions.crypt('password123', extensions.gen_salt('bf'));
  v_user record;
begin
  for v_user in
    select * from (values
      (tests.id('admin1'), 'admin1@example.com', 'Admin One'),
      (tests.id('admin2'), 'admin2@example.com', 'Admin Two'),
      (tests.id('s1'),     's1@example.com',     'Student One'),
      (tests.id('s2'),     's2@example.com',     'Student Two'),
      (tests.id('s3'),     's3@example.com',     'Student Three'),
      (tests.id('s4'),     's4@example.com',     'Student Four')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (
      instance_id,
      id,
      aud,
      role,
      email,
      encrypted_password,
      email_confirmed_at,
      confirmation_token,
      recovery_token,
      email_change_token_new,
      email_change,
      email_change_token_current,
      phone_change,
      phone_change_token,
      reauthentication_token,
      raw_app_meta_data,
      raw_user_meta_data,
      created_at,
      updated_at
    ) values (
      '00000000-0000-0000-0000-000000000000',
      v_user.id,
      'authenticated',
      'authenticated',
      v_user.email,
      v_hash,
      now(),
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', v_user.full_name),
      now(),
      now()
    );

    insert into auth.identities (
      id,
      user_id,
      provider_id,
      provider,
      identity_data,
      last_sign_in_at,
      created_at,
      updated_at
    ) values (
      gen_random_uuid(),
      v_user.id,
      v_user.id::text,
      'email',
      jsonb_build_object(
        'sub', v_user.id::text,
        'email', v_user.email,
        'email_verified', true,
        'phone_verified', false
      ),
      now(),
      now(),
      now()
    );
  end loop;
end;
$$;

-- Promote the two admins (the trigger always starts everyone as student).
update public.profiles
set role = 'admin'
where id in (tests.id('admin1'), tests.id('admin2'));

-- Courses and lessons ---------------------------------------------------------

insert into public.courses (id, owner_id, title, description) values
  (tests.id('course1'), tests.id('admin1'), 'Python for AI', 'Intermediate pilot course'),
  (tests.id('course2'), tests.id('admin2'), 'Data Engineering', 'Second instructor course');

insert into public.lessons (id, course_id, position, title) values
  (tests.id('lesson1-past'), tests.id('course1'), 1, 'Session 1: Setup'),
  (tests.id('lesson1-now'),  tests.id('course1'), 2, 'Session 2: Functions'),
  (tests.id('lesson2'),      tests.id('course2'), 1, 'Intro');

-- Materials on the current session's lesson (one of each visibility) ----------

insert into public.materials (id, lesson_id, position, title, kind, storage_path, file_name, mime_type, visibility) values
  (tests.id('mat-always'), tests.id('lesson1-now'), 1, 'Slides',    'file', 'course1/lesson1-now/slides.pdf',    'slides.pdf',    'application/pdf', 'always'),
  (tests.id('mat-after'),  tests.id('lesson1-now'), 2, 'Solutions', 'file', 'course1/lesson1-now/solutions.pdf', 'solutions.pdf', 'application/pdf', 'after_session'),
  (tests.id('mat-admin'),  tests.id('lesson1-now'), 3, 'Notes',     'file', 'course1/lesson1-now/notes.pdf',     'notes.pdf',     'application/pdf', 'admin_only');

-- Activities on the current session's lesson ----------------------------------

insert into public.activities (id, lesson_id, kind, position, title, instructions, max_points, accepts_text, accepts_files) values
  (tests.id('act-open-ex'),      tests.id('lesson1-now'), 'exercise', 1, 'Open exercise',   'Solve exercise 1', 10, true, true),
  (tests.id('act-closed-ex'),    tests.id('lesson1-now'), 'exercise', 2, 'Closed exercise', 'Solve exercise 2', 10, true, true),
  (tests.id('act-task-future'),  tests.id('lesson1-now'), 'task',     3, 'Upcoming task',   'Complete task 1',  10, true, true),
  (tests.id('act-task-overdue'), tests.id('lesson1-now'), 'task',     4, 'Overdue task',    'Complete task 2',  10, true, true),
  (tests.id('act-locked-ex'),    tests.id('lesson1-now'), 'exercise', 5, 'Locked exercise', 'Hidden until open', 10, true, true);

-- Cohorts, enrollments and sessions -------------------------------------------

insert into public.cohorts (id, course_id, name, meet_url, join_code, join_open) values
  (tests.id('c1'),     tests.id('course1'), 'December Cohort', 'https://meet.google.com/aaa-bbbb-ccc', 'join-c1',     true),
  (tests.id('closed'), tests.id('course1'), 'Closed Cohort',   'https://meet.google.com/ddd-eeee-fff', 'join-closed', false),
  (tests.id('c2'),     tests.id('course2'), 'Other Cohort',    'https://meet.google.com/ggg-hhhh-iii', 'join-c2',     true);

insert into public.enrollments (cohort_id, user_id, status) values
  (tests.id('c1'), tests.id('s1'), 'active'),
  (tests.id('c1'), tests.id('s2'), 'active'),
  (tests.id('c1'), tests.id('s4'), 'removed'),
  (tests.id('c2'), tests.id('s3'), 'active');

insert into public.sessions (id, cohort_id, lesson_id, starts_at, ends_at) values
  (tests.id('session-past'), tests.id('c1'), tests.id('lesson1-past'), now() - interval '1 day' - interval '3 hours', now() - interval '1 day'),
  (tests.id('session-now'),  tests.id('c1'), tests.id('lesson1-now'),  now() - interval '5 minutes',                  now() + interval '3 hours'),
  (tests.id('session-c2'),   tests.id('c2'), tests.id('lesson2'),      now(),                                         now() + interval '3 hours');

-- Opened activities on the current session (Locked exercise is never opened) --

insert into public.session_activities (id, session_id, activity_id, opened_at, due_at, closed_at) values
  (tests.id('sa-open-ex'),      tests.id('session-now'), tests.id('act-open-ex'),      now() - interval '10 minutes', null,                       null),
  (tests.id('sa-closed-ex'),    tests.id('session-now'), tests.id('act-closed-ex'),    now() - interval '20 minutes', null,                       now() - interval '5 minutes'),
  (tests.id('sa-task-future'),  tests.id('session-now'), tests.id('act-task-future'),  now() - interval '10 minutes', now() + interval '1 hour',  null),
  (tests.id('sa-task-overdue'), tests.id('session-now'), tests.id('act-task-overdue'), now() - interval '2 hours',    now() - interval '1 hour',  null);

-- Submissions and grade -------------------------------------------------------

insert into public.submissions (id, session_activity_id, user_id, body) values
  (tests.id('sub-s1'), tests.id('sa-open-ex'), tests.id('s1'), 's1 initial answer'),
  (tests.id('sub-s2'), tests.id('sa-open-ex'), tests.id('s2'), 's2 initial answer');

insert into public.grades (submission_id, points, feedback) values
  (tests.id('sub-s2'), 9, 'Clear solution');

-- Open attendance window on the current session -------------------------------

insert into public.attendance_windows (id, session_id, code, opens_at, closes_at) values
  (tests.id('aw-now'), tests.id('session-now'), '482913', now() - interval '1 minute', now() + interval '9 minutes');
